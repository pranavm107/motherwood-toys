import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { adminFetchJson } from "../src/lib/adminFetch.js";
import { getDashboardOverview, listImagesForProducts } from "../src/lib/appwrite/products.js";
import { listAdminWorkshops, getWorkshopSeatStats } from "../src/lib/appwrite/workshops.js";

test("1. adminFetchJson handles successful API responses", async () => {
  const res = await adminFetchJson("/api/admin/overview", {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, stats: { totalProducts: 8 } }),
    }),
  });
  assert.equal(res.ok, true);
  assert.equal(res.status, 200);
  assert.equal(res.data.stats.totalProducts, 8);
});

test("2. adminFetchJson aborts slow requests after timeoutMs with clear retryable error", async () => {
  const res = await adminFetchJson("/api/admin/overview", {
    timeoutMs: 30,
    fetchImpl: (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.timedOut, true);
  assert.equal(res.status, 504);
  assert.match(res.error, /timed out/i);
});

test("3. adminFetchJson handles navigation-away AbortController cancellation cleanly", async () => {
  const external = new AbortController();
  const promise = adminFetchJson("/api/admin/products", {
    signal: external.signal,
    timeoutMs: 5000,
    fetchImpl: (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      }),
  });
  external.abort();
  const res = await promise;
  assert.equal(res.ok, false);
  assert.equal(res.aborted, true);
});

test("4. adminFetchJson detects 401/403 session expiration and network errors", async () => {
  const unauth = await adminFetchJson("/api/admin/workshops", {
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ ok: false, error: "Session expired" }),
    }),
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.unauthorized, true);
  assert.equal(unauth.status, 401);

  const netErr = await adminFetchJson("/api/admin/workshops", {
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch");
    },
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.networkError, true);
});

test("5. listImagesForProducts degrades gracefully when image query fails or stalls", async () => {
  const mockTablesDB = {
    listRows: async () => {
      throw new Error("Simulated product_images outage");
    },
  };
  const map = await listImagesForProducts(mockTablesDB, ["p1", "p2"]);
  assert.ok(map instanceof Map);
  assert.equal(map.size, 0);
});

test("6. getWorkshopSeatStats degrades gracefully when registrations query fails", async () => {
  const mockTablesDB = {
    listRows: async () => {
      throw new Error("Simulated registrations outage");
    },
  };
  const map = await getWorkshopSeatStats(mockTablesDB, ["w1"]);
  assert.ok(map instanceof Map);
  assert.equal(map.size, 0);
});

test("7. listAdminWorkshops preserves workshops when secondary registration count fails", async () => {
  const mockTablesDB = {
    listRows: async ({ tableId }) => {
      if (tableId === "workshop_registrations") {
        throw new Error("Simulated registration count failure");
      }
      if (tableId === "workshop_batches") {
        return { rows: [] };
      }
      return {
        rows: [
          {
            $id: "w1",
            title: "Test Workshop",
            slug: "test-workshop",
            published: true,
            status: "upcoming",
            eventDate: "2099-01-01T00:00:00.000Z",
            capacity: 10,
          },
        ],
      };
    },
  };
  const result = await listAdminWorkshops({ tablesDBOverride: mockTablesDB });
  assert.equal(result.workshops.length, 1);
  assert.equal(result.summary.totalWorkshops, 1);
  assert.equal(result.summary.totalRegistrations, null);
});

test("9. getDashboardOverview isolates single-section failures and returns partial data", async () => {
  const mockTablesDB = {
    listRows: async ({ tableId }) => {
      if (tableId === "enquiries") {
        throw new Error("Enquiries table unavailable");
      }
      if (tableId === "products") {
        return {
          total: 8,
          rows: [
            {
              $id: "p1",
              Name: "Koala Swing",
              productcode: "MW-01",
              category: "Swings & Movement",
              price: 4999,
              published: true,
            },
          ],
        };
      }
      return { total: 3, rows: [] };
    },
  };
  const mockStorage = {
    listFiles: async () => {
      throw new Error("Storage service slow");
    },
  };

  const overview = await getDashboardOverview({
    tablesDBOverride: mockTablesDB,
    storageOverride: mockStorage,
  });

  assert.equal(overview.degraded, true);
  assert.ok(overview.failedSections.includes("enquiries"));
  assert.ok(overview.failedSections.includes("mediaFiles"));
  assert.equal(overview.stats.totalProducts, 8);
  assert.equal(overview.stats.enquiries, null);
  assert.equal(overview.stats.mediaFiles, null);
  assert.equal(overview.recentProducts.length, 1);
});

test("10. Admin client components enforce AbortController, timeout, Retry, and no misleading zeros", () => {
  const root = process.cwd();
  const overview = fs.readFileSync(
    path.join(root, "src/components/AdminOverviewClient.js"),
    "utf8"
  );
  const products = fs.readFileSync(
    path.join(root, "src/components/AdminProductsClient.js"),
    "utf8"
  );
  const workshops = fs.readFileSync(
    path.join(root, "src/components/AdminWorkshopsClient.js"),
    "utf8"
  );
  const shell = fs.readFileSync(
    path.join(root, "src/components/AdminShell.js"),
    "utf8"
  );

  for (const [name, src] of [
    ["AdminOverviewClient", overview],
    ["AdminProductsClient", products],
    ["AdminWorkshopsClient", workshops],
    ["AdminShell", shell],
  ]) {
    assert.match(src, /AbortController/, `${name} must use AbortController`);
    assert.match(src, /adminFetchJson|adminApiRequest/, `${name} must use shared bounded fetch`);
  }

  assert.match(overview, /Retry/, "AdminOverviewClient must have Retry button");
  assert.match(products, /Retry/, "AdminProductsClient must have Retry button");
  assert.match(workshops, /Retry/, "AdminWorkshopsClient must have Retry button");
  assert.match(workshops, /useState\(null\)/, "AdminWorkshopsClient summary must initialize to null");
});

test("11. Overview, Products, and Workshops APIs recover cleanly after failure on retry", async () => {
  for (const [endpoint, payload] of [
    ["/api/admin/overview", { ok: true, stats: { totalProducts: 8 }, recentProducts: [] }],
    ["/api/admin/products?page=1&limit=8", { ok: true, products: [{ $id: "p1" }], pagination: { page: 1, total: 1 } }],
    ["/api/admin/workshops?page=1&limit=10", { ok: true, workshops: [{ $id: "w1" }], summary: { totalWorkshops: 1 } }],
  ]) {
    let attempt = 0;
    const fetchImpl = async () => {
      attempt += 1;
      if (attempt === 1) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ ok: false, error: "Temporary Appwrite failure" }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => payload,
      };
    };

    const first = await adminFetchJson(endpoint, { fetchImpl });
    assert.equal(first.ok, false);
    assert.equal(first.status, 500);
    assert.match(first.error, /Temporary Appwrite failure/);

    const retry = await adminFetchJson(endpoint, { fetchImpl });
    assert.equal(retry.ok, true);
    assert.equal(retry.status, 200);
    assert.deepEqual(retry.data, payload);
  }
});

test("12. adminFetchJson detects HTTP 403 forbidden and protects against stale responses", async () => {
  const forbidden = await adminFetchJson("/api/admin/products", {
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({ ok: false, error: "Forbidden" }),
    }),
  });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.unauthorized, true);
  assert.equal(forbidden.status, 403);

  // Stale-response protection: cancelling an older request when a newer one starts
  const controller1 = new AbortController();
  const controller2 = new AbortController();
  const slowFetch = (_url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        const err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
      });
      setTimeout(() => {
        resolve({
          ok: true,
          status: 200,
          json: async () => ({ ok: true, marker: "stale" }),
        });
      }, 40);
    });

  const p1 = adminFetchJson("/api/admin/products?search=old", {
    signal: controller1.signal,
    fetchImpl: slowFetch,
  });
  controller1.abort();
  const p2 = adminFetchJson("/api/admin/products?search=new", {
    signal: controller2.signal,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, marker: "fresh" }),
    }),
  });

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.ok, false);
  assert.equal(r1.aborted, true);
  assert.equal(r2.ok, true);
  assert.equal(r2.data.marker, "fresh");
});
