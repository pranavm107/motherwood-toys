import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  createRequestId,
  getOrCreateRequestId,
  withRequestIdHeader,
} from "../src/lib/requestId.js";
import { createLogger, sanitizeError } from "../src/lib/logger.js";

test("createRequestId generates distinct 12-hex-character IDs", () => {
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const id = createRequestId();
    assert.match(id, /^[0-9a-f]{12}$/);
    assert.equal(seen.has(id), false);
    seen.add(id);
  }
});

test("getOrCreateRequestId reuses one ID per request, ignores client-supplied headers, and distinguishes separate requests", () => {
  const req1 = new Request("http://127.0.0.1:3000/api/admin/overview", {
    headers: {
      "x-request-id": "evil-client-id<script>",
      "x-correlation-id": "injected@example.com",
    },
  });
  const req2 = new Request("http://127.0.0.1:3000/api/admin/overview");

  const id1a = getOrCreateRequestId(req1);
  const id1b = getOrCreateRequestId(req1);
  const id2 = getOrCreateRequestId(req2);

  assert.equal(id1a, id1b);
  assert.notEqual(id1a, id2);
  assert.match(id1a, /^[0-9a-f]{12}$/);
  assert.equal(id1a.includes("evil"), false);
  assert.equal(id1a.includes("injected"), false);
});

test("structured logger emits requestId across multiple entries for one request, redacts secrets, handles circular objects, and suppresses debug in production", () => {
  const outLines = [];
  const errLines = [];
  const testLogger = createLogger({
    service: "motherwood-api",
    env: { NODE_ENV: "production", LOG_LEVEL: "debug", DEBUG_LOGS: "true" },
    writeOut: (l) => outLines.push(l),
    writeErr: (l) => errLines.push(l),
  });

  const req = new Request("http://127.0.0.1:3000/api/admin/products");
  const requestId = getOrCreateRequestId(req);

  const circular = { x: 1 };
  circular.self = circular;

  testLogger.debug("debug.suppressed", { requestId, outcome: "skipped" });
  assert.equal(outLines.length, 0);

  testLogger.info("api.request.started", {
    operation: "GET /api/admin/products",
    requestId,
    outcome: "started",
  });

  const err = new Error("DB error for customer@example.com secret_key_xyz");
  err.code = 503;
  testLogger.error("admin.products.list_failed", {
    operation: "GET /api/admin/products",
    requestId,
    outcome: "failed",
    nested: { a: 1 },
    circular,
    ...sanitizeError(err, { httpStatus: 500 }),
  });

  assert.equal(outLines.length, 1);
  assert.equal(errLines.length, 1);

  const startLog = JSON.parse(outLines[0]);
  const errLog = JSON.parse(errLines[0]);
  assert.equal(startLog.requestId, requestId);
  assert.equal(errLog.requestId, requestId);

  // Regression: 12-hex-char requestId containing 10 consecutive digits must not be redacted as a phone number
  testLogger.warn("request.id.digit_heavy", { requestId: "7681193659ca", outcome: "ok" });
  const digitHeavyLog = JSON.parse(errLines[1]);
  assert.equal(digitHeavyLog.requestId, "7681193659ca");
  assert.equal(errLog.level, "error");
  assert.equal(errLog.event, "admin.products.list_failed");
  assert.equal(errLog.service, "motherwood-api");
  assert.equal(Number.isNaN(Date.parse(errLog.timestamp)), false);
  assert.equal("nested" in errLog, false);
  assert.equal("circular" in errLog, false);
  assert.equal(errLines[0].includes("customer@example.com"), false);
  assert.equal(errLines[0].includes("secret_key_xyz"), false);
});

test("withRequestIdHeader attaches X-Request-ID without altering status, body, or Cache-Control, and all secondary API routes migrated from console.error", async () => {
  const req = new Request("http://127.0.0.1:3000/api/admin/settings");
  const requestId = getOrCreateRequestId(req);
  const res = withRequestIdHeader(
    new Response(JSON.stringify({ ok: false, error: "Unable to load website settings." }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
      },
    }),
    requestId
  );

  assert.equal(res.status, 500);
  assert.equal(res.headers.get("x-request-id"), requestId);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await res.json(), {
    ok: false,
    error: "Unable to load website settings.",
  });

  // Verify the 9 migrated API route files contain zero console.error calls and import logger + requestId
  const migratedRoutes = [
    "src/app/api/admin/settings/route.js",
    "src/app/api/admin/workshops/route.js",
    "src/app/api/admin/products/route.js",
    "src/app/api/admin/products/[id]/route.js",
    "src/app/api/admin/products/[id]/images/route.js",
    "src/app/api/admin/enquiries/route.js",
    "src/app/api/admin/overview/route.js",
    "src/app/api/admin/instagram/route.js",
    "src/app/api/enquiries/route.js",
  ];
  for (const relPath of migratedRoutes) {
    const src = fs.readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");
    assert.equal(src.includes("console.error"), false, `Unexpected console.error in ${relPath}`);
    assert.equal(src.includes("logger.error"), true, `Missing logger.error in ${relPath}`);
    assert.equal(src.includes("getOrCreateRequestId"), true, `Missing getOrCreateRequestId in ${relPath}`);
  }
});

async function loadRouteWithMocks(relRoutePath, mockStateKey) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-route-test-"));
  const loggerUrl = pathToFileURL(path.resolve("src/lib/logger.js")).href;
  const requestIdUrl = pathToFileURL(path.resolve("src/lib/requestId.js")).href;

  const mockNextServer = path.join(tmpDir, "next-server.mjs");
  fs.writeFileSync(
    mockNextServer,
    `export const NextResponse = {
      json(body, init = {}) {
        const headers = new Headers(init.headers || {});
        headers.set("content-type", "application/json");
        return new Response(JSON.stringify(body), { status: init.status || 200, headers });
      },
    };`,
    "utf8"
  );

  const mockAuth = path.join(tmpDir, "adminAuth.mjs");
  fs.writeFileSync(
    mockAuth,
    `export async function requireAdmin(req) {
      return globalThis[${JSON.stringify(mockStateKey)}].requireAdmin(req);
    }`,
    "utf8"
  );

  const mockProducts = path.join(tmpDir, "products.mjs");
  fs.writeFileSync(
    mockProducts,
    `export async function getDashboardOverview() {
      return globalThis[${JSON.stringify(mockStateKey)}].getDashboardOverview();
    }`,
    "utf8"
  );

  const mockEnquiries = path.join(tmpDir, "enquiries.mjs");
  fs.writeFileSync(
    mockEnquiries,
    `export async function listAdminEnquiries(opts) {
      return globalThis[${JSON.stringify(mockStateKey)}].listAdminEnquiries(opts);
    }`,
    "utf8"
  );

  const rawSource = fs.readFileSync(path.resolve(relRoutePath), "utf8");
  const rewritten = rawSource
    .replaceAll('"next/server"', JSON.stringify(pathToFileURL(mockNextServer).href))
    .replaceAll('"@/lib/appwrite/adminAuth"', JSON.stringify(pathToFileURL(mockAuth).href))
    .replaceAll('"@/lib/appwrite/products"', JSON.stringify(pathToFileURL(mockProducts).href))
    .replaceAll('"@/lib/appwrite/enquiries"', JSON.stringify(pathToFileURL(mockEnquiries).href))
    .replaceAll('"@/lib/logger"', JSON.stringify(loggerUrl))
    .replaceAll('"@/lib/requestId"', JSON.stringify(requestIdUrl));

  const routeFile = path.join(tmpDir, "route.mjs");
  fs.writeFileSync(routeFile, rewritten, "utf8");

  const mod = await import(`${pathToFileURL(routeFile).href}?t=${Date.now()}-${Math.random()}`);
  return {
    GET: mod.GET,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

test("admin overview and enquiries routes log sanitized auth_rejected warnings with matching X-Request-ID and preserve success/error behavior", async () => {
  const mockKey = "__mwAuthRejectTestState";
  const cases = [
    {
      relPath: "src/app/api/admin/overview/route.js",
      url: "http://127.0.0.1:3000/api/admin/overview",
      warnEvent: "admin.overview.auth_rejected",
      errEvent: "admin.overview.read_failed",
      operation: "GET /api/admin/overview",
    },
    {
      relPath: "src/app/api/admin/enquiries/route.js",
      url: "http://127.0.0.1:3000/api/admin/enquiries",
      warnEvent: "admin.enquiries.auth_rejected",
      errEvent: "admin.enquiries.list_failed",
      operation: "GET /api/admin/enquiries",
    },
  ];

  for (const c of cases) {
    const { GET, cleanup } = await loadRouteWithMocks(c.relPath, mockKey);
    const origOut = process.stdout.write.bind(process.stdout);
    const origErr = process.stderr.write.bind(process.stderr);

    try {
      // 1. Auth rejected (401 & 403): emits warn with matching X-Request-ID and zero sensitive info
      for (const rejectStatus of [401, 403]) {
        const outLogs = [];
        const errLogs = [];
        process.stdout.write = (chunk) => {
          outLogs.push(String(chunk));
          return true;
        };
        process.stderr.write = (chunk) => {
          errLogs.push(String(chunk));
          return true;
        };

        globalThis[mockKey] = {
          requireAdmin: async () => ({
            ok: false,
            status: rejectStatus,
            error: rejectStatus === 401 ? "Authentication required." : "Administrator privileges required.",
          }),
          getDashboardOverview: async () => ({}),
          listAdminEnquiries: async () => ({ items: [] }),
        };

        const req = new Request(c.url, {
          headers: {
            authorization: "Bearer secret-jwt-token",
            cookie: "a_session_proj=secret-session-cookie",
          },
        });
        const res = await GET(req);
        const body = await res.json();
        const headerReqId = res.headers.get("x-request-id");

        assert.equal(res.status, rejectStatus);
        assert.equal(body.ok, false);
        assert.match(headerReqId, /^[0-9a-f]{12}$/);
        assert.equal(outLogs.length, 0);
        assert.equal(errLogs.length, 1);

        const parsedWarn = JSON.parse(errLogs[0]);
        assert.equal(parsedWarn.level, "warn");
        assert.equal(parsedWarn.event, c.warnEvent);
        assert.equal(parsedWarn.service, "motherwood-api");
        assert.equal(typeof parsedWarn.operation, "string");
        assert.equal(parsedWarn.requestId, headerReqId);
        assert.equal(parsedWarn.outcome, "rejected");
        assert.equal(parsedWarn.httpStatus, rejectStatus);
        assert.equal(errLogs[0].includes("secret-jwt-token"), false);
        assert.equal(errLogs[0].includes("secret-session-cookie"), false);
      }

      // 2. Successful auth (200): does NOT emit auth_rejected warning
      const okOutLogs = [];
      const okErrLogs = [];
      process.stdout.write = (chunk) => {
        okOutLogs.push(String(chunk));
        return true;
      };
      process.stderr.write = (chunk) => {
        okErrLogs.push(String(chunk));
        return true;
      };

      globalThis[mockKey] = {
        requireAdmin: async () => ({ ok: true, user: { $id: "adm1", email: "admin@example.com" } }),
        getDashboardOverview: async () => ({ totalProducts: 5 }),
        listAdminEnquiries: async () => ({ enquiries: [], total: 0 }),
      };

      const okRes = await GET(new Request(c.url));
      assert.equal(okRes.status, 200);
      assert.equal(okOutLogs.length, 0);
      assert.equal(okErrLogs.length, 0);

      // 3. Downstream error (500): existing error logging behavior remains intact
      const failOutLogs = [];
      const failErrLogs = [];
      process.stdout.write = (chunk) => {
        failOutLogs.push(String(chunk));
        return true;
      };
      process.stderr.write = (chunk) => {
        failErrLogs.push(String(chunk));
        return true;
      };

      globalThis[mockKey] = {
        requireAdmin: async () => ({ ok: true, user: { $id: "adm1" } }),
        getDashboardOverview: async () => {
          const e = new Error("DB failed");
          e.code = "ECONNRESET";
          throw e;
        },
        listAdminEnquiries: async () => {
          const e = new Error("DB failed");
          e.code = "ECONNRESET";
          throw e;
        },
      };

      const failRes = await GET(new Request(c.url));
      assert.equal(failRes.status, 500);
      assert.equal(failOutLogs.length, 0);
      assert.equal(failErrLogs.length, 1);
      const parsedErr = JSON.parse(failErrLogs[0]);
      assert.equal(parsedErr.level, "error");
      assert.equal(parsedErr.event, c.errEvent);
      assert.equal(parsedErr.requestId, failRes.headers.get("x-request-id"));
    } finally {
      process.stdout.write = origOut;
      process.stderr.write = origErr;
      delete globalThis[mockKey];
      cleanup();
    }
  }
});
