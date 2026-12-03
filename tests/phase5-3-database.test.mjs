import assert from "node:assert/strict";
import test from "node:test";
import { listImagesForProducts } from "../src/lib/appwrite/products.js";
import {
  getWorkshopSeatStats,
  listAdminWorkshops,
} from "../src/lib/appwrite/workshops.js";
import {
  listAdminEnquiries,
  resolveProductsMap,
} from "../src/lib/appwrite/enquiries.js";

function parseQuery(q) {
  return typeof q === "string" ? JSON.parse(q) : q;
}

test("listImagesForProducts handles empty, single, multiple, paginated, and unrelated rows", async () => {
  let calls = 0;
  const mockTablesDB = {
    listRows: async ({ queries }) => {
      calls++;
      const parsed = queries.map(parseQuery);
      const eq = parsed.find((q) => q.method === "equal" && q.attribute === "productId");
      assert.ok(eq, "Expected Query.equal('productId', ...)");
      const cursor = parsed.find((q) => q.method === "cursorAfter")?.values?.[0];

      if (!cursor) {
        // Return 100 rows on page 1 + 1 unrelated row to verify filtering
        const rows = Array.from({ length: 100 }, (_, i) => ({
          $id: `img-${i}`,
          productId: i % 2 === 0 ? "p1" : "p2",
          displayOrder: i,
        }));
        rows[99] = { $id: "img-99", productId: "unrelated-p", displayOrder: 99 };
        return { rows };
      }
      return {
        rows: [
          { $id: "img-100", productId: "p1", displayOrder: 100 },
        ],
      };
    },
  };

  // Empty array -> 0 DB calls
  const empty = await listImagesForProducts(mockTablesDB, []);
  assert.equal(empty.size, 0);
  assert.equal(calls, 0);

  // Multi-page + unrelated exclusion + order preserved
  const map = await listImagesForProducts(mockTablesDB, ["p1", "p2", "p1"]);
  assert.equal(calls, 2);
  assert.equal(map.has("unrelated-p"), false);
  assert.equal(map.get("p1").length, 51);
  assert.equal(map.get("p2").length, 49);
  assert.equal(map.get("p1")[0].displayOrder, 0);
  assert.equal(map.get("p1")[50].displayOrder, 100);
});

test("getWorkshopSeatStats handles zero regs, cancelled status, duplicates, and pagination", async () => {
  let calls = 0;
  const mockTablesDB = {
    listRows: async ({ queries }) => {
      calls++;
      const parsed = queries.map(parseQuery);
      const eq = parsed.find((q) => q.method === "equal" && q.attribute === "workshopId");
      assert.ok(eq, "Expected Query.equal('workshopId', ...)");
      const cursor = parsed.find((q) => q.method === "cursorAfter")?.values?.[0];

      if (!cursor) {
        const rows = Array.from({ length: 100 }, (_, i) => ({
          $id: `reg-${i}`,
          workshopId: "w1",
          status: i === 0 ? "CANCELLED" : "CONFIRMED",
          numberOfParticipants: 2,
        }));
        return { rows };
      }
      return {
        rows: [
          // Duplicate row ID from boundary should not be double-counted
          { $id: "reg-99", workshopId: "w1", status: "CONFIRMED", numberOfParticipants: 2 },
          { $id: "reg-100", workshopId: "w2", status: "ATTENDED", numberOfParticipants: 3 },
        ],
      };
    },
  };

  const empty = await getWorkshopSeatStats(mockTablesDB, []);
  assert.equal(empty.size, 0);
  assert.equal(calls, 0);

  const stats = await getWorkshopSeatStats(mockTablesDB, ["w1", "w2", "w3"]);
  assert.equal(calls, 2);
  // w1: 100 rows total, 1 CANCELLED -> 99 * 2 = 198 seats
  assert.deepEqual(stats.get("w1"), { seatsBooked: 198, totalParticipants: 198, registrationCount: 100 });
  assert.deepEqual(stats.get("w2"), { seatsBooked: 3, totalParticipants: 3, registrationCount: 1 });
  assert.equal(stats.get("w3"), undefined);
});

test("resolveProductsMap filters by $id and handles empty or missing products", async () => {
  let calls = 0;
  const mockTablesDB = {
    listRows: async ({ queries }) => {
      calls++;
      const parsed = queries.map(parseQuery);
      const eq = parsed.find((q) => q.method === "equal" && q.attribute === "$id");
      assert.ok(eq, "Expected Query.equal('$id', ...)");
      return {
        rows: [{ $id: "p1", Name: "Koala Swing", productcode: "MW-KS001" }],
      };
    },
  };

  const empty = await resolveProductsMap(mockTablesDB, [null, ""]);
  assert.equal(empty.size, 0);
  assert.equal(calls, 0);

  const map = await resolveProductsMap(mockTablesDB, ["p1", "missing-id", "p1"]);
  assert.equal(calls, 1);
  assert.deepEqual(map.get("p1"), { name: "Koala Swing", code: "MW-KS001" });
  assert.equal(map.get("missing-id"), undefined);
});

test("listAdminEnquiries supports pagination, >100-row cursor search, status filter, and exact summary", async () => {
  const allRows = Array.from({ length: 140 }, (_, i) => ({
    $id: `enq-${i}`,
    $createdAt: `2026-11-28T00:${String(i % 60).padStart(2, "0")}:00Z`,
    customerName: i >= 120 ? `Target Parent ${i}` : `Other Parent ${i}`,
    phone: "9876543210",
    email: `p${i}@example.com`,
    enquiryType: "GENERAL",
    status: i % 2 === 0 ? "NEW" : "COMPLETED",
    message: "Hello there",
  }));

  const mockTablesDB = {
    listRows: async ({ tableId, queries }) => {
      const parsed = queries.map(parseQuery);
      if (tableId === (process.env.APPWRITE_PRODUCTS_TABLE_ID || "products")) {
        return { rows: [] };
      }
      const limit = parsed.find((q) => q.method === "limit")?.values?.[0] || 100;
      const offset = parsed.find((q) => q.method === "offset")?.values?.[0] || 0;
      const cursor = parsed.find((q) => q.method === "cursorAfter")?.values?.[0];
      const statusEq = parsed.find((q) => q.method === "equal" && q.attribute === "status")?.values?.[0];

      const filtered = statusEq
        ? allRows.filter((r) => r.status === statusEq)
        : allRows;

      if (limit === 1) {
        return { rows: filtered.slice(0, 1), total: filtered.length };
      }

      if (cursor) {
        const idx = filtered.findIndex((r) => r.$id === cursor);
        return { rows: filtered.slice(idx + 1, idx + 1 + limit), total: filtered.length };
      }
      return { rows: filtered.slice(offset, offset + limit), total: filtered.length };
    },
  };

  // Page 2 without search
  const page2 = await listAdminEnquiries({
    page: 2,
    limit: 10,
    tablesDBOverride: mockTablesDB,
  });
  assert.equal(page2.enquiries.length, 10);
  assert.equal(page2.enquiries[0].$id, "enq-10");
  assert.equal(page2.pagination.total, 140);
  assert.equal(page2.summary.total, 140);
  assert.equal(page2.summary.NEW, 70);
  assert.equal(page2.summary.COMPLETED, 70);

  // Search matching rows beyond index 100 (rows 120..139 = 20 matches)
  const searchRes = await listAdminEnquiries({
    search: "Target Parent",
    page: 2,
    limit: 10,
    tablesDBOverride: mockTablesDB,
  });
  assert.equal(searchRes.pagination.total, 20);
  assert.equal(searchRes.enquiries.length, 10);
  assert.equal(searchRes.enquiries[0].$id, "enq-130");

  // Search with no matches
  const noMatch = await listAdminEnquiries({
    search: "NonexistentXYZ",
    tablesDBOverride: mockTablesDB,
  });
  assert.equal(noMatch.pagination.total, 0);
  assert.equal(noMatch.enquiries.length, 0);
  assert.equal(noMatch.pagination.searchTruncated, false);
});

test("listAdminEnquiries detects exact 1,000 vs >1,000 records and sets searchTruncated", async () => {
  const makeDataset = (count) =>
    Array.from({ length: count }, (_, i) => ({
      $id: `e-${i}`,
      $createdAt: `2026-11-28T00:00:00Z`,
      customerName: i === 500 || i === 1002 ? `MatchUser ${i}` : `Parent ${i}`,
      phone: "9876543210",
      email: `e${i}@example.com`,
      enquiryType: "GENERAL",
      status: "NEW",
      message: "Hello",
    }));

  const makeMock = (rows) => ({
    listRows: async ({ queries }) => {
      const parsed = queries.map(parseQuery);
      const limit = parsed.find((q) => q.method === "limit")?.values?.[0] || 100;
      const cursor = parsed.find((q) => q.method === "cursorAfter")?.values?.[0];
      if (cursor) {
        const idx = rows.findIndex((r) => r.$id === cursor);
        return { rows: rows.slice(idx + 1, idx + 1 + limit), total: rows.length };
      }
      return { rows: rows.slice(0, limit), total: rows.length };
    },
  });

  // Exactly 1,000 records -> searchTruncated: false
  const exact1000 = await listAdminEnquiries({
    search: "MatchUser",
    tablesDBOverride: makeMock(makeDataset(1000)),
  });
  assert.equal(exact1000.pagination.total, 1);
  assert.equal(exact1000.pagination.searchTruncated, false);

  // 1,005 records with match at 500 and 1002 (beyond scan limit) -> searchTruncated: true, stops at 1,000
  const over1000 = await listAdminEnquiries({
    search: "MatchUser",
    tablesDBOverride: makeMock(makeDataset(1005)),
  });
  assert.equal(over1000.pagination.total, 1);
  assert.equal(over1000.enquiries[0].$id, "e-500");
  assert.equal(over1000.pagination.searchTruncated, true);
  assert.equal(over1000.pagination.scannedLimit, 1000);
});

test("listAdminWorkshops executes independent queries, paginates, and maps seat stats", async () => {
  const mockTablesDB = {
    listRows: async ({ tableId }) => {
      if (tableId === (process.env.APPWRITE_WORKSHOPS_TABLE_ID || "workshops")) {
        return {
          total: 2,
          rows: [
            { $id: "w1", title: "Woodworking 101", slug: "w1", published: true, capacity: 10, eventDate: "2027-01-01T10:00:00Z" },
            { $id: "w2", title: "Draft Session", slug: "w2", published: false, capacity: 8, eventDate: "2027-02-01T10:00:00Z" },
          ],
        };
      }
      return {
        total: 1,
        rows: [{ $id: "r1", workshopId: "w1", status: "CONFIRMED", numberOfParticipants: 4 }],
      };
    },
  };

  const res = await listAdminWorkshops({ page: 1, limit: 10, tablesDBOverride: mockTablesDB });
  assert.equal(res.workshops.length, 2);
  assert.equal(res.summary.totalWorkshops, 2);
  assert.equal(res.summary.publishedWorkshops, 1);
  assert.equal(res.workshops[0].seatsBooked, 4);
  assert.equal(res.workshops[1].seatsBooked, 0);
});

