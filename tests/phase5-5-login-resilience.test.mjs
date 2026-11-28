import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  APPWRITE_LOGIN_TIMEOUT_MS,
  handleAdminLogin,
} from "../src/lib/appwrite/adminLogin.js";
import {
  CLIENT_LOGIN_TIMEOUT_MS,
  submitAdminLogin,
} from "../src/lib/adminLoginClient.js";

function makeLoginRequest(email = "admin@motherwood.in", password = "secret-password") {
  return new Request("http://127.0.0.1:3000/api/admin/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-real-ip": "127.0.0.1",
    },
    body: JSON.stringify({ email, password }),
  });
}

const allowRateLimit = async () => ({
  allowed: true,
  remaining: 4,
  retryAfterSeconds: 0,
  unavailable: false,
});

const authorizedAdminUser = async () => ({
  $id: "admin-1",
  email: "admin@motherwood.in",
  name: "Admin User",
  status: true,
  labels: ["admin"],
  emailVerification: true,
});

// ---------------------------------------------------------------------------
// 1-2. Authorized Login Success & Secure Cookie Attributes
// ---------------------------------------------------------------------------

test("authorized admin login succeeds (200), passes 8s AbortSignal, and sets secure HttpOnly cookie in production", async () => {
  assert.equal(APPWRITE_LOGIN_TIMEOUT_MS, 8000);
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";

  let capturedInit = null;
  let fetchCalls = 0;

  try {
    const res = await handleAdminLogin(makeLoginRequest(), {
      rateLimitImpl: allowRateLimit,
      getAccountUser: authorizedAdminUser,
      fetchImpl: async (_url, init) => {
        fetchCalls++;
        capturedInit = init;
        return new Response(
          JSON.stringify({
            secret: "mock-session-secret-123",
            expire: new Date(Date.now() + 3600_000).toISOString(),
          }),
          {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }
        );
      },
    });

    assert.equal(fetchCalls, 1);
    assert.ok(capturedInit?.signal instanceof AbortSignal);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.isAdmin, true);

    assert.match(res.cookie.name, /^a_session_/);
    assert.equal(res.cookie.value, "mock-session-secret-123");
    assert.equal(res.cookie.options.httpOnly, true);
    assert.equal(res.cookie.options.sameSite, "lax");
    assert.equal(res.cookie.options.secure, true);
    assert.equal(res.cookie.options.path, "/");
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
  }
});

// ---------------------------------------------------------------------------
// 3-7. Invalid Credentials, 429, and Appwrite 5xx -> 503 Classification
// ---------------------------------------------------------------------------

test("invalid credentials (401) and Appwrite 429 preserve status and issue no cookie", async () => {
  const res401 = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: async () =>
      new Response(JSON.stringify({ code: 401, type: "user_invalid_credentials" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.equal(res401.status, 401);
  assert.equal(res401.cookie, undefined);
  assert.equal(res401.body.error, "Invalid email or password.");

  const res429 = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: async () =>
      new Response(JSON.stringify({ code: 429, type: "general_rate_limit_exceeded" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.equal(res429.status, 429);
  assert.equal(res429.cookie, undefined);
});

test("Appwrite 500, 502, and 503 responses map to 503 with safe message and no cookie", async () => {
  for (const upstreamStatus of [500, 502, 503]) {
    const res = await handleAdminLogin(makeLoginRequest(), {
      rateLimitImpl: allowRateLimit,
      fetchImpl: async () =>
        new Response(JSON.stringify({ message: "Internal Appwrite trace secret" }), {
          status: upstreamStatus,
          headers: { "Content-Type": "application/json" },
        }),
    });
    assert.equal(res.status, 503, `Expected 503 for Appwrite ${upstreamStatus}`);
    assert.equal(res.cookie, undefined);
    assert.equal(res.body.error, "Authentication service is temporarily unavailable.");
    assert.equal(JSON.stringify(res.body).includes("secret"), false);
  }
});

// ---------------------------------------------------------------------------
// 8-9 & 12. Timeout (504), Network Failure (503), No Retries, No Cookie
// ---------------------------------------------------------------------------

test("backend Appwrite timeout returns 504, performs no automatic retry, and issues no cookie", async () => {
  let attempts = 0;
  const res = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: async () => {
      attempts++;
      const err = new Error("The operation timed out");
      err.name = "TimeoutError";
      throw err;
    },
  });

  assert.equal(attempts, 1);
  assert.equal(res.status, 504);
  assert.equal(res.cookie, undefined);
  assert.equal(res.body.error, "Authentication timed out. Please try again.");
});

test("backend network failure returns 503 with safe message and no cookie", async () => {
  let attempts = 0;
  const res = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: async () => {
      attempts++;
      const err = new TypeError("fetch failed");
      err.cause = { code: "ECONNREFUSED" };
      throw err;
    },
  });

  assert.equal(attempts, 1);
  assert.equal(res.status, 503);
  assert.equal(res.cookie, undefined);
  assert.equal(res.body.error, "Authentication service is temporarily unavailable.");
});

// ---------------------------------------------------------------------------
// 10-11. Unauthorized & Disabled User Rejection (No Cookie)
// ---------------------------------------------------------------------------

test("unauthorized or disabled user returns 403 and does not receive a session cookie", async () => {
  const successSessionFetch = async () =>
    new Response(JSON.stringify({ secret: "temp-secret" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });

  const resUnauth = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: successSessionFetch,
    getAccountUser: async () => ({
      $id: "u1",
      email: "customer@example.com",
      status: true,
      labels: [],
      emailVerification: true,
    }),
  });
  assert.equal(resUnauth.status, 403);
  assert.equal(resUnauth.cookie, undefined);

  const resDisabled = await handleAdminLogin(makeLoginRequest(), {
    rateLimitImpl: allowRateLimit,
    fetchImpl: successSessionFetch,
    getAccountUser: async () => ({
      $id: "u2",
      email: "admin@motherwood.in",
      status: false,
      labels: ["admin"],
      emailVerification: true,
    }),
  });
  assert.equal(resDisabled.status, 403);
  assert.equal(resDisabled.cookie, undefined);
});

// ---------------------------------------------------------------------------
// 13-15. Client 12s Timeout, Safe Errors, Loading State Reset, Duplicate Guard
// ---------------------------------------------------------------------------

test("client submitAdminLogin uses 12s timeout signal, returns safe errors, and does not retry", async () => {
  assert.equal(CLIENT_LOGIN_TIMEOUT_MS, 12000);

  let attempts = 0;
  let capturedSignal = null;
  const timeoutRes = await submitAdminLogin({
    email: "admin@motherwood.in",
    password: "secret",
    fetchImpl: async (_url, init) => {
      attempts++;
      capturedSignal = init.signal;
      const err = new Error("Timed out");
      err.name = "TimeoutError";
      throw err;
    },
  });

  assert.equal(attempts, 1);
  assert.ok(capturedSignal instanceof AbortSignal);
  assert.deepEqual(timeoutRes, {
    ok: false,
    error: "Sign in timed out. Please try again.",
  });

  // Safe error classification for 503 / 504 / 401 / 429 without exposing raw server error
  for (const [status, expectedError] of [
    [503, "Authentication service is temporarily unavailable."],
    [504, "Authentication timed out. Please try again."],
    [401, "Invalid email or password."],
    [429, "Too many login attempts. Please try again shortly."],
  ]) {
    const res = await submitAdminLogin({
      email: "admin@motherwood.in",
      password: "secret",
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: false, error: "raw internal detail" }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    });
    assert.deepEqual(res, { ok: false, error: expectedError });
  }
});

test("client loading state clears after timeout and AdminLoginClient guards against duplicate submissions", async () => {
  let submitting = false;
  let calls = 0;
  let error = "";

  async function simulatedHandleLogin() {
    if (submitting) return;
    error = "";
    submitting = true;
    try {
      calls++;
      const res = await submitAdminLogin({
        email: "admin@motherwood.in",
        password: "secret",
        fetchImpl: async () => {
          await new Promise((r) => setTimeout(r, 20));
          const err = new Error("Timed out");
          err.name = "TimeoutError";
          throw err;
        },
      });
      if (!res.ok) error = res.error;
    } finally {
      submitting = false;
    }
  }

  // Trigger two concurrent submissions; second must be ignored while submitting
  await Promise.all([simulatedHandleLogin(), simulatedHandleLogin()]);
  assert.equal(calls, 1);
  assert.equal(submitting, false);
  assert.equal(error, "Sign in timed out. Please try again.");

  // Verify AdminLoginClient.js source enforces `if (submitting) return;`
  const clientSrc = fs.readFileSync(
    new URL("../src/components/AdminLoginClient.js", import.meta.url),
    "utf8"
  );
  assert.match(clientSrc, /if\s*\(\s*submitting\s*\)\s*return\s*;/);
});
