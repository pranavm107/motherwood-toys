import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createLogger, sanitizeError } from "../src/lib/logger.js";
import { logAppwriteReadEvent } from "../src/lib/appwrite/readTimeout.js";
import { handleAdminLogin } from "../src/lib/appwrite/adminLogin.js";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";
import { refreshAccessToken } from "../src/lib/backup/googleDrive.mjs";

const DUMMY_SECRETS = {
  oauthAccessToken: "ya29.dummy-access-token-12345",
  oauthRefreshToken: "1//dummy-refresh-token-67890",
  appwriteKey: "standard_dummy_appwrite_api_key_abc123",
  jwt: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.dummySig",
  sessionCookie: "a_session_proj=dummy-cookie-secret-999",
  encryptionKey: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
  email: "customer.dummy@example.com",
  phone: "+919876543210",
  enquiryText: "Please craft a custom Montessori swing for Aarav",
  privateRefId: "ref-0123456789abcdef01234567",
};

function captureStdStreams(fn) {
  const out = [];
  const err = [];
  const origOut = process.stdout.write.bind(process.stdout);
  const origErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = (chunk, ...rest) => {
    const str = String(chunk);
    out.push(str);
    if (!str.trimStart().startsWith("{")) {
      return origOut(chunk, ...rest);
    }
    return true;
  };
  process.stderr.write = (chunk, ...rest) => {
    const str = String(chunk);
    err.push(str);
    if (!str.trimStart().startsWith("{")) {
      return origErr(chunk, ...rest);
    }
    return true;
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      process.stdout.write = origOut;
      process.stderr.write = origErr;
    })
    .then((res) => ({ res, stdout: out.join(""), stderr: err.join("") }));
}

// ---------------------------------------------------------------------------
// 1-9. JSON Format, Timestamp, Severity, Allowlist, Circular & Crash Safety
// ---------------------------------------------------------------------------

test("logger emits valid ISO-8601 JSON, enforces field allowlist, discards nested objects, and survives circular/failing writes", () => {
  const outLines = [];
  const errLines = [];
  const testLogger = createLogger({
    env: { NODE_ENV: "production" },
    writeOut: (l) => outLines.push(l),
    writeErr: (l) => errLines.push(l),
  });

  const circular = { a: 1 };
  circular.self = circular;

  testLogger.info("backup.upload.completed", {
    service: "google-drive",
    operation: "uploadEncryptedArchive",
    durationMs: 250,
    attempt: 1,
    outcome: "success",
    unknownField: "should-not-appear",
    nestedObject: { secret: DUMMY_SECRETS.appwriteKey },
    circular,
    email: DUMMY_SECRETS.email,
    password: "super-secret-password",
  });

  assert.equal(outLines.length, 1);
  const parsed = JSON.parse(outLines[0]);
  assert.equal(parsed.level, "info");
  assert.equal(parsed.event, "backup.upload.completed");
  assert.equal(parsed.service, "google-drive");
  assert.equal(parsed.operation, "uploadEncryptedArchive");
  assert.equal(parsed.durationMs, 250);
  assert.equal(parsed.attempt, 1);
  assert.equal(parsed.outcome, "success");
  // Valid ISO-8601 timestamp
  assert.equal(Number.isNaN(Date.parse(parsed.timestamp)), false);
  assert.match(parsed.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

  // Unknown and nested/circular/secret fields discarded
  assert.equal("unknownField" in parsed, false);
  assert.equal("nestedObject" in parsed, false);
  assert.equal("circular" in parsed, false);
  assert.equal("email" in parsed, false);
  assert.equal("password" in parsed, false);

  // 7 & 22. Logger failure does not throw into application
  const throwingLogger = createLogger({
    writeOut: () => {
      throw new Error("Stream closed");
    },
    writeErr: () => {
      throw new Error("Stderr closed");
    },
  });
  assert.doesNotThrow(() => throwingLogger.info("test.event", { outcome: "ok" }));
  assert.doesNotThrow(() => throwingLogger.error("test.error", { outcome: "fail" }));
});

// ---------------------------------------------------------------------------
// 8-18. Secret, PII, Stack Trace, and Raw Error Message Redaction
// ---------------------------------------------------------------------------

test("sanitizeError and logger never emit raw error messages, stacks, tokens, keys, cookies, or customer PII", () => {
  const errLines = [];
  const testLogger = createLogger({
    env: { NODE_ENV: "production" },
    writeOut: () => {},
    writeErr: (l) => errLines.push(l),
  });

  const dirtyError = new Error(
    `Failed auth with ${DUMMY_SECRETS.oauthAccessToken} ${DUMMY_SECRETS.oauthRefreshToken} ${DUMMY_SECRETS.appwriteKey} ${DUMMY_SECRETS.jwt} ${DUMMY_SECRETS.sessionCookie} ${DUMMY_SECRETS.encryptionKey} ${DUMMY_SECRETS.email} ${DUMMY_SECRETS.phone} ${DUMMY_SECRETS.enquiryText} ${DUMMY_SECRETS.privateRefId}`
  );
  dirtyError.code = "ETIMEDOUT";
  dirtyError.status = 503;
  dirtyError.config = { headers: { Authorization: `Bearer ${DUMMY_SECRETS.oauthAccessToken}` } };
  dirtyError.response = { data: { secret: DUMMY_SECRETS.encryptionKey } };

  const sanitized = sanitizeError(dirtyError);
  assert.deepEqual(sanitized, {
    errorCategory: "upstream_timeout",
    errorCode: "ETIMEDOUT",
    httpStatus: 503,
  });

  testLogger.error("app.error", {
    service: "motherwood-toys",
    operation: DUMMY_SECRETS.email,
    requestId: DUMMY_SECRETS.oauthAccessToken,
    policy: DUMMY_SECRETS.oauthRefreshToken,
    category: DUMMY_SECRETS.encryptionKey,
    outcome: DUMMY_SECRETS.phone,
    status: DUMMY_SECRETS.enquiryText,
    errorCode: DUMMY_SECRETS.privateRefId,
    ...sanitized,
  });

  assert.equal(errLines.length, 1);
  const rawOutput = errLines[0];
  for (const secret of Object.values(DUMMY_SECRETS)) {
    assert.equal(rawOutput.includes(secret), false, `Secret leaked: ${secret}`);
  }
  assert.equal(rawOutput.includes("Error:"), false);
  assert.equal(rawOutput.includes("at "), false); // no stack trace
});

// ---------------------------------------------------------------------------
// 19-21. Integration with Appwrite Resilience, Auth, and Drive Retries (stdout/stderr capture)
// ---------------------------------------------------------------------------

test("Appwrite resilience, admin auth, and Google Drive retries emit centralized JSON logs without PII or credentials", async () => {
  const { stderr } = await captureStdStreams(async () => {
    // Appwrite read degradation log
    const readErr = new Error(
      `Degraded for ${DUMMY_SECRETS.email} ${DUMMY_SECRETS.phone} ${DUMMY_SECRETS.appwriteKey}`
    );
    readErr.code = 503;
    logAppwriteReadEvent({ operation: "getWorkshopSeatStats", error: readErr });

    // Admin login failure log (must not expose email or password)
    const loginReq = new Request("http://127.0.0.1:3000/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-real-ip": "127.0.0.1" },
      body: JSON.stringify({
        email: DUMMY_SECRETS.email,
        password: "dummy-password-123",
      }),
    });
    await handleAdminLogin(loginReq, {
      rateLimitImpl: async () => ({ allowed: true, remaining: 4, retryAfterSeconds: 0 }),
      fetchImpl: async () =>
        new Response(JSON.stringify({ code: 401, message: DUMMY_SECRETS.email }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
    });

    // requireAdmin timeout log (must not expose JWT or email)
    const adminReq = new Request("http://127.0.0.1:3000/api/admin/enquiries", {
      headers: { authorization: `Bearer ${DUMMY_SECRETS.jwt}` },
    });
    await requireAdmin(adminReq, {
      timeoutMs: 10,
      accountFactory: () => ({
        get: () => new Promise((r) => setTimeout(() => r({ $id: "u1" }), 50)),
      }),
    });

    // Google Drive OAuth refresh retry log (must not expose token)
    let calls = 0;
    await refreshAccessToken(
      {
        getAccessToken: async () => {
          calls++;
          if (calls === 1) {
            throw Object.assign(
              new Error(`429 ${DUMMY_SECRETS.oauthRefreshToken}`),
              { status: 429 }
            );
          }
          return { token: DUMMY_SECRETS.oauthAccessToken };
        },
      },
      { sleepImpl: async () => {}, randomFn: () => 0.5 }
    );
  });

  const lines = stderr
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  assert.ok(lines.length >= 4);
  assert.ok(lines.some((l) => l.event === "appwrite.read.degraded"));
  assert.ok(lines.some((l) => l.event === "auth.login.failed"));
  assert.ok(lines.some((l) => l.event === "auth.session.timeout"));
  assert.ok(lines.some((l) => l.event === "backup.drive.retry"));

  for (const secret of Object.values(DUMMY_SECRETS)) {
    assert.equal(stderr.includes(secret), false, `Stderr leaked: ${secret}`);
  }
  assert.equal(stderr.includes("dummy-password-123"), false);
});

// ---------------------------------------------------------------------------
// 23-24. Environment-Aware Debug Policy & OAuth Setup Script Safety
// ---------------------------------------------------------------------------

test("debug logging is disabled in production and functional safely in development; google-drive-auth.mjs never prints refresh token", () => {
  const prodLines = [];
  const prodLogger = createLogger({
    env: { NODE_ENV: "production", LOG_LEVEL: "debug", DEBUG_LOGS: "true" },
    writeOut: (l) => prodLines.push(l),
  });
  prodLogger.debug("debug.hidden", { outcome: "skipped" });
  assert.equal(prodLines.length, 0);

  const devLines = [];
  const devLogger = createLogger({
    env: { NODE_ENV: "development", LOG_LEVEL: "debug" },
    writeOut: (l) => devLines.push(l),
  });
  devLogger.debug("debug.visible", { outcome: "ok", operation: DUMMY_SECRETS.email });
  assert.equal(devLines.length, 1);
  assert.equal(devLines[0].includes(DUMMY_SECRETS.email), false);

  // Verify scripts/google-drive-auth.mjs never prints tokens.refresh_token or uses raw console.error
  const oauthSrc = fs.readFileSync(
    new URL("../scripts/google-drive-auth.mjs", import.meta.url),
    "utf8"
  );
  assert.equal(oauthSrc.includes("${tokens.refresh_token}"), false);
  assert.equal(oauthSrc.includes("console.error"), false);
  assert.equal(oauthSrc.includes("logger.error"), true);
});
