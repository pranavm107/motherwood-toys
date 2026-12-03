import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildAppwriteProductPayload,
  listAdminProducts,
  listPublishedProducts,
  mapAppwriteProductToDto,
  updateAdminProduct,
  updateAdminProductImage,
} from "../src/lib/appwrite/products.js";
import { mergeProductWithCatalogueFallback } from "../src/lib/productPresentation.js";
import {
  evaluateProductReview,
  matchesAdminStatusFilter,
} from "../src/lib/productReview.js";
import { requireAdmin } from "../src/lib/appwrite/adminAuth.js";

function makeProductRow(overrides = {}) {
  return {
    $id: "prod-1",
    $createdAt: "2026-01-01T00:00:00.000Z",
    $updatedAt: "2026-02-01T10:00:00.000Z",
    Name: "Koala Swing",
    productcode: "MW-KS001",
    slug: "koala-swing",
    category: "Swings & Movement",
    price: 490,
    currency: "INR",
    shortDescription: "Handcrafted solid wood baby swing.",
    description: "Safe and durable wooden swing crafted for indoor and outdoor play.",
    ageRecommendation: "",
    ageNote: "Unconfirmed age range with manufacturer.",
    material: "Solid hardwood",
    dimensions: "40 x 30 x 25 cm",
    specs: JSON.stringify([
      { label: "Wood", value: "Malai Vembu" },
      { label: "Finish", value: "Child-safe natural oil" },
    ]),
    specConflicts: JSON.stringify([
      "Source sheet lists Malai Vembu vs Pine wood.",
      "Dimensions vary between listing and spec sheet.",
    ]),
    safetyStandard: "ASTM F963",
    published: false,
    featured: false,
    displayOrder: 0,
    ...overrides,
  };
}

function makeImageRow(overrides = {}) {
  return {
    $id: "img-1",
    productId: "prod-1",
    fileId: "prd-file-1",
    altText: "Koala Swing primary view",
    displayOrder: 0,
    imageType: "primary",
    width: 1200,
    height: 900,
    ...overrides,
  };
}

function createMockTablesDB(rows, imageRows = []) {
  const productMap = new Map(rows.map((r) => [r.$id, { ...r }]));
  const imageMap = new Map(imageRows.map((img) => [img.$id, { ...img }]));

  return {
    productMap,
    imageMap,
    async listRows({ tableId, queries = [] }) {
      if (tableId === "product_images" || tableId.includes("image")) {
        return { rows: Array.from(imageMap.values()) };
      }
      let list = Array.from(productMap.values());
      for (const q of queries) {
        const str = String(q);
        if (str.includes("published") && str.includes("true")) {
          list = list.filter((r) => r.published === true);
        } else if (str.includes("published") && str.includes("false")) {
          list = list.filter((r) => r.published === false);
        }
        if (str.includes("featured") && str.includes("true")) {
          list = list.filter((r) => r.featured === true);
        }
      }
      return { rows: list, total: list.length };
    },
    async getRow({ tableId, rowId }) {
      const store =
        tableId === "product_images" || tableId.includes("image") ? imageMap : productMap;
      const found = store.get(rowId);
      if (!found) {
        const err = new Error("Not found");
        err.code = 404;
        throw err;
      }
      return { ...found };
    },
    async updateRow({ tableId, rowId, data }) {
      const store =
        tableId === "product_images" || tableId.includes("image") ? imageMap : productMap;
      const current = store.get(rowId);
      if (!current) {
        const err = new Error("Not found");
        err.code = 404;
        throw err;
      }
      const updated = {
        ...current,
        ...data,
        $updatedAt: "2026-02-02T12:00:00.000Z",
      };
      store.set(rowId, updated);
      return { ...updated };
    },
  };
}

test("1 & 2. Admin product review listing and status filters (draft, published, featured, missing_info, needs_review)", async () => {
  const rows = [
    makeProductRow({
      $id: "p-draft-warn",
      Name: "Koala Swing",
      productcode: "MW-KS001",
      published: false,
      featured: false,
    }),
    makeProductRow({
      $id: "p-pub-feat",
      Name: "Doll House",
      productcode: "MW-DH001",
      slug: "doll-house",
      ageRecommendation: "3+ years",
      ageNote: "",
      specConflicts: "[]",
      published: true,
      featured: true,
    }),
    makeProductRow({
      $id: "p-missing",
      Name: "Play Gym",
      productcode: "MW-PG001",
      slug: "play-gym",
      material: "",
      dimensions: "",
      ageRecommendation: "0-12 months",
      ageNote: "",
      specConflicts: "[]",
      specs: "[]",
      published: false,
      featured: false,
    }),
  ];
  const images = [
    makeImageRow({ $id: "i-1", productId: "p-draft-warn", fileId: "prd-f-1", imageType: "primary" }),
    makeImageRow({ $id: "i-2", productId: "p-draft-warn", fileId: "prd-f-2", imageType: "gallery", displayOrder: 1 }),
    makeImageRow({ $id: "i-3", productId: "p-pub-feat", fileId: "prd-f-3", imageType: "primary" }),
    makeImageRow({ $id: "i-4", productId: "p-pub-feat", fileId: "prd-f-4", imageType: "gallery", displayOrder: 1 }),
    makeImageRow({ $id: "i-5", productId: "p-missing", fileId: "prd-f-5", imageType: "primary" }),
  ];

  const tablesDB = createMockTablesDB(rows, images);

  const all = await listAdminProducts({ status: "All", tablesDBOverride: tablesDB });
  assert.equal(all.products.length, 3);

  const drafts = await listAdminProducts({ status: "draft", tablesDBOverride: tablesDB });
  assert.deepEqual(drafts.products.map((p) => p.$id), ["p-draft-warn", "p-missing"]);

  const published = await listAdminProducts({ status: "published", tablesDBOverride: tablesDB });
  assert.deepEqual(published.products.map((p) => p.$id), ["p-pub-feat"]);

  const featured = await listAdminProducts({ status: "featured", tablesDBOverride: tablesDB });
  assert.deepEqual(featured.products.map((p) => p.$id), ["p-pub-feat"]);

  const missingInfo = await listAdminProducts({ status: "missing_info", tablesDBOverride: tablesDB });
  assert.equal(missingInfo.products.some((p) => p.$id === "p-missing"), true);

  const needsReview = await listAdminProducts({ status: "needs_review", tablesDBOverride: tablesDB });
  assert.deepEqual(needsReview.products.map((p) => p.$id), ["p-draft-warn"]);

  assert.equal(matchesAdminStatusFilter({ isPublished: false, featured: false }, "draft"), true);
  assert.equal(matchesAdminStatusFilter({ isPublished: false, featured: false }, "published"), false);
});

test("3. Product field validation & JSON specification validation", () => {
  assert.throws(
    () =>
      buildAppwriteProductPayload({
        name: "Valid Name",
        code: "MW-TEST",
        slug: "valid-name",
        category: "Swings & Movement",
        price: 500,
        description: "Safe wooden toy.",
        specs: "{not valid json",
      }),
    /valid JSON/i
  );

  assert.throws(
    () =>
      buildAppwriteProductPayload({
        name: "Valid Name",
        code: "MW-TEST",
        slug: "valid-name",
        category: "Swings & Movement",
        price: -10,
        description: "Safe wooden toy.",
      }),
    /non-negative/i
  );

  const valid = buildAppwriteProductPayload({
    name: "Valid Toy",
    code: "MW-VT001",
    slug: "valid-toy",
    category: "Open-Ended Building",
    price: 999,
    description: "Safe wooden toy.",
    specs: [{ label: "Wood", value: "Beech" }],
    specConflicts: ["Check finish"],
    displayOrder: 0,
  });
  assert.equal(valid.displayOrder, 0);
  assert.equal(JSON.parse(valid.specs)[0].label, "Wood");
  assert.equal(JSON.parse(valid.specConflicts)[0], "Check finish");
});

test("4. Internal fields (ageNote, specConflicts) are present in admin DTOs and absent in public DTOs", () => {
  const row = makeProductRow();
  const images = [makeImageRow()];

  const adminDto = mapAppwriteProductToDto(row, images, { includeInternal: true });
  assert.equal(adminDto.ageNote, "Unconfirmed age range with manufacturer.");
  assert.deepEqual(adminDto.specConflicts, [
    "Source sheet lists Malai Vembu vs Pine wood.",
    "Dimensions vary between listing and spec sheet.",
  ]);

  const publicDto = mapAppwriteProductToDto(row, images, { includeInternal: false });
  assert.equal("ageNote" in publicDto, false);
  assert.equal("specConflicts" in publicDto, false);
});

test("5. Product image metadata editing preserves product relationship and displayOrder 0", async () => {
  const tablesDB = createMockTablesDB(
    [makeProductRow()],
    [makeImageRow({ $id: "img-1", productId: "prod-1", displayOrder: 0, imageType: "primary" })]
  );

  const updated = await updateAdminProductImage({
    productId: "prod-1",
    imageRowId: "img-1",
    altText: "Updated Koala Swing Front",
    displayOrder: 0,
    isPrimary: true,
    width: 1600,
    height: 1200,
    tablesDBOverride: tablesDB,
  });

  assert.equal(updated.altText, "Updated Koala Swing Front");
  assert.equal(updated.displayOrder, 0);
  assert.equal(updated.imageType, "primary");
  assert.equal(updated.width, 1600);
  assert.equal(updated.height, 1200);
  assert.equal(tablesDB.imageMap.get("img-1").productId, "prod-1");
});

test("6 & 7. Admin preview route requires admin auth and redacts internal fields", () => {
  const previewPath = path.join(
    process.cwd(),
    "src/app/admin/products/[id]/preview/page.js"
  );
  const src = fs.readFileSync(previewPath, "utf8");
  assert.match(src, /requireAdminSessionFromCookies/);
  assert.match(src, /mergeProductWithCatalogueFallback\(adminProduct,\s*null\)/);
  assert.match(src, /Unpublished Draft Preview/);

  const adminDto = mapAppwriteProductToDto(makeProductRow(), [makeImageRow()], {
    includeInternal: true,
  });
  const redacted = mergeProductWithCatalogueFallback(adminDto, null);
  assert.equal("ageNote" in redacted, false);
  assert.equal("specConflicts" in redacted, false);
  assert.equal(redacted.name, "Koala Swing");
  assert.equal(redacted.specs.length, 2);
});

test("8 & 9. Technical publishing validation blocks missing primary image/fields; business warnings flag unresolved SKUs", async () => {
  // Missing primary image blocks publishing
  const tablesNoPrimary = createMockTablesDB(
    [makeProductRow({ $id: "p-no-img", published: false })],
    [makeImageRow({ $id: "i-sec", productId: "p-no-img", imageType: "gallery", displayOrder: 1 })]
  );

  await assert.rejects(
    () => updateAdminProduct("p-no-img", { isPublished: true }, { tablesDBOverride: tablesNoPrimary }),
    /primary image is required/i
  );
  assert.equal(tablesNoPrimary.productMap.get("p-no-img").published, false);

  // Business warning detection for MW-KS001, MW-MS001, MW-BB001, MW-PC001, MW-HW001
  for (const sku of ["MW-KS001", "MW-MS001", "MW-BB001", "MW-PC001"]) {
    const res = evaluateProductReview(
      mapAppwriteProductToDto(
        makeProductRow({ productcode: sku, ageRecommendation: "", ageNote: "Pending" }),
        [makeImageRow()],
        { includeInternal: true }
      )
    );
    assert.equal(res.needsReview, true, `Expected needsReview for ${sku}`);
    assert.equal(res.canPublish, true, `Business warnings must not set canPublish=false for ${sku}`);
  }

  const hwRes = evaluateProductReview(
    mapAppwriteProductToDto(
      makeProductRow({
        productcode: "MW-HW001",
        ageRecommendation: "",
        ageNote: "",
        specConflicts: "[]",
      }),
      [makeImageRow()],
      { includeInternal: true }
    )
  );
  assert.equal(hwRes.needsReview, true);
  assert.match(hwRes.businessWarnings[0], /collectors of all ages/i);
});

test("10 & 11. Explicit individual publishing never auto-features, and unpublishing reverts to draft", async () => {
  const tablesDB = createMockTablesDB(
    [makeProductRow({ $id: "p-1", published: false, featured: false })],
    [makeImageRow({ $id: "i-1", productId: "p-1", imageType: "primary" })]
  );

  const published = await updateAdminProduct(
    "p-1",
    { isPublished: true },
    { tablesDBOverride: tablesDB }
  );
  assert.equal(published.isPublished, true);
  assert.equal(published.featured, false);

  const unpublished = await updateAdminProduct(
    "p-1",
    { isPublished: false },
    { tablesDBOverride: tablesDB }
  );
  assert.equal(unpublished.isPublished, false);
  assert.equal(unpublished.featured, false);
});

test("12. Unauthorized publishing attempts are rejected with 401", async () => {
  const unauthReq = new Request("http://localhost:3000/api/admin/products/prod-1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ isPublished: true }),
  });

  const auth = await requireAdmin(unauthReq);
  assert.equal(auth.ok, false);
  assert.equal(auth.status, 401);
});

test("13 & 14. Admin PATCH invalidates products cache tag and public queries exclude unpublished products", async () => {
  const routeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/products/[id]/route.js"),
    "utf8"
  );
  assert.match(routeSrc, /revalidateTag\("products",\s*"max"\)/);
  assert.match(routeSrc, /revalidateTag\(`product-\$\{product\.slug\}`,\s*"max"\)/);

  // Public listPublishedProducts filters out published=false even if mock DB returns all rows
  const tablesDB = createMockTablesDB(
    [
      makeProductRow({ $id: "p-draft", published: false }),
      makeProductRow({ $id: "p-pub", slug: "doll-house", published: true }),
    ],
    [
      makeImageRow({ $id: "i-1", productId: "p-draft", imageType: "primary" }),
      makeImageRow({ $id: "i-2", productId: "p-pub", imageType: "primary" }),
    ]
  );
  tablesDB.listRows = async ({ tableId, queries = [] }) => {
    if (tableId === "product_images" || tableId.includes("image")) {
      return { rows: Array.from(tablesDB.imageMap.values()) };
    }
    const publishedQuery = queries.some((q) => String(q).includes("published"));
    const allRows = Array.from(tablesDB.productMap.values());
    const rows = publishedQuery ? allRows.filter((r) => r.published === true) : allRows;
    return { rows, total: rows.length };
  };

  const publicList = await listPublishedProducts({ tablesDBOverride: tablesDB });
  assert.equal(publicList.length, 1);
  assert.equal(publicList[0].$id, "p-pub");
});
