import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import {
  isAuthorizedAdmin,
  requireAdmin,
  verifyAdminCsrfOrigin,
} from "../src/lib/appwrite/adminAuth.js";
import { removeAdminProductImage } from "../src/lib/appwrite/products.js";
import { enforceRateLimit } from "../src/lib/rateLimit.js";

test("isAuthorizedAdmin enforces active status, admin label, or verified allowlisted email", () => {
  process.env.APPWRITE_ADMIN_EMAILS = "owner@motherwood.example";

  assert.equal(
    isAuthorizedAdmin({
      $id: "u1",
      status: false,
      labels: ["admin"],
      email: "owner@motherwood.example",
      emailVerification: true,
    }).allowed,
    false
  );

  // Regular authenticated user cannot escalate via arbitrary fields
  assert.equal(
    isAuthorizedAdmin({
      $id: "u2",
      status: true,
      labels: [],
      role: "admin",
      isAdmin: true,
      email: "customer@example.com",
      emailVerification: true,
    }).allowed,
    false
  );

  // Unverified allowlisted email without admin label is rejected
  assert.equal(
    isAuthorizedAdmin({
      $id: "u3",
      status: true,
      labels: [],
      email: "owner@motherwood.example",
      emailVerification: false,
    }).allowed,
    false
  );

  // Verified allowlisted email is allowed
  assert.equal(
    isAuthorizedAdmin({
      $id: "u4",
      status: true,
      labels: [],
      email: "owner@motherwood.example",
      emailVerification: true,
    }).allowed,
    true
  );

  // Active user with admin label is allowed
  assert.equal(
    isAuthorizedAdmin({
      $id: "u5",
      status: true,
      labels: ["admin"],
      email: "staff@motherwood.example",
      emailVerification: true,
    }).allowed,
    true
  );
});

test("verifyAdminCsrfOrigin enforces Origin/Referer on unsafe requests and rejects missing headers", () => {
  const makeReq = (method, headersObj) => ({
    method,
    headers: new Headers(headersObj),
  });

  // Safe GET is always allowed
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("GET", { host: "127.0.0.1:3099", origin: "https://evil.example" })).ok,
    true
  );

  // Matching Origin is accepted
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("POST", { host: "127.0.0.1:3099", origin: "http://127.0.0.1:3099" })).ok,
    true
  );

  // Matching Referer is accepted when Origin is absent
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("POST", { host: "127.0.0.1:3099", referer: "http://127.0.0.1:3099/admin/products" })).ok,
    true
  );

  // Mismatched Origin is rejected
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("POST", { host: "127.0.0.1:3099", origin: "https://evil.example" })).ok,
    false
  );

  // Origin: null is rejected
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("DELETE", { host: "127.0.0.1:3099", origin: "null" })).ok,
    false
  );

  // Mismatched Referer is rejected
  assert.equal(
    verifyAdminCsrfOrigin(makeReq("PATCH", { host: "127.0.0.1:3099", referer: "https://evil.example/page" })).ok,
    false
  );

  // Missing both Origin and Referer on unsafe request is rejected (403)
  const missingBoth = verifyAdminCsrfOrigin(makeReq("POST", { host: "127.0.0.1:3099" }));
  assert.equal(missingBoth.ok, false);
  assert.equal(missingBoth.status, 403);
});

test("requireAdmin enforces session lifecycle, revocation, disabled accounts, and JWT exemption", async () => {
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "test-proj";
  const makeReq = ({ method = "GET", headers = {}, cookieVal = "" }) => ({
    method,
    headers: new Headers(headers),
    cookies: {
      get: (name) =>
        cookieVal && name === `a_session_${projectId}`
          ? { value: cookieVal }
          : undefined,
    },
  });

  // Invalid / expired / revoked session -> 401
  for (const errType of ["user_unauthorized", "user_session_not_found"]) {
    const res = await requireAdmin(
      makeReq({ cookieVal: "bad-or-revoked" }),
      {
        accountFactory: () => ({
          get: async () => {
            const e = new Error("Session invalid");
            e.code = 401;
            e.type = errType;
            throw e;
          },
        }),
      }
    );
    assert.equal(res.ok, false);
    assert.equal(res.status, 401);
  }

  // Disabled account -> 403
  const disabledRes = await requireAdmin(
    makeReq({ cookieVal: "valid-secret" }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "u1",
          status: false,
          labels: ["admin"],
          email: "owner@motherwood.example",
          emailVerification: true,
        }),
      }),
    }
  );
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.status, 403);

  // Removed admin label (and non-allowlisted email) -> 403
  const demotedRes = await requireAdmin(
    makeReq({ cookieVal: "valid-secret" }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "u2",
          status: true,
          labels: [],
          email: "former-admin@example.com",
          emailVerification: true,
        }),
      }),
    }
  );
  assert.equal(demotedRes.ok, false);
  assert.equal(demotedRes.status, 403);

  // Unverified allowlisted email -> 403
  process.env.APPWRITE_ADMIN_EMAILS = "owner@motherwood.example";
  const unverifiedRes = await requireAdmin(
    makeReq({ cookieVal: "valid-secret" }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "u3",
          status: true,
          labels: [],
          email: "owner@motherwood.example",
          emailVerification: false,
        }),
      }),
    }
  );
  assert.equal(unverifiedRes.ok, false);
  assert.equal(unverifiedRes.status, 403);

  // Non-browser Bearer JWT on POST without Origin/Referer is allowed (no cookie CSRF risk)
  const jwtRes = await requireAdmin(
    makeReq({
      method: "POST",
      headers: { Authorization: "Bearer valid-jwt-token" },
    }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "u4",
          status: true,
          labels: ["admin"],
          email: "owner@motherwood.example",
          emailVerification: true,
        }),
      }),
    }
  );
  assert.equal(jwtRes.ok, true);
  assert.equal(jwtRes.user.id, "u4");
});

test("removeAdminProductImage enforces parent productId ownership and uses DB fileId", async () => {
  let deletedRows = [];
  let deletedFiles = [];

  const mockTablesDB = {
    getRow: async ({ rowId }) => {
      if (rowId === "missing") {
        const e = new Error("Not found");
        e.code = 404;
        throw e;
      }
      return {
        $id: rowId,
        productId: "prod-A",
        fileId: "prd-real-file-from-db",
      };
    },
    deleteRow: async ({ rowId }) => {
      deletedRows.push(rowId);
    },
  };

  // Cross-product IDOR attempt -> 404, nothing deleted
  await assert.rejects(
    () =>
      removeAdminProductImage({
        productId: "prod-B",
        imageRowId: "img-1",
        tablesDBOverride: mockTablesDB,
        deleteMediaFileOverride: async (fid) => deletedFiles.push(fid),
      }),
    (err) => err.statusCode === 404
  );
  assert.equal(deletedRows.length, 0);
  assert.equal(deletedFiles.length, 0);

  // Missing row -> 404
  await assert.rejects(
    () =>
      removeAdminProductImage({
        productId: "prod-A",
        imageRowId: "missing",
        tablesDBOverride: mockTablesDB,
        deleteMediaFileOverride: async (fid) => deletedFiles.push(fid),
      }),
    (err) => err.statusCode === 404
  );

  // Valid deletion uses DB fileId even if storage deletion throws
  const res = await removeAdminProductImage({
    productId: "prod-A",
    imageRowId: "img-1",
    tablesDBOverride: mockTablesDB,
    deleteMediaFileOverride: async (fid) => {
      deletedFiles.push(fid);
      throw new Error("Storage already deleted");
    },
  });
  assert.deepEqual(res, { deleted: true, imageRowId: "img-1" });
  assert.deepEqual(deletedRows, ["img-1"]);
  assert.deepEqual(deletedFiles, ["prd-real-file-from-db"]);
});

test("enforceRateLimit blocks repeated failed admin_login attempts after 5 tries", async () => {
  const testId = `test-ip:test-user-${Date.now()}@example.com`;
  for (let i = 0; i < 5; i++) {
    const res = await enforceRateLimit("admin_login", testId);
    assert.equal(res.allowed, true);
  }
  const blocked = await enforceRateLimit("admin_login", testId);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
});

test("Local production server enforces auth, headers, CSRF, and public regression", async () => {
  const srv = spawn("npx", ["next", "start", "-p", "3099"], {
    stdio: "ignore",
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = "http://127.0.0.1:3099";

  try {
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(base + "/");
        if (r.status === 200) {
          ready = true;
          break;
        }
      } catch {
        // wait
      }
      await sleep(300);
    }
    assert.equal(ready, true, "Local production server did not become ready");

    // 1. Public pages & Phase 1 security headers
    for (const p of ["/", "/products/koala-swing", "/privacy-policy", "/admin/login"]) {
      const res = await fetch(base + p, { redirect: "manual" });
      assert.equal(res.status, 200, `Expected 200 for ${p}`);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-powered-by"), null);
    }

    // 2. Unauthenticated admin API GET endpoints -> 401 + private, no-store
    const adminGets = [
      "/api/admin/auth/session",
      "/api/admin/overview",
      "/api/admin/products",
      "/api/admin/enquiries",
      "/api/admin/enquiries/test-id/attachments/ref-test",
      "/api/admin/enquiries/test-id/notes",
      "/api/admin/workshops",
      "/api/admin/instagram",
      "/api/admin/settings",
      "/api/admin/media",
    ];
    for (const p of adminGets) {
      const res = await fetch(base + p, { redirect: "manual" });
      assert.equal(res.status, 401, `Expected 401 for GET ${p}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    }

    // 3. Unauthenticated admin mutations -> 401
    const adminMutations = [
      ["POST", "/api/admin/products", { name: "Test" }],
      ["DELETE", "/api/admin/products/test-id", null],
      ["DELETE", "/api/admin/products/test-id/images", { imageRowId: "img-1" }],
      ["PATCH", "/api/admin/enquiries/test-id", { status: "CLOSED" }],
      ["PATCH", "/api/admin/enquiries/test-id/notes/note-1", { note: "x" }],
      ["DELETE", "/api/admin/workshops/test-id", null],
      ["DELETE", "/api/admin/media/test-id", null],
    ];
    for (const [method, p, body] of adminMutations) {
      const res = await fetch(base + p, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Role": "admin",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, 401, `Expected 401 for ${method} ${p}`);
    }

    // 4. Forged session cookie -> 401
    const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "test";
    const forgedRes = await fetch(base + "/api/admin/overview", {
      headers: {
        Cookie: `a_session_${projectId}=forged-invalid-session-secret`,
        "X-Admin-Override": "true",
      },
    });
    assert.equal(forgedRes.status, 401);

    // 5. Cross-origin CSRF and missing Origin/Referer on logout -> 403
    const csrfLogout = await fetch(base + "/api/admin/auth/logout", {
      method: "POST",
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(csrfLogout.status, 403);

    const missingOriginLogout = await fetch(base + "/api/admin/auth/logout", {
      method: "POST",
    });
    assert.equal(missingOriginLogout.status, 403);

    // 6. Same-origin logout -> 200, clears cookie, and session check returns 401
    const sameOriginLogout = await fetch(base + "/api/admin/auth/logout", {
      method: "POST",
      headers: { Origin: base },
    });
    assert.equal(sameOriginLogout.status, 200);
    const setCookie = sameOriginLogout.headers.get("set-cookie") || "";
    assert.ok(setCookie.includes("Max-Age=0"));

    const postLogoutSession = await fetch(base + "/api/admin/auth/session");
    assert.equal(postLogoutSession.status, 401);
  } finally {
    srv.kill("SIGTERM");
  }
});
