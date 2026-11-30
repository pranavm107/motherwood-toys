import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { NextRequest } from "next/server.js";
import {
  requireAdmin,
  requireAdminSessionFromCookies,
} from "../src/lib/appwrite/adminAuth.js";
import { buildAdminCspHeader, proxy } from "../src/proxy.js";

function makeCookieStore(entries = {}) {
  return {
    get(name) {
      return Object.hasOwn(entries, name) ? { name, value: entries[name] } : undefined;
    },
  };
}

// ---------------------------------------------------------------------------
// F-01: Content Security Policy & Nonce Propagation
// ---------------------------------------------------------------------------

test("proxy generates unique per-request nonces and strict script-src CSP for /admin/login", () => {
  const req1 = new NextRequest("https://motherwood.in/admin/login");
  const req2 = new NextRequest("https://motherwood.in/admin/login");

  const res1 = proxy(req1);
  const res2 = proxy(req2);

  const csp1 = res1.headers.get("Content-Security-Policy") || "";
  const csp2 = res2.headers.get("Content-Security-Policy") || "";

  const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
  const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];

  assert.ok(nonce1 && nonce1.length >= 16);
  assert.ok(nonce2 && nonce2.length >= 16);
  assert.notEqual(nonce1, nonce2);

  // Strict script-src: self (for PPR static chunks) + per-request nonce + React Fizz shell hash, no unsafe-inline or strict-dynamic
  const scriptSrc1 = csp1.split(";").find((d) => d.trim().startsWith("script-src")) || "";
  assert.equal(scriptSrc1.includes("'self'"), true);
  assert.equal(scriptSrc1.includes(`'nonce-${nonce1}'`), true);
  assert.equal(
    scriptSrc1.includes("'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='"),
    true
  );
  assert.equal(scriptSrc1.includes("'strict-dynamic'"), false);
  assert.equal(scriptSrc1.includes("'unsafe-inline'"), false);

  assert.equal(res1.headers.get("Cache-Control"), "private, no-store");
  assert.equal(res1.headers.get("x-middleware-request-x-nonce"), nonce1);
  assert.equal(res1.headers.get("x-middleware-request-x-admin-pathname"), "/admin/login");
});

test("buildAdminCspHeader omits unsafe-eval in production and includes it only in development", () => {
  const prodCsp = buildAdminCspHeader("abc123", false);
  assert.equal(prodCsp.includes("'unsafe-eval'"), false);
  assert.equal(prodCsp.includes("'nonce-abc123'"), true);

  const devCsp = buildAdminCspHeader("abc123", true);
  assert.equal(devCsp.includes("'unsafe-eval'"), true);
});

test("next.config.mjs keeps securityHeaders on all routes and scopes static public CSP away from /admin", async () => {
  const { default: nextConfig } = await import("../next.config.mjs");
  const headersList = await nextConfig.headers();

  const globalRule = headersList.find((r) => r.source === "/(.*)");
  assert.ok(globalRule);
  assert.ok(globalRule.headers.some((h) => h.key === "Strict-Transport-Security"));
  assert.ok(globalRule.headers.some((h) => h.key === "X-Frame-Options" && h.value === "DENY"));
  assert.ok(globalRule.headers.some((h) => h.key === "X-Content-Type-Options" && h.value === "nosniff"));

  const publicCspRule = headersList.find((r) => r.source === "/((?!admin(?:/|$)).*)");
  assert.ok(publicCspRule);
  assert.ok(publicCspRule.headers.some((h) => h.key === "Content-Security-Policy"));
});

// ---------------------------------------------------------------------------
// F-05: Server-side Admin Route Protection
// ---------------------------------------------------------------------------

test("proxy redirects unauthenticated /admin and /admin/products requests to /admin/login", () => {
  const prevProjectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID = "test-project-id";

  try {
    for (const path of ["/admin", "/admin/products", "/admin/enquiries"]) {
      const req = new NextRequest(`https://motherwood.in${path}`);
      const res = proxy(req);
      assert.equal(res.status, 307);
      assert.equal(res.headers.get("location"), "https://motherwood.in/admin/login");
    }
  } finally {
    if (prevProjectId === undefined) {
      delete process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
    } else {
      process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID = prevProjectId;
    }
  }
});

test("requireAdminSessionFromCookies rejects missing cookies, invalid/expired sessions, and non-admin users", async () => {
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  const cookieName = `a_session_${projectId}`;

  // 1. Unauthenticated (no cookie)
  const noCookieRes = await requireAdminSessionFromCookies(makeCookieStore({}));
  assert.equal(noCookieRes.ok, false);
  assert.equal(noCookieRes.status, 401);

  // 2. Cookie present, but invalid/expired session (cookie presence alone must NEVER authorize)
  const expiredRes = await requireAdminSessionFromCookies(
    makeCookieStore({ [cookieName]: "expired-secret-token" }),
    {
      accountFactory: () => ({
        get: async () => {
          const err = new Error("Invalid session");
          err.code = 401;
          throw err;
        },
      }),
    }
  );
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.status, 401);

  // 3. Valid session, but non-admin user
  const nonAdminRes = await requireAdminSessionFromCookies(
    makeCookieStore({ [cookieName]: "valid-user-session" }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "user-2",
          email: "customer@example.com",
          name: "Customer",
          status: true,
          labels: [],
          emailVerification: true,
        }),
      }),
    }
  );
  assert.equal(nonAdminRes.ok, false);
  assert.equal(nonAdminRes.status, 403);
});

test("requireAdminSessionFromCookies authorizes valid admin and never exposes session secret", async () => {
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  const cookieName = `a_session_${projectId}`;
  const secretValue = "super-secret-session-value";

  const okRes = await requireAdminSessionFromCookies(
    makeCookieStore({ [cookieName]: secretValue }),
    {
      accountFactory: () => ({
        get: async () => ({
          $id: "admin-1",
          email: "admin@motherwood.in",
          name: "MotherWood Admin",
          status: true,
          labels: ["admin"],
          emailVerification: true,
        }),
      }),
    }
  );

  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.user, {
    id: "admin-1",
    email: "admin@motherwood.in",
    name: "MotherWood Admin",
  });
  assert.equal(JSON.stringify(okRes).includes(secretValue), false);
});

test("AdminLayout uses Suspense + requireAdminSessionFromCookies + redirect and API requireAdmin remains intact", async () => {
  const layoutSrc = fs.readFileSync(
    new URL("../src/app/admin/layout.js", import.meta.url),
    "utf8"
  );
  assert.equal(layoutSrc.includes("Suspense"), true);
  assert.equal(layoutSrc.includes("requireAdminSessionFromCookies"), true);
  assert.equal(layoutSrc.includes('redirect("/admin/login")'), true);

  // Existing API-level requireAdmin rejects missing auth
  const apiReq = new Request("https://motherwood.in/api/admin/products");
  const apiRes = await requireAdmin(apiReq);
  assert.equal(apiRes.ok, false);
  assert.equal(apiRes.status, 401);
});
