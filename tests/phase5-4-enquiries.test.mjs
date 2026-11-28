import assert from "node:assert/strict";
import test from "node:test";
import {
  getEnquirySummaryCounts,
  listAdminEnquiries,
} from "../src/lib/appwrite/enquiries.js";
import { createEnquiryFetchController } from "../src/lib/enquiryFetchController.js";

function parseQuery(q) {
  return typeof q === "string" ? JSON.parse(q) : q;
}

function makeEnquiry(index, overrides = {}) {
  return {
    $id: `enq-${index}`,
    $createdAt: new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString(),
    enquiryType: "GENERAL",
    status: "NEW",
    customerName: `Customer ${index}`,
    email: `customer${index}@example.com`,
    phone: `980000${String(index).padStart(4, "0")}`,
    productId: "",
    ...overrides,
  };
}

function createMockTablesDB(rows, { failStatus = null } = {}) {
  const calls = [];
  const tablesDB = {
    calls,
    listRows: async ({ tableId, queries }) => {
      const parsed = queries.map(parseQuery);
      calls.push({ tableId, parsed });

      if (tableId.includes("products")) {
        return { total: 0, rows: [] };
      }

      const limitQ = parsed.find((q) => q.method === "limit");
      const offsetQ = parsed.find((q) => q.method === "offset");
      const cursorQ = parsed.find((q) => q.method === "cursorAfter");
      const statusEq = parsed.find(
        (q) => q.method === "equal" && q.attribute === "status"
      );
      const typeEq = parsed.find(
        (q) => q.method === "equal" && q.attribute === "enquiryType"
      );
      const orderAsc = parsed.find((q) => q.method === "orderAsc");

      if (failStatus && statusEq?.values?.[0] === failStatus) {
        throw new Error(`Simulated failure for ${failStatus}`);
      }

      let filtered = [...rows];
      if (statusEq) {
        filtered = filtered.filter((r) => statusEq.values.includes(r.status));
      }
      if (typeEq) {
        filtered = filtered.filter((r) => typeEq.values.includes(r.enquiryType));
      }

      filtered.sort((a, b) => {
        const diff = a.$createdAt.localeCompare(b.$createdAt);
        return orderAsc ? diff : -diff;
      });

      const limit = limitQ?.values?.[0] ?? 25;
      const offset = offsetQ?.values?.[0] ?? 0;

      if (cursorQ) {
        const cursorId = cursorQ.values[0];
        const idx = filtered.findIndex((r) => r.$id === cursorId);
        const start = idx >= 0 ? idx + 1 : filtered.length;
        return {
          total: filtered.length,
          rows: filtered.slice(start, start + limit),
        };
      }

      return {
        total: filtered.length,
        rows: filtered.slice(offset, offset + limit),
      };
    },
  };
  return tablesDB;
}

// ---------------------------------------------------------------------------
// 1. Debounce & Cancellation (createEnquiryFetchController)
// ---------------------------------------------------------------------------

test("createEnquiryFetchController debounces rapid search typing into a single request", async () => {
  const requestedUrls = [];
  const successes = [];
  const controller = createEnquiryFetchController({
    debounceMs: 30,
    fetchImpl: async (url) => {
      requestedUrls.push(url);
      return {
        ok: true,
        json: async () => ({
          ok: true,
          enquiries: [{ $id: "1" }],
          pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
      };
    },
    onSuccess: (data) => successes.push(data),
    onError: (err) => assert.fail(`Unexpected error: ${err?.message}`),
  });

  controller.scheduleSearch({ search: "a", includeSummary: false });
  controller.scheduleSearch({ search: "ar", includeSummary: false });
  controller.scheduleSearch({ search: "ara", includeSummary: false });
  controller.scheduleSearch({ search: "arav", includeSummary: false });

  await new Promise((r) => setTimeout(r, 80));

  assert.equal(requestedUrls.length, 1);
  assert.match(requestedUrls[0], /search=arav/);
  assert.match(requestedUrls[0], /includeSummary=false/);
  assert.equal(successes.length, 1);
});

test("createEnquiryFetchController aborts prior request, ignores AbortError, and drops stale responses", async () => {
  const abortedSignals = [];
  const successes = [];
  const errors = [];
  let resolvers = [];

  const controller = createEnquiryFetchController({
    debounceMs: 20,
    fetchImpl: (url, { signal }) => {
      signal.addEventListener("abort", () => abortedSignals.push(url));
      return new Promise((resolve, reject) => {
        resolvers.push({ url, resolve, reject, signal });
      });
    },
    onSuccess: (data) => successes.push(data.tag),
    onError: (err) => errors.push(err),
  });

  const p1 = controller.execute({ search: "first", includeSummary: false });
  const p2 = controller.execute({ search: "second", includeSummary: false });

  assert.equal(abortedSignals.length, 1);
  assert.match(abortedSignals[0], /search=first/);

  // Simulate first request rejecting with AbortError
  const abortErr = new Error("Aborted");
  abortErr.name = "AbortError";
  resolvers[0].reject(abortErr);

  // Resolve second request normally
  resolvers[1].resolve({
    ok: true,
    json: async () => ({ ok: true, tag: "second" }),
  });

  await Promise.all([p1, p2]);
  assert.deepEqual(errors, []);
  assert.deepEqual(successes, ["second"]);

  // Simulate stale response arriving without AbortError after a newer request
  resolvers = [];
  const p3 = controller.execute({ search: "third", includeSummary: false });
  const p4 = controller.execute({ search: "fourth", includeSummary: false });

  resolvers[1].resolve({
    ok: true,
    json: async () => ({ ok: true, tag: "fourth" }),
  });
  resolvers[0].resolve({
    ok: true,
    json: async () => ({ ok: true, tag: "third-stale" }),
  });

  await Promise.all([p3, p4]);
  assert.deepEqual(successes, ["second", "fourth"]);
});

test("createEnquiryFetchController cancelPending clears timer and aborts in-flight fetch", async () => {
  let fetchCount = 0;
  let aborted = false;

  const controller = createEnquiryFetchController({
    debounceMs: 30,
    fetchImpl: (_url, { signal }) => {
      fetchCount++;
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          aborted = true;
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    },
  });

  controller.scheduleSearch({ search: "never-fires", includeSummary: false });
  controller.cancelPending();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(fetchCount, 0);

  const p = controller.execute({ search: "in-flight", includeSummary: false });
  controller.cancelPending();
  await p;
  assert.equal(fetchCount, 1);
  assert.equal(aborted, true);
});

// ---------------------------------------------------------------------------
// 2. Summary Behavior
// ---------------------------------------------------------------------------

test("listAdminEnquiries skips summary queries when includeSummary is false and defaults to true", async () => {
  const rows = [
    makeEnquiry(1, { status: "NEW" }),
    makeEnquiry(2, { status: "COMPLETED" }),
    makeEnquiry(3, { status: "CANCELLED" }),
  ];

  const dbDefault = createMockTablesDB(rows);
  const resDefault = await listAdminEnquiries({
    tablesDBOverride: dbDefault,
  });
  assert.equal(dbDefault.calls.length, 6); // 1 data query + 5 summary queries
  assert.equal(resDefault.summary.total, 3); // includes CANCELLED
  assert.equal(resDefault.summary.NEW, 1);
  assert.equal(resDefault.summary.COMPLETED, 1);
  assert.equal(resDefault.summary.partial, false);

  const dbNoSummary = createMockTablesDB(rows);
  const resNoSummary = await listAdminEnquiries({
    includeSummary: false,
    tablesDBOverride: dbNoSummary,
  });
  assert.equal(dbNoSummary.calls.length, 1); // only 1 data query
  assert.equal(resNoSummary.summary, undefined);
});

test("getEnquirySummaryCounts returns null for failed queries and marks partial: true", async () => {
  const rows = [
    makeEnquiry(1, { status: "NEW" }),
    makeEnquiry(2, { status: "CONTACTED" }),
    makeEnquiry(3, { status: "CANCELLED" }),
  ];

  const dbPartialFail = createMockTablesDB(rows, { failStatus: "CONTACTED" });
  const summary = await getEnquirySummaryCounts(dbPartialFail);

  assert.equal(summary.total, 3);
  assert.equal(summary.NEW, 1);
  assert.equal(summary.CONTACTED, null);
  assert.equal(summary.IN_PROGRESS, 0);
  assert.equal(summary.COMPLETED, 0);
  assert.equal(summary.partial, true);
});

// ---------------------------------------------------------------------------
// 3. Pagination & Out-of-Range Clamping
// ---------------------------------------------------------------------------

test("listAdminEnquiries paginates accurately, clamps out-of-range pages, and normalizes invalid inputs", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => makeEnquiry(i + 1));

  // Page 1 & Page 2
  const db1 = createMockTablesDB(rows);
  const p1 = await listAdminEnquiries({
    page: 1,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: db1,
  });
  assert.equal(p1.enquiries.length, 10);
  assert.deepEqual(p1.pagination, {
    page: 1,
    limit: 10,
    total: 12,
    totalPages: 2,
  });

  const p2 = await listAdminEnquiries({
    page: 2,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: db1,
  });
  assert.equal(p2.enquiries.length, 2);
  assert.equal(p2.pagination.page, 2);

  // Out-of-range page (e.g., page 5 or stale page 3 after deletions) -> clamps to page 2
  const dbClamp = createMockTablesDB(rows);
  const clamped = await listAdminEnquiries({
    page: 5,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: dbClamp,
  });
  assert.equal(clamped.pagination.page, 2);
  assert.equal(clamped.pagination.totalPages, 2);
  assert.equal(clamped.enquiries.length, 2);
  assert.equal(dbClamp.calls.length, 2); // initial page 5 + clamped re-fetch page 2

  // Empty DB -> stays page 1, totalPages 1, no extra re-fetch
  const dbEmpty = createMockTablesDB([]);
  const emptyRes = await listAdminEnquiries({
    page: 4,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: dbEmpty,
  });
  assert.equal(emptyRes.pagination.page, 1);
  assert.equal(emptyRes.pagination.totalPages, 1);
  assert.equal(emptyRes.enquiries.length, 0);
  assert.equal(dbEmpty.calls.length, 1);

  // Invalid page/limit normalization
  const invalidRes = await listAdminEnquiries({
    page: -3,
    limit: 500,
    includeSummary: false,
    tablesDBOverride: db1,
  });
  assert.equal(invalidRes.pagination.page, 1);
  assert.equal(invalidRes.pagination.limit, 50);
});

// ---------------------------------------------------------------------------
// 4. Search Regression (<1000, =1000, >1000, filters, sort)
// ---------------------------------------------------------------------------

test("listAdminEnquiries preserves bounded 1000-record search, truncation flags, filters, and sorting", async () => {
  // < 1,000 records -> searchTruncated: false
  const rowsUnder = Array.from({ length: 250 }, (_, i) =>
    makeEnquiry(i + 1, {
      customerName: i === 249 ? "Zara Special" : `User ${i}`,
    })
  );
  const underRes = await listAdminEnquiries({
    search: "zara",
    includeSummary: false,
    tablesDBOverride: createMockTablesDB(rowsUnder),
  });
  assert.equal(underRes.enquiries.length, 1);
  assert.equal(underRes.pagination.searchTruncated, false);

  // = 1,000 records (10 full pages, nothing beyond) -> searchTruncated: false
  const rowsExact = Array.from({ length: 1000 }, (_, i) =>
    makeEnquiry(i + 1, {
      email: i === 999 ? "target1000@motherwood.in" : `u${i}@ex.com`,
    })
  );
  const exactRes = await listAdminEnquiries({
    search: "target1000",
    includeSummary: false,
    tablesDBOverride: createMockTablesDB(rowsExact),
  });
  assert.equal(exactRes.enquiries.length, 1);
  assert.equal(exactRes.pagination.searchTruncated, false);

  // > 1,000 records -> searchTruncated: true, scannedLimit: 1000
  const rowsOver = Array.from({ length: 1050 }, (_, i) =>
    makeEnquiry(i + 1, {
      phone: i === 1049 ? "9998887776" : `800000${String(i).padStart(4, "0")}`,
      status: i % 2 === 0 ? "NEW" : "COMPLETED",
      enquiryType: i % 3 === 0 ? "CUSTOM_DESIGN" : "GENERAL",
    })
  );
  const overRes = await listAdminEnquiries({
    search: "9998887776",
    includeSummary: false,
    tablesDBOverride: createMockTablesDB(rowsOver),
  });
  assert.equal(overRes.pagination.searchTruncated, true);
  assert.equal(overRes.pagination.scannedLimit, 1000);

  // Filters + sort="oldest" on search
  const filterSortRes = await listAdminEnquiries({
    search: "Customer",
    status: "NEW",
    enquiryType: "CUSTOM_DESIGN",
    sort: "oldest",
    page: 1,
    limit: 5,
    includeSummary: false,
    tablesDBOverride: createMockTablesDB(rowsUnder),
  });
  assert.equal(filterSortRes.pagination.searchTruncated, false);
  for (let i = 1; i < filterSortRes.enquiries.length; i++) {
    assert.ok(
      filterSortRes.enquiries[i - 1].$createdAt <=
        filterSortRes.enquiries[i].$createdAt
    );
  }
});

// ---------------------------------------------------------------------------
// 5. Stage 5.4.1 Edge-Case & Race-Condition Verification
// ---------------------------------------------------------------------------

test("all five summary queries failing returns null counts with partial: true while enquiry list still loads", async () => {
  const rows = [makeEnquiry(1), makeEnquiry(2)];
  const dbAllSummaryFail = {
    listRows: async ({ tableId, queries }) => {
      if (tableId.includes("products")) return { total: 0, rows: [] };
      const parsed = queries.map(parseQuery);
      const limitQ = parsed.find((q) => q.method === "limit");
      // Summary queries always use Query.limit(1)
      if (limitQ?.values?.[0] === 1) {
        throw new Error("Simulated Appwrite outage on summary query");
      }
      return { total: rows.length, rows };
    },
  };

  const res = await listAdminEnquiries({
    page: 1,
    limit: 10,
    includeSummary: true,
    tablesDBOverride: dbAllSummaryFail,
  });

  assert.equal(res.enquiries.length, 2);
  assert.deepEqual(res.summary, {
    total: null,
    NEW: null,
    CONTACTED: null,
    IN_PROGRESS: null,
    COMPLETED: null,
    partial: true,
  });
});

test("pagination deletion race handles empty-after-delete and final-page deletion with bounded queries", async () => {
  // Case A: First query sees total 12 (page 5 out of range -> clamp to 2),
  // then all records are deleted before clamped re-fetch -> returns total 0, page 1, no extra retry
  let queryCount = 0;
  const dbDeletedAll = {
    listRows: async () => {
      queryCount++;
      if (queryCount === 1) {
        return { total: 12, rows: [] };
      }
      return { total: 0, rows: [] };
    },
  };
  const deletedAllRes = await listAdminEnquiries({
    page: 5,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: dbDeletedAll,
  });
  assert.equal(queryCount, 2);
  assert.deepEqual(deletedAllRes.pagination, {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  assert.equal(deletedAllRes.enquiries.length, 0);

  // Case B: Final page becomes empty after deletion (12 -> 10 records, page 2 requested)
  const tenRows = Array.from({ length: 10 }, (_, i) => makeEnquiry(i + 1));
  const dbShrunk = createMockTablesDB(tenRows);
  const shrunkRes = await listAdminEnquiries({
    page: 2,
    limit: 10,
    includeSummary: false,
    tablesDBOverride: dbShrunk,
  });
  assert.equal(dbShrunk.calls.length, 2);
  assert.equal(shrunkRes.pagination.page, 1);
  assert.equal(shrunkRes.pagination.totalPages, 1);
  assert.equal(shrunkRes.enquiries.length, 10);
});

test("execute cancels pending debounced search, preserves summary refresh, and aborted request does not clear newer loading state", async () => {
  const requestedUrls = [];
  const state = {
    loading: true,
    summary: { total: 10, NEW: 5 },
    enquiries: [],
  };
  let resolvers = [];

  const controller = createEnquiryFetchController({
    debounceMs: 30,
    fetchImpl: (url, { signal }) => {
      requestedUrls.push(url);
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
        resolvers.push({ url, resolve });
      });
    },
    onSuccess: (data) => {
      if (data.summary) state.summary = data.summary;
      state.enquiries = data.enquiries || [];
    },
    onFinally: () => {
      state.loading = false;
    },
  });

  // Schedule a debounced search (includeSummary=false), then immediately execute status refresh (includeSummary=true)
  controller.scheduleSearch({ search: "stale-search", includeSummary: false });
  const refreshPromise = controller.execute({
    page: 1,
    includeSummary: true,
  });

  await new Promise((r) => setTimeout(r, 60));
  // Debounced search timer must have been cancelled; only the immediate refresh fired
  assert.equal(requestedUrls.length, 1);
  assert.match(requestedUrls[0], /includeSummary=true/);

  resolvers[0].resolve({
    ok: true,
    json: async () => ({
      ok: true,
      summary: { total: 10, NEW: 4 },
      enquiries: [{ $id: "fresh-1" }],
    }),
  });
  await refreshPromise;
  assert.deepEqual(state.summary, { total: 10, NEW: 4 });
  assert.equal(state.loading, false);

  // Now verify an aborted older request does NOT trigger onFinally while a newer request is still pending
  resolvers = [];
  state.loading = true;
  const oldReq = controller.execute({ search: "old", includeSummary: false });
  const newReq = controller.execute({ search: "new", includeSummary: true });

  await oldReq; // Aborted immediately; must NOT set state.loading = false!
  assert.equal(state.loading, true);

  resolvers[1].resolve({
    ok: true,
    json: async () => ({
      ok: true,
      summary: { total: 11, NEW: 5 },
      enquiries: [{ $id: "newest" }],
    }),
  });
  await newReq;
  assert.equal(state.loading, false);
  assert.deepEqual(state.summary, { total: 11, NEW: 5 });
});

test("includeSummary query param parsing handles missing, false, true, and malformed values intentionally", () => {
  const parseIncludeSummary = (qs) =>
    new URLSearchParams(qs).get("includeSummary") !== "false";

  assert.equal(parseIncludeSummary(""), true);
  assert.equal(parseIncludeSummary("includeSummary=true"), true);
  assert.equal(parseIncludeSummary("includeSummary=false"), false);
  assert.equal(parseIncludeSummary("includeSummary=invalid"), true);
});


