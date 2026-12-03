import assert from "node:assert/strict";
import test from "node:test";
import {
  APPWRITE_READ_TIMEOUTS,
  AppwriteReadTimeoutError,
  isAppwriteReadTimeoutError,
  withReadTimeout,
} from "../src/lib/appwrite/readTimeout.js";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";
import { handleAdminLogin } from "../src/lib/appwrite/adminLogin.js";
import {
  checkAppwriteHealth,
  resetHealthCacheForTests,
} from "../src/lib/appwrite/health.js";
import {
  createPublicEnquiry,
  listAdminEnquiries,
  resolveProductsMap,
} from "../src/lib/appwrite/enquiries.js";
import {
  createPublicWorkshopRegistration,
  getWorkshopSeatStats,
} from "../src/lib/appwrite/workshops.js";

// ---------------------------------------------------------------------------
// 1-4. withReadTimeout & Error Distinction
// ---------------------------------------------------------------------------

test("withReadTimeout resolves before deadline and rejects with AppwriteReadTimeoutError on stall", async () => {
  const ok = await withReadTimeout(async () => "ok", {
    timeoutMs: 100,
    operation: "test.fastRead",
  });
  assert.equal(ok, "ok");

  let calls = 0;
  await assert.rejects(
    () =>
      withReadTimeout(
        () => {
          calls++;
          return new Promise((resolve) => setTimeout(() => resolve("late"), 80));
        },
        { timeoutMs: 15, operation: "test.stalledRead" }
      ),
    (err) => {
      assert.ok(err instanceof AppwriteReadTimeoutError);
      assert.equal(isAppwriteReadTimeoutError(err), true);
      assert.equal(err.code, "APPWRITE_READ_TIMEOUT");
      assert.equal(err.operation, "test.stalledRead");
      return true;
    }
  );
  // Never retries automatically
  assert.equal(calls, 1);
});

test("withReadTimeout preserves original non-timeout errors verbatim", async () => {
  const original = Object.assign(new Error("Document not found"), {
    code: 404,
    type: "document_not_found",
  });

  await assert.rejects(
    () =>
      withReadTimeout(
        async () => {
          throw original;
        },
        { timeoutMs: 100, operation: "test.notFound" }
      ),
    (err) => {
      assert.equal(err, original);
      assert.equal(isAppwriteReadTimeoutError(err), false);
      return true;
    }
  );
});

// ---------------------------------------------------------------------------
// 5. Admin Session Verification Timeout (requireAdmin & adminLogin)
// ---------------------------------------------------------------------------

test("requireAdmin returns 503 and does not authorize when account.get() times out", async () => {
  const req = new Request("http://127.0.0.1:3000/api/admin/enquiries", {
    method: "GET",
    headers: { authorization: "Bearer mock-jwt-token" },
  });

  const auth = await requireAdmin(req, {
    timeoutMs: 15,
    accountFactory: () => ({
      get: () => new Promise((resolve) => setTimeout(() => resolve({ $id: "u1", status: true, labels: ["admin"] }), 80)),
    }),
  });

  assert.equal(auth.ok, false);
  assert.equal(auth.status, 503);
  assert.equal(auth.error, "Authentication service is temporarily unavailable.");
});

test("handleAdminLogin post-session account.get() timeout returns 504 with no cookie", async () => {
  const req = new Request("http://127.0.0.1:3000/api/admin/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-real-ip": "127.0.0.1" },
    body: JSON.stringify({ email: "admin@motherwood.in", password: "secret" }),
  });

  const res = await handleAdminLogin(req, {
    rateLimitImpl: async () => ({ allowed: true, remaining: 4, retryAfterSeconds: 0 }),
    fetchImpl: async () =>
      new Response(JSON.stringify({ secret: "temp-secret" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    getAccountUser: () => {
      throw new AppwriteReadTimeoutError("adminLogin.account.get", APPWRITE_READ_TIMEOUTS.sessionVerify);
    },
  });

  assert.equal(res.status, 504);
  assert.equal(res.cookie, undefined);
  assert.equal(res.body.error, "Authentication timed out. Please try again.");
});

// ---------------------------------------------------------------------------
// 6-7. Health Endpoint Timeout & Cache Protection
// ---------------------------------------------------------------------------

test("checkAppwriteHealth returns 503 on timeout and does not cache timeout as healthy", async () => {
  resetHealthCacheForTests();

  const stalledTablesDB = {
    listRows: () =>
      new Promise((resolve) => setTimeout(() => resolve({ rows: [] }), 80)),
  };

  const first = await checkAppwriteHealth({
    tablesDBOverride: stalledTablesDB,
    timeoutMs: 15,
  });
  assert.equal(first.status, 503);
  assert.deepEqual(first.body, { ok: false, status: "error" });
  assert.equal(first.headers["Cache-Control"], "no-store");

  // Second call within error TTL still returns 503 (never cached as healthy)
  const second = await checkAppwriteHealth({
    tablesDBOverride: {
      listRows: async () => ({ rows: [] }),
    },
    timeoutMs: 15,
  });
  assert.equal(second.status, 503);
  assert.equal(second.body.ok, false);

  // Resetting cache allows healthy recovery
  resetHealthCacheForTests();
  const healthy = await checkAppwriteHealth({
    tablesDBOverride: {
      listRows: async () => ({ rows: [] }),
    },
    timeoutMs: 100,
  });
  assert.equal(healthy.status, 200);
  assert.deepEqual(healthy.body, { ok: true, status: "connected" });
  assert.equal(healthy.headers["Cache-Control"], "public, max-age=0, s-maxage=15");
});

// ---------------------------------------------------------------------------
// 8. Cached Public Read Timeout Is Not Converted Into Empty Success
// ---------------------------------------------------------------------------

test("cached public read timeout throws AppwriteReadTimeoutError instead of returning empty success", async () => {
  await assert.rejects(
    () =>
      withReadTimeout(
        () => new Promise((resolve) => setTimeout(() => resolve([]), 80)),
        { timeoutMs: 15, operation: "cachedPublic.workshops" }
      ),
    (err) => isAppwriteReadTimeoutError(err)
  );
});

// ---------------------------------------------------------------------------
// 9-10 & 14. P5-07b Graceful Degradation & Sanitized Operational Logging
// ---------------------------------------------------------------------------

test("getWorkshopSeatStats and resolveProductsMap degrade gracefully and emit sanitized logs without PII or secrets", async () => {
  const capturedLogs = [];
  const origStderrWrite = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk) => {
    capturedLogs.push(String(chunk));
    return true;
  };

  try {
    const failingTablesDB = {
      listRows: async () => {
        const err = new Error(
          "Upstream fail for secret-token-xyz customer@example.com 9876543210"
        );
        err.code = 503;
        err.type = "service_unavailable";
        throw err;
      },
    };

    const statsMap = await getWorkshopSeatStats(failingTablesDB, ["ws-1"]);
    assert.equal(statsMap.size, 0);

    const productsMap = await resolveProductsMap(failingTablesDB, ["prod-1"]);
    assert.equal(productsMap.size, 0);

    assert.equal(capturedLogs.length, 2);
    const serialized = capturedLogs.join("\n");
    assert.match(serialized, /getWorkshopSeatStats/);
    assert.match(serialized, /resolveProductsMap/);
    assert.equal(serialized.includes("secret-token-xyz"), false);
    assert.equal(serialized.includes("customer@example.com"), false);
    assert.equal(serialized.includes("9876543210"), false);
  } finally {
    process.stderr.write = origStderrWrite;
  }
});

// ---------------------------------------------------------------------------
// 11-13. Non-Idempotent Writes Never Auto-Retry & Workshop TX Rolls Back
// ---------------------------------------------------------------------------

test("createPublicEnquiry executes once without automatic retry on failure", async () => {
  let createCalls = 0;
  const failingTablesDB = {
    createRow: async () => {
      createCalls++;
      throw new Error("Simulated write failure");
    },
  };

  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "Aarav",
        phone: "9876543210",
        message: "Interested in wooden swing",
        tablesDBOverride: failingTablesDB,
      }),
    /Simulated write failure/
  );
  assert.equal(createCalls, 1);
});

test("createPublicWorkshopRegistration executes once without retry and rolls back transaction on failure", async () => {
  let createRowCalls = 0;
  let rollbackCalls = 0;

  const mockTablesDB = {
    listRows: async () => ({ rows: [] }),
    getRow: async () => ({
      $id: "ws-1",
      published: true,
      eventDate: "2099-12-31",
      capacity: 10,
      seatsBooked: 2,
    }),
    createTransaction: async () => ({ $id: "tx-123" }),
    incrementRowColumn: async () => ({}),
    createRow: async () => {
      createRowCalls++;
      throw Object.assign(new Error("Simulated registration failure"), { code: 500 });
    },
    updateTransaction: async ({ rollback }) => {
      if (rollback) rollbackCalls++;
      return {};
    },
  };

  await assert.rejects(
    () =>
      createPublicWorkshopRegistration({
        workshopId: "ws-1",
        customerName: "Meera",
        phone: "9876543210",
        numberOfParticipants: 2,
        tablesDBOverride: mockTablesDB,
      }),
    /Simulated registration failure/
  );

  assert.equal(createRowCalls, 1);
  assert.equal(rollbackCalls, 1);
});

// ---------------------------------------------------------------------------
// 15. Search-Based & Pagination Admin Read Timeouts
// ---------------------------------------------------------------------------

test("listAdminEnquiries rejects with AppwriteReadTimeoutError on search scan and pagination stalls", async () => {
  const stalledDB = {
    listRows: () =>
      new Promise((resolve) => setTimeout(() => resolve({ total: 0, rows: [] }), 80)),
  };

  await assert.rejects(
    () =>
      listAdminEnquiries({
        search: "arav",
        includeSummary: false,
        readTimeoutMs: 15,
        tablesDBOverride: stalledDB,
      }),
    (err) =>
      isAppwriteReadTimeoutError(err) &&
      err.operation === "listAdminEnquiries.searchScan"
  );

  await assert.rejects(
    () =>
      listAdminEnquiries({
        page: 2,
        includeSummary: false,
        readTimeoutMs: 15,
        tablesDBOverride: stalledDB,
      }),
    (err) =>
      isAppwriteReadTimeoutError(err) &&
      err.operation === "listAdminEnquiries.listRows"
  );
});
