import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getAdminProductById,
  getPublishedProductBySlug,
  getRelatedPublishedProducts,
  listAdminProducts,
  listPublishedProducts,
  mapAppwriteProductToDto,
} from "../src/lib/appwrite/products.js";
import { getPublicMediaUrl } from "../src/lib/appwrite/storage.js";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";
import { filterShowcaseProducts } from "../src/lib/productPresentation.js";

function parseQuery(q) {
  return typeof q === "string" ? JSON.parse(q) : q;
}

const SAMPLE_ROWS = Array.from({ length: 8 }, (_, i) => ({
  $id: `prd-row-${i + 1}`,
  $createdAt: `2026-12-01T00:0${i}:00.000Z`,
  $updatedAt: `2026-12-01T00:0${i}:00.000Z`,
  Name: `Product ${i + 1}`,
  slug: `product-${i + 1}`,
  productcode: `MW-P00${i + 1}`,
  category: i % 2 === 0 ? "Swings & Movement" : "Infant & Sensory",
  price: 500 + i * 100,
  currency: "₹",
  shortDescription: `Short ${i + 1}`,
  description: `Full description ${i + 1}`,
  published: i < 3, // first 3 published, remaining 5 unpublished
  featured: i === 0,
  displayOrder: i + 2,
  ageNote: `Internal age note ${i + 1}`,
  specConflicts: JSON.stringify([`Internal conflict ${i + 1}`]),
}));

const SAMPLE_IMAGES = SAMPLE_ROWS.flatMap((row, i) => [
  {
    $id: `pimg-gal-${i + 1}`,
    productId: row.$id,
    fileId: `prd-gal0000000000000000000${i + 1}`,
    imageType: "gallery",
    altText: `Gallery alt ${i + 1}`,
    displayOrder: 1,
    width: 800,
    height: 1200,
  },
  {
    $id: `pimg-pri-${i + 1}`,
    productId: row.$id,
    fileId: `prd-pri0000000000000000000${i + 1}`,
    imageType: "primary",
    altText: `Primary alt ${i + 1}`,
    displayOrder: 0,
    width: 1000,
    height: 1500,
  },
]);

function makeMockTablesDB(rows = SAMPLE_ROWS, images = SAMPLE_IMAGES) {
  return {
    getRow: async ({ tableId, rowId }) => {
      const src = tableId === "product_images" ? images : rows;
      const found = src.find((r) => r.$id === rowId);
      if (!found) throw Object.assign(new Error("Not found"), { code: 404 });
      return found;
    },
    listRows: async ({ tableId, queries }) => {
      const parsed = (queries || []).map(parseQuery);
      if (tableId === "product_images") {
        const pidEq = parsed.find(
          (q) => q.method === "equal" && q.attribute === "productId"
        );
        const ids = pidEq?.values || [];
        return { rows: images.filter((img) => ids.includes(img.productId)) };
      }

      const pubEq = parsed.find(
        (q) => q.method === "equal" && q.attribute === "published"
      );
      const slugEq = parsed.find(
        (q) => q.method === "equal" && q.attribute === "slug"
      );
      const limitQ = parsed.find((q) => q.method === "limit")?.values?.[0] ?? 100;
      const offsetQ = parsed.find((q) => q.method === "offset")?.values?.[0] ?? 0;

      let filtered = [...rows];
      if (pubEq) {
        filtered = filtered.filter((r) => pubEq.values.includes(r.published));
      }
      if (slugEq) {
        filtered = filtered.filter((r) => slugEq.values.includes(r.slug));
      }
      return {
        total: filtered.length,
        rows: filtered.slice(offsetQ, offsetQ + limitQ),
      };
    },
  };
}

test("1 & 2. Published product filtering excludes unpublished products from public listing", async () => {
  const db = makeMockTablesDB();
  const published = await listPublishedProducts({ tablesDBOverride: db });
  assert.equal(published.length, 3);
  assert.ok(published.every((p) => p.isPublished === true));
  assert.equal(
    published.some((p) => p.code === "MW-P004"),
    false
  );
});

test("3. All 8 admin products (published + unpublished) are retrievable via listAdminProducts and getAdminProductById", async () => {
  const db = makeMockTablesDB();
  const res = await listAdminProducts({ limit: 8, tablesDBOverride: db });
  assert.equal(res.products.length, 8);
  assert.equal(res.pagination.total, 8);
  assert.equal(res.products[3].isPublished, false);
  assert.equal(res.products[3].ageNote, "Internal age note 4");

  const single = await getAdminProductById("prd-row-5", { tablesDBOverride: db });
  assert.equal(single.code, "MW-P005");
  assert.deepEqual(single.specConflicts, ["Internal conflict 5"]);
});

test("4 & 5. Product-to-image relationships sort primary first and preserve dimensions", async () => {
  const db = makeMockTablesDB();
  const published = await listPublishedProducts({ tablesDBOverride: db });
  assert.equal(published[0].images.length, 2);
  // Even though gallery came first in SAMPLE_IMAGES, primary (displayOrder 0) sorts first
  assert.equal(published[0].images[0].isPrimary, true);
  assert.equal(published[0].images[0].displayOrder, 0);
  assert.equal(published[0].images[0].width, 1000);
  assert.equal(published[0].images[0].height, 1500);
  assert.equal(published[0].images[1].imageType, "gallery");
  assert.equal(published[0].images[1].displayOrder, 1);
  assert.equal(published[0].images[1].width, 800);
  assert.equal(published[0].images[1].height, 1200);
});

test("6. Image URL generation uses prd- prefix and rejects private ref- or invalid IDs", () => {
  const prevEndpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
  const prevProject = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  const prevBucket = process.env.APPWRITE_IMAGES_BUCKET_ID;

  const url = getPublicMediaUrl("prd-5826a6402306f4f753018b46");
  assert.ok(url && url.includes("/storage/buckets/"));
  assert.ok(url.includes("prd-5826a6402306f4f753018b46/view"));
  assert.equal(getPublicMediaUrl("ref-b6f3f3313aba508a41fceb03"), null);
  assert.equal(getPublicMediaUrl("6b0f02c400248bf8740e"), null);
  assert.equal(getPublicMediaUrl(""), null);

  assert.equal(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT, prevEndpoint);
  assert.equal(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID, prevProject);
  assert.equal(process.env.APPWRITE_IMAGES_BUCKET_ID, prevBucket);
});

test("7 & 8. Empty catalogue returns [] (never mock products) and missing images degrade safely", async () => {
  const emptyDb = makeMockTablesDB([], []);
  const emptyPublished = await listPublishedProducts({ tablesDBOverride: emptyDb });
  assert.deepEqual(emptyPublished, []);

  const dtoNoImages = mapAppwriteProductToDto(SAMPLE_ROWS[0], []);
  assert.deepEqual(dtoNoImages.images, []);
  assert.equal(dtoNoImages.currency, "₹");

  // Category filter handles empty array safely
  assert.deepEqual(filterShowcaseProducts([], "Swings & Movement"), []);
  assert.deepEqual(
    filterShowcaseProducts(
      [{ code: "MW-NEW", category: "Swings & Movement" }],
      "Swings & Movement"
    ).length,
    1
  );
});

test("9 & 10. Unpublished detail page returns null and public/related DTOs redact internal fields", async () => {
  const db = makeMockTablesDB();
  const unpublished = await getPublishedProductBySlug("product-4", {
    tablesDBOverride: db,
  });
  assert.equal(unpublished, null);

  const published = await getPublishedProductBySlug("product-1", {
    tablesDBOverride: db,
  });
  assert.ok(published);
  assert.equal("ageNote" in published, false);
  assert.equal("specConflicts" in published, false);

  const related = await getRelatedPublishedProducts("prd-row-1", "Swings & Movement", {
    limit: 4,
    tablesDBOverride: db,
  });
  assert.equal(related.length, 2); // only prd-row-2 and prd-row-3 are published
  assert.ok(related.every((r) => r.$id !== "prd-row-1" && r.isPublished));
  // Same category (prd-row-3: Swings & Movement) prioritized before prd-row-2 (Infant & Sensory)
  assert.equal(related[0].$id, "prd-row-3");
  assert.equal("ageNote" in related[0], false);
  assert.equal("specConflicts" in related[0], false);
});

test("11 & 13. Admin product and image routes enforce authentication (401 when unauthenticated)", async () => {
  const unauthMethods = ["GET", "POST", "PATCH", "DELETE"];
  for (const method of unauthMethods) {
    const auth = await requireAdmin(
      new Request("http://127.0.0.1:3000/api/admin/products", { method })
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 401);
  }

  const root = process.cwd();
  for (const rel of [
    "src/app/api/admin/products/route.js",
    "src/app/api/admin/products/[id]/route.js",
    "src/app/api/admin/products/[id]/images/route.js",
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    const handlerCount = (src.match(/export async function (GET|POST|PATCH|DELETE)/g) || []).length;
    const authCount = (src.match(/requireAdmin\(request\)/g) || []).length;
    assert.ok(handlerCount > 0, `${rel} should export handlers`);
    assert.equal(authCount, handlerCount, `${rel} must guard every handler with requireAdmin(request)`);
  }
});

test("14 & 15. Cache invalidation tags, empty-catalogue vs fallback separation, and timeout/error handling", async () => {
  const root = process.cwd();
  const pageSrc = fs.readFileSync(path.join(root, "src/app/(public)/page.js"), "utf8");
  const detailSrc = fs.readFileSync(
    path.join(root, "src/app/(public)/products/[slug]/page.js"),
    "utf8"
  );
  const cachedSrc = fs.readFileSync(
    path.join(root, "src/lib/appwrite/cachedPublic.js"),
    "utf8"
  );
  const productsRouteSrc = fs.readFileSync(
    path.join(root, "src/app/api/admin/products/route.js"),
    "utf8"
  );
  const productIdRouteSrc = fs.readFileSync(
    path.join(root, "src/app/api/admin/products/[id]/route.js"),
    "utf8"
  );
  const productImgRouteSrc = fs.readFileSync(
    path.join(root, "src/app/api/admin/products/[id]/images/route.js"),
    "utf8"
  );
  const showcaseSrc = fs.readFileSync(
    path.join(root, "src/components/CollectionShowcase.js"),
    "utf8"
  );
  const adminSrc = fs.readFileSync(
    path.join(root, "src/components/AdminProductsClient.js"),
    "utf8"
  );

  // Cache tags & invalidation
  assert.match(cachedSrc, /cacheTag\("products"\)/);
  assert.match(productsRouteSrc, /revalidateTag\("products", "max"\)/);
  assert.match(productIdRouteSrc, /revalidateTag\("products", "max"\)/);
  assert.match(productImgRouteSrc, /revalidateTag\("products", "max"\)/);

  // Public pages only fall back in non-production inside resolvePublic* error paths
  assert.match(pageSrc, /public\.products\.read_failed/);
  assert.match(detailSrc, /public\.product_detail\.read_failed/);
  assert.match(detailSrc, /resolvePublicProductDetailState/);
  assert.equal(showcaseSrc.includes("Show All 8 Products"), false);
  assert.equal(showcaseSrc.includes("Eight signature"), false);
  assert.match(showcaseSrc, /empty-catalogue-state/);
  assert.match(adminSrc, /ProductPrimaryThumb/);

  // Timeout/error handling on public DAL
  const failingDb = {
    listRows: async () => {
      throw new Error("ETIMEDOUT");
    },
  };
  await assert.rejects(
    () =>
      getRelatedPublishedProducts("p1", "Swings & Movement", {
        tablesDBOverride: failingDb,
        throwOnError: true,
      }),
    /ETIMEDOUT/
  );
  assert.deepEqual(
    await getRelatedPublishedProducts("p1", "Swings & Movement", {
      tablesDBOverride: failingDb,
    }),
    []
  );
});
