import test from "node:test";
import assert from "node:assert/strict";
import { Query } from "node-appwrite";
import { checkAppwriteHealth, resetHealthCacheForTests } from "../src/lib/appwrite/health.js";
import { listAdminProducts } from "../src/lib/appwrite/products.js";
import { getAppwriteServer } from "../src/lib/appwrite/server.js";

test("checkAppwriteHealth passes Query.limit(1) to minimize returned rows", async () => {
  resetHealthCacheForTests();
  let capturedQueries = null;
  const mockTablesDB = {
    async listRows(params) {
      capturedQueries = params.queries;
      return { rows: [{ $id: "p1" }] };
    },
  };

  const res = await checkAppwriteHealth({ tablesDBOverride: mockTablesDB });
  assert.equal(res.status, 200);
  assert.deepEqual(capturedQueries, [Query.limit(1)]);
  resetHealthCacheForTests();
});

test("listAdminProducts uses server-side offset pagination and supports >100 products", async () => {
  const allRows = Array.from({ length: 120 }, (_, i) => ({
    $id: `prod-${i + 1}`,
    $createdAt: "2026-11-29T00:00:00.000Z",
    $updatedAt: "2026-11-29T00:00:00.000Z",
    Name: `Product ${i + 1}`,
    slug: `product-${i + 1}`,
    productcode: `MW-${i + 1}`,
    category: "Swings & Movement",
    price: 1000 + i,
    shortDescription: "Handcrafted wooden toy",
    description: "Handcrafted wooden toy",
    published: true,
    featured: false,
    displayOrder: i,
  }));

  const mockTablesDB = {
    async listRows({ tableId, queries }) {
      if (tableId === "product_images") {
        return { rows: [] };
      }
      const limitQ = queries.find((q) => String(q).includes("limit"));
      const offsetQ = queries.find((q) => String(q).includes("offset"));
      const limit = limitQ ? JSON.parse(limitQ).values[0] : 8;
      const offset = offsetQ ? JSON.parse(offsetQ).values[0] : 0;
      return {
        rows: allRows.slice(offset, offset + limit),
        total: allRows.length,
      };
    },
  };

  const page15 = await listAdminProducts({
    page: 15,
    limit: 8,
    tablesDBOverride: mockTablesDB,
  });

  assert.equal(page15.pagination.total, 120);
  assert.equal(page15.pagination.totalPages, 15);
  assert.equal(page15.pagination.page, 15);
  assert.equal(page15.products.length, 8);
  assert.equal(page15.products[0].$id, "prod-113");
});

test("getAppwriteServer reuses module-level client bundle when config is unchanged", () => {
  const first = getAppwriteServer();
  const second = getAppwriteServer();
  assert.equal(first, second);
  assert.equal(first.tablesDB, second.tablesDB);
});

