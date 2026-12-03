import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  classifyProductReadError,
  resolvePublicCatalogueState,
  resolvePublicProductDetailState,
  shouldAllowMockProductFallback,
} from "../src/lib/productPresentation.js";
import {
  addAdminProductImage,
  buildAppwriteProductPayload,
  listAdminProducts,
  listPublishedProducts,
  mapAppwriteProductToDto,
  updateAdminProductImage,
} from "../src/lib/appwrite/products.js";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";
import { PRODUCTS } from "../src/data/products.js";

test("1 & 3. Production Appwrite connectivity/timeout/data failures never display local mock products, and empty catalogue is distinct", async () => {
  const prodEnv = { NODE_ENV: "production" };
  assert.equal(shouldAllowMockProductFallback(prodEnv), false);

  // Empty 0-published response -> status: "empty", products: [], isFallback: false
  const emptyState = await resolvePublicCatalogueState({
    fetchProducts: async () => [],
    fallbackProducts: PRODUCTS,
    env: prodEnv,
  });
  assert.equal(emptyState.status, "empty");
  assert.deepEqual(emptyState.products, []);
  assert.equal(emptyState.isFallback, false);

  // Timeout -> status: "timeout", products: [], isFallback: false
  let loggedKind = null;
  const timeoutState = await resolvePublicCatalogueState({
    fetchProducts: async () => {
      throw Object.assign(new Error("Appwrite read timed out after 3000ms"), {
        code: "APPWRITE_READ_TIMEOUT",
      });
    },
    fallbackProducts: PRODUCTS,
    env: prodEnv,
    onError: (_err, kind) => {
      loggedKind = kind;
    },
  });
  assert.equal(loggedKind, "timeout");
  assert.equal(timeoutState.status, "timeout");
  assert.deepEqual(timeoutState.products, []);
  assert.equal(timeoutState.isFallback, false);

  // Connectivity failure -> status: "connectivity_error", products: [], isFallback: false
  const connState = await resolvePublicCatalogueState({
    fetchProducts: async () => {
      throw Object.assign(new Error("Service Unavailable"), { code: 503 });
    },
    fallbackProducts: PRODUCTS,
    env: prodEnv,
  });
  assert.equal(connState.status, "connectivity_error");
  assert.deepEqual(connState.products, []);
  assert.equal(connState.isFallback, false);

  // Unexpected non-array data error -> status: "data_error", products: [], isFallback: false
  const dataState = await resolvePublicCatalogueState({
    fetchProducts: async () => ({ invalid: true }),
    fallbackProducts: PRODUCTS,
    env: prodEnv,
  });
  assert.equal(dataState.status, "data_error");
  assert.deepEqual(dataState.products, []);
  assert.equal(dataState.isFallback, false);

  // Detail page in production on error -> status: "connectivity_error", product: null, isFallback: false
  const detailErr = await resolvePublicProductDetailState({
    slug: "koala-swing",
    fetchBySlug: async () => {
      throw Object.assign(new Error("connect ECONNREFUSED"), {
        code: "ECONNREFUSED",
      });
    },
    fallbackBySlug: (s) => PRODUCTS.find((p) => p.slug === s) || null,
    env: prodEnv,
  });
  assert.equal(detailErr.status, "connectivity_error");
  assert.equal(detailErr.product, null);
  assert.equal(detailErr.isFallback, false);

  // Detail page when unpublished (fetchBySlug returns null) -> status: "not_found" even in development
  const unpublishedDev = await resolvePublicProductDetailState({
    slug: "koala-swing",
    fetchBySlug: async () => null,
    fallbackBySlug: (s) => PRODUCTS.find((p) => p.slug === s) || null,
    env: { NODE_ENV: "development" },
  });
  assert.equal(unpublishedDev.status, "not_found");
  assert.equal(unpublishedDev.product, null);
  assert.equal(unpublishedDev.isFallback, false);
});

test("2. Development fallback behaves as intended only on errors when NODE_ENV !== production", async () => {
  const devEnv = { NODE_ENV: "development" };
  assert.equal(shouldAllowMockProductFallback(devEnv), true);

  const devFallback = await resolvePublicCatalogueState({
    fetchProducts: async () => {
      throw new TypeError("fetch failed");
    },
    fallbackProducts: PRODUCTS,
    env: devEnv,
  });
  assert.equal(devFallback.status, "connectivity_error");
  assert.equal(devFallback.products.length, 8);
  assert.equal(devFallback.isFallback, true);

  const detailFallback = await resolvePublicProductDetailState({
    slug: "koala-swing",
    fetchBySlug: async () => {
      throw Object.assign(new Error("timed out"), { code: "APPWRITE_READ_TIMEOUT" });
    },
    fallbackBySlug: (s) => PRODUCTS.find((p) => p.slug === s) || null,
    env: devEnv,
  });
  assert.equal(detailFallback.status, "timeout");
  assert.equal(detailFallback.product?.code, "MW-KS001");
  assert.equal(detailFallback.isFallback, true);
  assert.equal(classifyProductReadError(new Error("weird mapping crash")), "data_error");
});

test("4, 5 & 6. Unpublished products excluded publicly, internal fields redacted, admin retrieves all 8 drafts", async () => {
  const draftRows = Array.from({ length: 8 }, (_, i) => ({
    $id: `prd-${i + 1}`,
    Name: `Draft ${i + 1}`,
    slug: `draft-${i + 1}`,
    productcode: `MW-D0${i + 1}`,
    category: "Swings & Movement",
    price: 500 + i,
    published: false,
    featured: false,
    displayOrder: i + 2,
    ageNote: `Secret note ${i + 1}`,
    specConflicts: JSON.stringify([`Conflict ${i + 1}`]),
  }));

  const db = {
    listRows: async ({ tableId, queries }) => {
      if (tableId === "product_images") return { rows: [] };
      const parsed = queries.map((q) => (typeof q === "string" ? JSON.parse(q) : q));
      const pub = parsed.find((q) => q.method === "equal" && q.attribute === "published");
      const rows = pub ? draftRows.filter((r) => pub.values.includes(r.published)) : draftRows;
      return { total: rows.length, rows };
    },
  };

  assert.deepEqual(await listPublishedProducts({ tablesDBOverride: db }), []);

  const admin = await listAdminProducts({ limit: 8, tablesDBOverride: db });
  assert.equal(admin.products.length, 8);
  assert.ok(admin.products.every((p) => p.isPublished === false && p.ageNote.startsWith("Secret note")));

  const pubDto = mapAppwriteProductToDto(draftRows[0], [], { includeInternal: false });
  assert.equal("ageNote" in pubDto, false);
  assert.equal("specConflicts" in pubDto, false);

  // Partial update preserves omitted fields
  const partialPayload = buildAppwriteProductPayload({ price: 999 }, { partial: true });
  assert.deepEqual(partialPayload, { price: 999 });
});

test("7 & 8. Image ordering preserves displayOrder 0/1 and metadata updates preserve untouched fields", async () => {
  const rows = new Map();
  let seq = 0;
  const db = {
    getRow: async ({ tableId, rowId }) => {
      if (tableId !== "product_images") return { $id: rowId, Name: "Koala", slug: "koala" };
      const r = rows.get(rowId);
      if (!r) throw Object.assign(new Error("Not found"), { code: 404 });
      return r;
    },
    listRows: async () => ({ rows: Array.from(rows.values()) }),
    createRow: async ({ data }) => {
      const id = `pimg-${++seq}`;
      const r = { $id: id, ...data };
      rows.set(id, r);
      return r;
    },
    updateRow: async ({ rowId, data }) => {
      const next = { ...rows.get(rowId), ...data };
      rows.set(rowId, next);
      return next;
    },
  };

  const pri = await addAdminProductImage({
    productId: "prd-1",
    file: { name: "1.jpg" },
    isPrimary: true,
    altText: "Primary alt",
    displayOrder: 0,
    width: 1079,
    height: 1618,
    tablesDBOverride: db,
    uploadMediaFileOverride: async () => ({ fileId: "prd-111" }),
  });
  const gal = await addAdminProductImage({
    productId: "prd-1",
    file: { name: "2.jpg" },
    isPrimary: false,
    altText: "Gallery alt",
    displayOrder: 1,
    width: 813,
    height: 1219,
    tablesDBOverride: db,
    uploadMediaFileOverride: async () => ({ fileId: "prd-222" }),
  });

  assert.equal(pri.displayOrder, 0);
  assert.equal(gal.displayOrder, 1);

  // Updating only altText preserves displayOrder, width, height, and imageType
  const updated = await updateAdminProductImage({
    productId: "prd-1",
    imageRowId: gal.$id,
    altText: "Updated gallery alt",
    tablesDBOverride: db,
  });
  assert.equal(updated.altText, "Updated gallery alt");
  assert.equal(updated.displayOrder, 1);
  assert.equal(updated.width, 813);
  assert.equal(updated.height, 1219);
  assert.equal(updated.imageType, "gallery");
});

test("9 & 10. Unauthorized admin image-management requests rejected and cache invalidation present", async () => {
  const auth = await requireAdmin(
    new Request("http://127.0.0.1:3000/api/admin/products/prd-1/images", {
      method: "PATCH",
    })
  );
  assert.equal(auth.ok, false);
  assert.equal(auth.status, 401);

  const root = process.cwd();
  const imgRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/products/[id]/images/route.js"),
    "utf8"
  );
  assert.equal((imgRoute.match(/revalidateTag\("products", "max"\)/g) || []).length, 3);
  assert.match(
    fs.readFileSync(path.join(root, "src/components/CollectionShowcase.js"), "utf8"),
    /unavailable-catalogue-state/
  );
});

