import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";
import { appwriteConfig } from "../src/lib/appwrite/config.js";
import { listAdminInstagramPosts } from "../src/lib/appwrite/instagram.js";
import { listMediaFiles } from "../src/lib/appwrite/storage.js";
import {
  createPublicWorkshopRegistration,
  listAdminWorkshopRegistrations,
  listAdminWorkshops,
} from "../src/lib/appwrite/workshops.js";

function parseCursorAndLimit(queries = []) {
  let cursor = null;
  let limit = 100;
  for (const q of queries) {
    const s = String(q);
    const cursorMatch = s.match(/cursorAfter\("([^"]+)"\)/) || s.match(/"method":"cursorAfter","values":\["([^"]+)"\]/);
    if (s.includes("cursorAfter") && cursorMatch) cursor = cursorMatch[1];
    const limitMatch = s.match(/limit\((\d+)\)/) || s.match(/"method":"limit","values":\[(\d+)\]/);
    if (limitMatch) limit = Number(limitMatch[1]);
  }
  return { cursor, limit };
}

function paginateArray(items, queries) {
  const { cursor, limit } = parseCursorAndLimit(queries);
  let start = 0;
  if (cursor) {
    const idx = items.findIndex((item) => item.$id === cursor);
    start = idx >= 0 ? idx + 1 : items.length;
  }
  return items.slice(start, start + limit);
}

// ---------------------------------------------------------------------------
// R-04A: Workshop Registration Capacity & Concurrency
// ---------------------------------------------------------------------------

test("createPublicWorkshopRegistration uses atomic transaction when seatsBooked exists and blocks overbooking", async () => {
  let currentBooked = 9;
  const capacity = 10;
  let committed = 0;
  let rolledBack = 0;

  const tablesDBOverride = {
    async listRows() {
      return { rows: [] };
    },
    async getRow({ tableId, rowId }) {
      if (tableId === appwriteConfig.workshopsTableId) {
        return {
          $id: rowId,
          published: true,
          eventDate: new Date(Date.now() + 86400_000).toISOString(),
          capacity,
          seatsBooked: currentBooked,
        };
      }
      const err = new Error("Not found");
      err.code = 404;
      throw err;
    },
    async createTransaction() {
      return { $id: "tx-1" };
    },
    async incrementRowColumn({ value, max }) {
      if (currentBooked + value > max) {
        const err = new Error("Value exceeds max limit");
        err.code = 400;
        throw err;
      }
      currentBooked += value;
    },
    async createRow({ rowId, data }) {
      return { $id: rowId === "unique()" ? `reg-${currentBooked}` : rowId, ...data };
    },
    async updateTransaction({ commit, rollback }) {
      if (commit) committed++;
      if (rollback) rolledBack++;
    },
  };

  // Two concurrent 1-seat requests when 1 seat remains -> exactly 1 succeeds, 1 fails 409
  const results = await Promise.allSettled([
    createPublicWorkshopRegistration({
      workshopId: "ws-1",
      customerName: "Parent A",
      phone: "9876543210",
      numberOfParticipants: 1,
      tablesDBOverride,
    }),
    createPublicWorkshopRegistration({
      workshopId: "ws-1",
      customerName: "Parent B",
      phone: "9876543211",
      numberOfParticipants: 1,
      tablesDBOverride,
    }),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(currentBooked, 10);
  assert.equal(committed, 1);
  assert.equal(rolledBack, 1);
});

test("createPublicWorkshopRegistration fallback (without seatsBooked) paginates >500 registrations and resolves concurrent tie deterministically", async () => {
  // 505 existing 1-seat registrations; capacity = 506 (1 seat remaining)
  const regs = Array.from({ length: 505 }, (_, i) => ({
    $id: `reg-${String(i + 1).padStart(4, "0")}`,
    workshopId: "ws-fallback",
    status: "CONFIRMED",
    numberOfParticipants: 1,
    $createdAt: `2026-11-01T00:00:${String(i % 60).padStart(2, "0")}.000Z`,
  }));

  let seq = 0;
  const tablesDBOverride = {
    async listRows() {
      return { rows: [] };
    },
    async getRow({ tableId, rowId }) {
      if (tableId === appwriteConfig.workshopsTableId) {
        return {
          $id: rowId,
          published: true,
          eventDate: new Date(Date.now() + 86400_000).toISOString(),
          capacity: 506,
          // intentionally no seatsBooked column
        };
      }
      const err = new Error("Not found");
      err.code = 404;
      throw err;
    },
    async listRows({ tableId, queries = [] }) {
      if (tableId === appwriteConfig.workshopRegistrationsTableId) {
        return { rows: paginateArray(regs, queries) };
      }
      return { rows: [] };
    },
    async createRow({ data }) {
      seq++;
      const row = {
        $id: `reg-new-${seq}`,
        $createdAt: `2026-11-30T10:00:0${seq}.000Z`,
        ...data,
      };
      regs.push(row);
      return row;
    },
    async deleteRow({ rowId }) {
      const idx = regs.findIndex((r) => r.$id === rowId);
      if (idx >= 0) regs.splice(idx, 1);
    },
  };

  // Both pass pre-check simultaneously before either commits; deterministic tie-breaker keeps #1 and rolls back #2
  const results = await Promise.allSettled([
    createPublicWorkshopRegistration({
      workshopId: "ws-fallback",
      customerName: "First",
      phone: "9876543210",
      numberOfParticipants: 1,
      tablesDBOverride,
    }),
    createPublicWorkshopRegistration({
      workshopId: "ws-fallback",
      customerName: "Second",
      phone: "9876543211",
      numberOfParticipants: 1,
      tablesDBOverride,
    }),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(regs.length, 506);
});

// ---------------------------------------------------------------------------
// R-04B: Workshop & Registration Pagination
// ---------------------------------------------------------------------------

test("listAdminWorkshops cursor-paginates beyond 100 records and preserves stats", async () => {
  const workshops = Array.from({ length: 135 }, (_, i) => ({
    $id: `ws-${i + 1}`,
    title: `Workshop ${i + 1}`,
    slug: `workshop-${i + 1}`,
    eventDate: new Date(Date.now() + (i + 1) * 3600_000).toISOString(),
    published: i % 2 === 0,
    capacity: 10,
    seatsBooked: 2,
  }));

  const tablesDBOverride = {
    async listRows({ tableId, queries = [] }) {
      if (tableId === appwriteConfig.workshopsTableId) {
        return { rows: paginateArray(workshops, queries), total: workshops.length };
      }
      if (tableId === appwriteConfig.workshopRegistrationsTableId) {
        return { rows: [], total: 270 };
      }
      return { rows: [], total: 0 };
    },
  };

  const page2 = await listAdminWorkshops({ page: 14, limit: 10, tablesDBOverride });
  assert.equal(page2.pagination.total, 135);
  assert.equal(page2.pagination.totalPages, 14);
  assert.equal(page2.workshops.length, 5);
  assert.equal(page2.summary.totalWorkshops, 135);
  assert.equal(page2.summary.totalRegistrations, 270);
});

test("listAdminWorkshopRegistrations supports >500 full retrieval, cursor pagination, invalid cursor, and failure propagation", async () => {
  const regs = Array.from({ length: 550 }, (_, i) => ({
    $id: `reg-${i + 1}`,
    workshopId: "ws-1",
    customerName: `Guest ${i + 1}`,
    phone: "9876543210",
    status: "CONFIRMED",
    numberOfParticipants: 1,
    $createdAt: new Date(Date.now() - i * 1000).toISOString(),
  }));

  const tablesDBOverride = {
    async listRows({ queries = [] }) {
      return { rows: paginateArray(regs, queries) };
    },
  };

  // Full retrieval (>500)
  const all = await listAdminWorkshopRegistrations("ws-1", { tablesDBOverride });
  assert.equal(all.total, 550);
  assert.equal(all.registrations.length, 550);
  assert.equal(all.hasMore, false);

  // Cursor page traversal with no duplicates
  const p1 = await listAdminWorkshopRegistrations("ws-1", { limit: 100, tablesDBOverride });
  assert.equal(p1.registrations.length, 100);
  assert.equal(p1.hasMore, true);
  assert.equal(p1.nextCursor, "reg-100");

  const p2 = await listAdminWorkshopRegistrations("ws-1", {
    limit: 100,
    cursor: p1.nextCursor,
    tablesDBOverride,
  });
  assert.equal(p2.registrations.length, 100);
  assert.equal(p2.registrations[0].$id, "reg-101");

  // Invalid cursor -> 400
  await assert.rejects(
    () => listAdminWorkshopRegistrations("ws-1", { cursor: "../bad", tablesDBOverride }),
    (err) => err.statusCode === 400
  );

  // Upstream failure propagation
  await assert.rejects(
    () =>
      listAdminWorkshopRegistrations("ws-1", {
        tablesDBOverride: {
          listRows: async () => {
            throw new Error("Appwrite 503");
          },
        },
      }),
    /Appwrite 503/
  );
});

// ---------------------------------------------------------------------------
// R-08: Instagram & Media Cursor Pagination
// ---------------------------------------------------------------------------

test("listAdminInstagramPosts cursor-paginates beyond 100 records, filters, validates cursor, and propagates failures", async () => {
  const posts = Array.from({ length: 140 }, (_, i) => ({
    $id: `ig-${i + 1}`,
    caption: `Post ${i + 1}`,
    postUrl: `https://instagram.com/p/${i + 1}`,
    contentType: i % 3 === 0 ? "REEL" : "IMAGE",
    published: true,
    displayOrder: i + 1,
  }));

  const tablesDBOverride = {
    async listRows({ queries = [] }) {
      return { rows: paginateArray(posts, queries) };
    },
  };

  const res = await listAdminInstagramPosts({
    contentType: "REEL",
    page: 2,
    limit: 20,
    tablesDBOverride,
  });
  assert.equal(res.summary.totalPosts, 140);
  assert.equal(res.pagination.total, 47);
  assert.equal(res.posts.length, 20);

  await assert.rejects(
    () => listAdminInstagramPosts({ cursor: "../bad", tablesDBOverride }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () =>
      listAdminInstagramPosts({
        tablesDBOverride: {
          listRows: async () => {
            throw new Error("Instagram DB 503");
          },
        },
      }),
    /Instagram DB 503/
  );
});

test("listMediaFiles cursor-paginates beyond 100 files without duplicates, supports category filter, and rejects invalid cursor", async () => {
  const files = Array.from({ length: 125 }, (_, i) => ({
    $id: i % 2 === 0 ? `prd-${i + 1}` : `wrk-${i + 1}`,
    name: `file-${i + 1}.jpg`,
    mimeType: "image/jpeg",
    sizeOriginal: 1024,
    $createdAt: "2026-11-30T00:00:00.000Z",
  }));

  const storageOverride = {
    async listFiles({ queries = [] }) {
      return { files: paginateArray(files, queries) };
    },
  };

  // Traverse all unfiltered pages
  const seen = new Set();
  let cursor = null;
  let pages = 0;
  do {
    const page = await listMediaFiles({ limit: 50, cursor, storageOverride });
    for (const f of page.files) {
      assert.equal(seen.has(f.fileId), false);
      seen.add(f.fileId);
    }
    cursor = page.nextCursor;
    pages++;
  } while (cursor);

  assert.equal(seen.size, 125);
  assert.equal(pages, 3);

  // Category filter across >100 items
  const prdPage = await listMediaFiles({
    category: "product",
    limit: 60,
    storageOverride,
  });
  assert.equal(prdPage.files.length, 60);
  assert.ok(prdPage.files.every((f) => f.category === "product"));
  assert.equal(prdPage.hasMore, true);

  // Empty bucket
  const empty = await listMediaFiles({
    storageOverride: { listFiles: async () => ({ files: [] }) },
  });
  assert.equal(empty.total, 0);
  assert.equal(empty.nextCursor, null);
  assert.equal(empty.hasMore, false);

  // Invalid cursor -> 400
  await assert.rejects(
    () => listMediaFiles({ cursor: "../bad", storageOverride }),
    (err) => err.statusCode === 400
  );

  // Appwrite failure propagation
  await assert.rejects(
    () =>
      listMediaFiles({
        storageOverride: {
          listFiles: async () => {
            throw new Error("Storage 503");
          },
        },
      }),
    /Storage 503/
  );
});

// ---------------------------------------------------------------------------
// Existing Admin API Authorization Preservation
// ---------------------------------------------------------------------------

test("admin workshops, registrations, instagram, and media GET routes enforce requireAdmin and reject unauthenticated requests with 401", async () => {
  const routeFiles = [
    "../src/app/api/admin/workshops/route.js",
    "../src/app/api/admin/workshops/[id]/registrations/route.js",
    "../src/app/api/admin/instagram/route.js",
    "../src/app/api/admin/media/route.js",
  ];

  for (const relPath of routeFiles) {
    const src = fs.readFileSync(new URL(relPath, import.meta.url), "utf8");
    assert.equal(src.includes("requireAdmin(request)"), true, `${relPath} must call requireAdmin`);
  }

  for (const url of [
    "https://motherwood.in/api/admin/workshops",
    "https://motherwood.in/api/admin/workshops/ws-1/registrations",
    "https://motherwood.in/api/admin/instagram",
    "https://motherwood.in/api/admin/media",
  ]) {
    const res = await requireAdmin(new Request(url));
    assert.equal(res.ok, false);
    assert.equal(res.status, 401);
  }
});
