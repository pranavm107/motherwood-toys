import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  addAdminProductImage,
  buildAppwriteProductPayload,
  createAdminProduct,
  getAdminProduct,
  getPublishedProductBySlug,
  listPublishedProducts,
  mapAppwriteProductToDto,
  normalizeProductSpecsInput,
  normalizeSpecConflictsInput,
  updateAdminProduct,
  updateAdminProductImage,
} from "../src/lib/appwrite/products.js";
import {
  buildScalarSpecs,
  filterShowcaseProducts,
  mergeProductWithCatalogueFallback,
} from "../src/lib/productPresentation.js";
import { PRODUCTS } from "../src/data/products.js";

function parseQuery(q) {
  return typeof q === "string" ? JSON.parse(q) : q;
}

function makeBaseProductInput(overrides = {}) {
  return {
    name: "Koala Swing",
    code: "mw-ks001",
    slug: "koala-swing",
    category: "Swings & Movement",
    price: 490,
    description: PRODUCTS[0].description, // 481 chars
    ...overrides,
  };
}

test("1. Description boundaries: accepts 481 and 600 chars, rejects 601 chars, enforces shortDescription <= 300", () => {
  const koalaPayload = buildAppwriteProductPayload(makeBaseProductInput());
  assert.equal(koalaPayload.description.length, 481);
  assert.ok(koalaPayload.shortDescription.length <= 300);
  assert.equal(koalaPayload.published, false);
  assert.equal(koalaPayload.featured, false);

  const exact600 = "a".repeat(600);
  const exactPayload = buildAppwriteProductPayload(
    makeBaseProductInput({ description: exact600, shortDescription: "Short summary" })
  );
  assert.equal(exactPayload.description.length, 600);

  const over600 = "a".repeat(601);
  assert.throws(
    () =>
      buildAppwriteProductPayload(
        makeBaseProductInput({ description: over600, shortDescription: "Short" })
      ),
    /600 characters or fewer/
  );

  assert.throws(
    () =>
      buildAppwriteProductPayload(
        makeBaseProductInput({ shortDescription: "b".repeat(301) })
      ),
    /300 characters or fewer/
  );
});

test("2. Product creation and retrieval round-trip all extended fields and specs", async () => {
  const store = new Map();
  const mockTablesDB = {
    createRow: async ({ rowId, data }) => {
      const id = rowId === "unique()" ? "prd-test-1" : rowId;
      const row = {
        $id: id,
        $createdAt: "2026-12-01T00:00:00.000Z",
        $updatedAt: "2026-12-01T00:00:00.000Z",
        ...data,
      };
      store.set(id, row);
      return row;
    },
    getRow: async ({ rowId }) => {
      const row = store.get(rowId);
      if (!row) throw Object.assign(new Error("Not found"), { code: 404 });
      return row;
    },
    updateRow: async ({ rowId, data }) => {
      const prev = store.get(rowId);
      const next = { ...prev, ...data, $updatedAt: "2026-12-01T01:00:00.000Z" };
      store.set(rowId, next);
      return next;
    },
    listRows: async () => ({ rows: [] }),
  };

  const created = await createAdminProduct(
    makeBaseProductInput({
      currency: "₹",
      material: "Solid Malai Vembu Wood",
      dimensions: "45 × 30 × 2.5 cm",
      ageRecommendation: "18+",
      weightCapacity: "Up to 20 kg",
      includes: "Premium ceiling hook & strong cotton rope",
      finish: "Child-safe, non-toxic natural finish",
      suitableFor: "Indoor & Outdoor Use",
      ageNote: "Catalogue badge states '18+'",
      specs: PRODUCTS[0].specs,
      specConflicts: PRODUCTS[0].specConflicts,
      displayOrder: 2,
    }),
    { tablesDBOverride: mockTablesDB }
  );

  assert.equal(created.isPublished, false);
  assert.equal(created.featured, false);
  assert.equal(created.weightCapacity, "Up to 20 kg");
  assert.equal(created.specs.length, PRODUCTS[0].specs.length);
  assert.deepEqual(created.specConflicts, PRODUCTS[0].specConflicts);

  const fetched = await getAdminProduct(created.$id, {
    tablesDBOverride: mockTablesDB,
  });
  assert.equal(fetched.description, PRODUCTS[0].description);
  assert.equal(fetched.includes, "Premium ceiling hook & strong cotton rope");
  assert.equal(fetched.finish, "Child-safe, non-toxic natural finish");
  assert.equal(fetched.suitableFor, "Indoor & Outdoor Use");
  assert.equal(fetched.ageNote, "Catalogue badge states '18+'");

  const updated = await updateAdminProduct(
    created.$id,
    { finish: "Smooth rounded finish", specs: [{ label: "Weight", value: "20 kg" }] },
    { tablesDBOverride: mockTablesDB }
  );
  assert.equal(updated.finish, "Smooth rounded finish");
  assert.deepEqual(updated.specs, [{ label: "Weight", value: "20 kg" }]);
});

test("3. Specification JSON validation rejects malformed input and parses safely on read", () => {
  assert.equal(normalizeProductSpecsInput(null), null);
  assert.equal(normalizeProductSpecsInput([]), null);
  assert.equal(
    normalizeProductSpecsInput([{ label: " Material ", value: " Wood " }]),
    '[{"label":"Material","value":"Wood"}]'
  );
  assert.throws(() => normalizeProductSpecsInput("{bad json"), /valid JSON/);
  assert.throws(() => normalizeProductSpecsInput({ label: "a", value: "b" }), /array/);
  assert.throws(() => normalizeProductSpecsInput([{ label: "OnlyLabel" }]), /both label and value/);

  assert.equal(normalizeSpecConflictsInput(["  Note 1 ", ""]), '["Note 1"]');
  assert.throws(() => normalizeSpecConflictsInput("[bad"), /valid JSON/);
  assert.throws(() => normalizeSpecConflictsInput([123]), /must be a string/);

  // Malformed JSON stored in DB must not crash mapAppwriteProductToDto
  const safeDto = mapAppwriteProductToDto(
    {
      $id: "p-bad-json",
      Name: "Test",
      slug: "test",
      productcode: "MW-T1",
      category: "Swings & Movement",
      price: 500,
      specs: "{broken-json",
      specConflicts: "{broken-json",
    },
    [],
    { includeInternal: true }
  );
  assert.deepEqual(safeDto.specs, []);
  assert.deepEqual(safeDto.specConflicts, []);
});

test("4. Public and internal DTO separation excludes ageNote and specConflicts from public reads", async () => {
  const row = {
    $id: "p-pub-1",
    Name: "Koala Swing",
    slug: "koala-swing",
    productcode: "MW-KS001",
    category: "Swings & Movement",
    price: 490,
    shortDescription: "Short",
    description: PRODUCTS[0].description,
    published: true,
    featured: false,
    displayOrder: 2,
    ageNote: "Internal age note",
    specConflicts: JSON.stringify(["Internal conflict note"]),
    specs: JSON.stringify(PRODUCTS[0].specs),
  };

  const publicDto = mapAppwriteProductToDto(row, [], { includeInternal: false });
  assert.equal("ageNote" in publicDto, false);
  assert.equal("specConflicts" in publicDto, false);
  assert.equal(publicDto.currency, "₹");

  const adminDto = mapAppwriteProductToDto(row, [], { includeInternal: true });
  assert.equal(adminDto.ageNote, "Internal age note");
  assert.deepEqual(adminDto.specConflicts, ["Internal conflict note"]);

  const mockTablesDB = {
    listRows: async ({ tableId }) => {
      if (tableId === "product_images") return { rows: [] };
      return { rows: [row] };
    },
  };

  const singlePublic = await getPublishedProductBySlug("koala-swing", {
    tablesDBOverride: mockTablesDB,
  });
  assert.equal("ageNote" in singlePublic, false);
  assert.equal("specConflicts" in singlePublic, false);

  const listPublic = await listPublishedProducts({ tablesDBOverride: mockTablesDB });
  assert.equal(listPublic.length, 1);
  assert.equal("ageNote" in listPublic[0], false);
  assert.equal("specConflicts" in listPublic[0], false);
});

test("5. Legacy record compatibility: minimal 13-col rows map safely and omit empty extended fields on create", () => {
  const legacyRow = {
    $id: "p-legacy",
    Name: "Legacy Toy",
    slug: "legacy-toy",
    productcode: "MW-LEG1",
    category: "Infant & Sensory",
    price: 999,
    shortDescription: "Legacy short desc",
    description: "Legacy desc",
    published: true,
    featured: false,
    displayOrder: 1,
  };

  const dto = mapAppwriteProductToDto(legacyRow, [
    {
      $id: "img-1",
      productId: "p-legacy",
      fileId: "prd-abc123",
      imageType: "primary",
      altText: "",
      displayOrder: 1,
    },
  ]);

  assert.equal(dto.currency, "₹");
  assert.equal(dto.weightCapacity, "");
  assert.equal(dto.includes, "");
  assert.equal(dto.finish, "");
  assert.equal(dto.suitableFor, "");
  assert.deepEqual(dto.specs, []);
  assert.equal(dto.images[0].width, 1000);
  assert.equal(dto.images[0].height, 1250);

  // Empty extended fields should not be sent on create so un-migrated schema stays compatible
  const payload = buildAppwriteProductPayload(
    makeBaseProductInput({
      description: "Under 255 chars",
      weightCapacity: "",
      includes: "",
      finish: "",
      suitableFor: "",
      ageNote: "",
      specs: [],
      specConflicts: [],
    })
  );
  assert.equal("weightCapacity" in payload, false);
  assert.equal("specs" in payload, false);
  assert.equal("specConflicts" in payload, false);
});

test("6. Image ordering (including displayOrder 0), dimensions, and metadata updates", async () => {
  const imageRows = new Map();
  let seq = 0;

  const mockTablesDB = {
    getRow: async ({ tableId, rowId }) => {
      if (tableId !== "product_images") {
        return { $id: rowId, Name: "Koala Swing", slug: "koala-swing" };
      }
      const row = imageRows.get(rowId);
      if (!row) throw Object.assign(new Error("Not found"), { code: 404 });
      return row;
    },
    listRows: async ({ tableId }) => {
      if (tableId !== "product_images") return { rows: [] };
      return { rows: Array.from(imageRows.values()) };
    },
    createRow: async ({ data }) => {
      const id = `img-${++seq}`;
      const row = { $id: id, ...data };
      imageRows.set(id, row);
      return row;
    },
    updateRow: async ({ rowId, data }) => {
      const prev = imageRows.get(rowId);
      const next = { ...prev, ...data };
      imageRows.set(rowId, next);
      return next;
    },
  };

  const mockUpload = async () => ({
    fileId: `prd-file-${seq + 1}`,
    url: `https://sgp.cloud.appwrite.io/v1/storage/buckets/b/files/prd-file-${seq + 1}/view`,
  });

  // Upload primary image with displayOrder: 0 (must NOT coerce to 1)
  const first = await addAdminProductImage({
    productId: "prd-1",
    file: { name: "a.jpg" },
    isPrimary: true,
    altText: "Primary photo",
    displayOrder: 0,
    width: 1079,
    height: 1618,
    tablesDBOverride: mockTablesDB,
    uploadMediaFileOverride: mockUpload,
  });

  assert.equal(first.displayOrder, 0);
  assert.equal(first.isPrimary, true);
  assert.equal(first.width, 1079);
  assert.equal(first.height, 1618);

  // Upload gallery image with displayOrder: 1
  const second = await addAdminProductImage({
    productId: "prd-1",
    file: { name: "b.jpg" },
    isPrimary: false,
    altText: "Gallery photo",
    displayOrder: 1,
    width: 813,
    height: 1219,
    tablesDBOverride: mockTablesDB,
    uploadMediaFileOverride: mockUpload,
  });

  assert.equal(second.displayOrder, 1);
  assert.equal(second.isPrimary, false);

  // Promote second image to primary via PATCH updateAdminProductImage & edit altText/order
  const promoted = await updateAdminProductImage({
    productId: "prd-1",
    imageRowId: second.$id,
    isPrimary: true,
    altText: "Updated primary alt",
    displayOrder: 0,
    tablesDBOverride: mockTablesDB,
  });

  assert.equal(promoted.isPrimary, true);
  assert.equal(promoted.altText, "Updated primary alt");
  assert.equal(promoted.displayOrder, 0);
  assert.equal(imageRows.get(first.$id).imageType, "gallery");

  // Reject image belonging to different product
  await assert.rejects(
    () =>
      updateAdminProductImage({
        productId: "wrong-prd",
        imageRowId: second.$id,
        altText: "Nope",
        tablesDBOverride: mockTablesDB,
      }),
    (err) => err.statusCode === 404
  );

  // DTO sorting puts primary first then displayOrder ascending
  const dto = mapAppwriteProductToDto(
    { $id: "prd-1", Name: "Koala", slug: "koala", productcode: "MW-K1", category: "Swings & Movement", price: 490 },
    Array.from(imageRows.values())
  );
  assert.equal(dto.images[0].$id, second.$id);
  assert.equal(dto.images[1].$id, first.$id);
});

test("7. Public listing queries published rows sorted by displayOrder and falls back cleanly", async () => {
  let capturedQueries = [];
  const failingTablesDB = {
    listRows: async () => {
      throw new Error("Appwrite offline");
    },
  };

  const fallbackEmpty = await listPublishedProducts({
    tablesDBOverride: failingTablesDB,
  });
  assert.deepEqual(fallbackEmpty, []);

  await assert.rejects(
    () =>
      listPublishedProducts({
        tablesDBOverride: failingTablesDB,
        throwOnError: true,
      }),
    /Appwrite offline/
  );

  const mockTablesDB = {
    listRows: async ({ tableId, queries }) => {
      if (tableId === "product_images") return { rows: [] };
      capturedQueries = queries.map(parseQuery);
      return {
        rows: [
          {
            $id: "p1",
            Name: "Custom Appwrite Swing",
            slug: "custom-swing",
            productcode: "MW-NEW1",
            category: "Swings & Movement",
            price: 1200,
            published: true,
            displayOrder: 1,
          },
        ],
      };
    },
  };

  const published = await listPublishedProducts({ tablesDBOverride: mockTablesDB });
  assert.equal(published.length, 1);
  assert.ok(
    capturedQueries.some(
      (q) => q.method === "equal" && q.attribute === "published" && q.values?.[0] === true
    )
  );
  assert.ok(
    capturedQueries.some(
      (q) => q.method === "orderAsc" && q.attribute === "displayOrder"
    )
  );

  // Category filtering supports both curated catalogue codes and new Appwrite categories
  const combined = [...PRODUCTS, ...published];
  const swingsFiltered = filterShowcaseProducts(combined, "Swings");
  assert.ok(swingsFiltered.some((p) => p.code === "MW-KS001"));
  assert.ok(swingsFiltered.some((p) => p.code === "MW-NEW1"));
  assert.equal(swingsFiltered.some((p) => p.code === "MW-BB001"), false);

  const activeFiltered = filterShowcaseProducts(combined, "Active Play");
  assert.ok(activeFiltered.some((p) => p.code === "MW-BB001"));
  assert.ok(activeFiltered.some((p) => p.code === "MW-NEW1"));
});

test("8. Product detail resolution prefers Appwrite fields and preserves fallback when empty", () => {
  const localKoala = PRODUCTS[0];

  // Appwrite null -> falls back to local catalogue
  assert.equal(mergeProductWithCatalogueFallback(null, localKoala), localKoala);

  // Appwrite product with updated description, specs, and Storage image overrides local mock
  const merged = mergeProductWithCatalogueFallback(
    {
      $id: "app-koala",
      slug: "koala-swing",
      code: "MW-KS001",
      name: "Koala Swing",
      category: "Swings & Movement",
      price: 550,
      currency: "₹",
      description: "Updated Appwrite description exceeding 255 characters: " + "x".repeat(300),
      shortDescription: "Updated short",
      weightCapacity: "Up to 25 kg",
      specs: [{ label: "Updated Spec", value: "Appwrite Value" }],
      ageNote: "Must be stripped",
      specConflicts: ["Must be stripped"],
      images: [
        {
          $id: "img-app-1",
          url: "https://sgp.cloud.appwrite.io/v1/storage/buckets/b/files/prd-1/view",
          altText: "Appwrite image alt",
          width: 1200,
          height: 1600,
        },
      ],
    },
    localKoala
  );

  assert.equal(merged.price, 550);
  assert.ok(merged.description.startsWith("Updated Appwrite description"));
  assert.deepEqual(merged.specs, [{ label: "Updated Spec", value: "Appwrite Value" }]);
  assert.equal(merged.images[0].width, 1200);
  assert.equal(merged.images[0].height, 1600);
  assert.equal("ageNote" in merged, false);
  assert.equal("specConflicts" in merged, false);

  // Brand-new Appwrite product with no local catalogue match builds scalar specs cleanly
  const brandNew = mergeProductWithCatalogueFallback(
    {
      $id: "app-new",
      slug: "wooden-arch",
      code: "MW-AR001",
      name: "Wooden Climbing Arch",
      category: "Swings & Movement",
      price: 3900,
      description: "Handcrafted climbing arch.",
      dimensions: "90 × 50 × 45 cm",
      material: "Malai Vembu Wood",
      specs: [],
      images: [],
    },
    null
  );
  assert.equal(brandNew.currency, "₹");
  assert.deepEqual(brandNew.images, []);
  assert.equal(brandNew.specs.length, 3);
  assert.deepEqual(buildScalarSpecs(brandNew).length, 3);
});

test("9. Admin form, image route, and storefront components include required Phase 3B updates", () => {
  const root = process.cwd();
  const adminClient = fs.readFileSync(
    path.join(root, "src/components/AdminProductsClient.js"),
    "utf8"
  );
  const imagesRoute = fs.readFileSync(
    path.join(root, "src/app/api/admin/products/[id]/images/route.js"),
    "utf8"
  );
  const productCard = fs.readFileSync(
    path.join(root, "src/components/ProductCard.js"),
    "utf8"
  );
  const productGallery = fs.readFileSync(
    path.join(root, "src/components/ProductGallery.js"),
    "utf8"
  );
  const stickyBar = fs.readFileSync(
    path.join(root, "src/components/StickyProductBar.js"),
    "utf8"
  );

  // Description limit 600 & unpublished template default
  assert.match(adminClient, /maxLength=\{600\}/);
  assert.match(adminClient, /Description \* \(max 600\)/);
  assert.match(adminClient, /weightCapacity/);
  assert.match(adminClient, /suitableFor/);
  assert.match(adminClient, /specConflictsText/);
  assert.match(adminClient, /isPublished:\s*false/);
  assert.match(adminClient, /Make Primary/);
  assert.match(adminClient, /Save Alt/);

  // Image API supports PATCH metadata updates
  assert.match(imagesRoute, /export async function PATCH/);

  // Safe empty image & currency fallbacks
  assert.match(productCard, /product\.images\?\.\[0\]/);
  assert.match(productCard, /product\.currency \|\| "₹"/);
  assert.match(productGallery, /No product image uploaded yet/);
  assert.match(stickyBar, /product\.currency \|\| "₹"/);
});

