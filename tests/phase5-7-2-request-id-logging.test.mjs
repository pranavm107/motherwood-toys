import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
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
