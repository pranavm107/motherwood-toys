# Appwrite Product Migration Plan

## MotherWood Toys — Catalogue-to-Appwrite Import Preparation

**Prepared:** 2026-11-30
**Source CSV:** `reports/PRODUCT_DATA/product-mock-data-extraction.csv`
**Products:** 8 · **Image Assets:** 16
**Production Modified:** NO

---

## 1. Existing Appwrite Production Schema

Schema source: [`reports/production-schema-export.json`](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json), verified against [`reports/PHASE_6_4/PHASE_6_4_DATABASE_SCHEMA_AUDIT.md`](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_6_4/PHASE_6_4_DATABASE_SCHEMA_AUDIT.md).

### 1.1 `products` Table (13 Columns)

| # | Column Key | Type | Size / Range | Required | Notes |
|---|---|---|---|---|---|
| 1 | `Name` | `varchar` | 150 | **Yes** | Product display name |
| 2 | `slug` | `varchar` | 150 | **Yes** | URL slug (unique index `slug_unique`) |
| 3 | `productcode` | `varchar` | 50 | **Yes** | SKU (unique index `product_code_unique`) |
| 4 | `category` | `varchar` | 80 | **Yes** | Validated against `ALLOWED_CATEGORIES` in code |
| 5 | `price` | `integer` | int64 | **Yes** | Price in ₹ (whole number) |
| 6 | `shortDescription` | `varchar` | 300 | **Yes** | Shorter summary for cards/search |
| 7 | `description` | `varchar` | **255** | No | Full product description |
| 8 | `material` | `varchar` | 150 | No | Material text |
| 9 | `dimensions` | `varchar` | 150 | No | Dimension text |
| 10 | `ageRecommendation` | `varchar` | 100 | No | Age label string |
| 11 | `featured` | `boolean` | — | **Yes** | Homepage featured flag |
| 12 | `published` | `boolean` | — | **Yes** | Public visibility flag |
| 13 | `displayOrder` | `integer` | int64 | **Yes** | Sort order for listings |

**Indexes (5):** `slug_unique`, `product_code_unique`, `published_order` (published + displayOrder), `category_lookup`, `idx_products_slug_pub` (slug + published).

### 1.2 `product_images` Table (5 Columns)

| # | Column Key | Type | Size / Range | Required | Notes |
|---|---|---|---|---|---|
| 1 | `productId` | `varchar` | 50 | **Yes** | References `products.$id` |
| 2 | `fileId` | `varchar` | 100 | **Yes** | References Storage file `$id` in bucket `motherwood_media` |
| 3 | `imageType` | `varchar` | 30 | **Yes** | `"primary"` or `"gallery"` |
| 4 | `altText` | `varchar` | 200 | No | Accessible image description |
| 5 | `displayOrder` | `integer` | int64 | **Yes** | Image sort order within product |

**Indexes (3):** `product_lookup` (productId), `file_unique` (fileId — unique), `product_image_order` (productId + displayOrder).

### 1.3 Storage Bucket

| Setting | Value |
|---|---|
| Bucket ID | `motherwood_media` |
| Max file size | 5 MB (enforced in app code) |
| Allowed MIME types | `image/jpeg`, `image/png`, `image/webp` |
| File ID format | `prd-` prefix + 24 hex chars (e.g. `prd-a1b2c3d4e5f6a1b2c3d4e5f6`) |
| Permissions | Public read (`Role.any()`) for product images |

### 1.4 Relationship Model

```
products.$id ──1:N──► product_images.productId
                       product_images.fileId ──1:1──► motherwood_media/{fileId}
```

Relationships are application-enforced via string IDs. No Appwrite-native foreign keys exist.

---

## 2. Description Column Size Limitation

> [!CAUTION]
> The Appwrite `description` column is `varchar(255)`. Six of eight catalogue descriptions exceed 255 characters.

| SKU | Description Length | Fits varchar(255)? |
|---|---:|---|
| MW-KS001 | **481** | ❌ No — exceeds by 226 |
| MW-MS001 | **422** | ❌ No — exceeds by 167 |
| MW-PG001 | **306** | ❌ No — exceeds by 51 |
| MW-BB001 | **394** | ❌ No — exceeds by 139 |
| MW-PC001 | **408** | ❌ No — exceeds by 153 |
| MW-DS001 | **417** | ❌ No — exceeds by 162 |
| MW-HW001 | **318** | ❌ No — exceeds by 63 |
| MW-DH001 | 207 | ✅ Yes |

**Current workaround in code:** `AdminProductsClient.applyOfficialTemplate()` truncates description to 255 chars and shortDescription to 300 chars with trailing `…` when populating the form from the catalogue template ([AdminProductsClient.js#L190–L197](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L190-L197)).

**`buildAppwriteProductPayload()` enforces the same limits server-side:**
- `description`: rejects values > 255 chars ([products.js#L108](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L108))
- `shortDescription`: rejects values > 300 chars ([products.js#L121](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L121))

### Proposed Resolution

**Alter the `description` column from `varchar(255)` to `varchar(600)`.**

Rationale:
- The longest catalogue description is 481 characters. A 600-char limit provides ~25% headroom for future descriptions.
- The current `varchar(255)` limit silently discards the richest marketing content from the official catalogue.
- The table's `bytesUsed` is 6,635 of 65,535 `bytesMax` — ample capacity for wider text columns.
- After schema change, also update `buildAppwriteProductPayload()` (line 108) and `AdminProductsClient` form `maxLength` (line 902) from 255 to 600.

> [!IMPORTANT]
> This schema change must be applied **before** importing the 8 products if full descriptions are to be preserved without truncation.

**If the schema change is deferred**, the migration script must truncate all descriptions to 254 chars + `…` (matching the existing `applyOfficialTemplate` behaviour). Seven of eight products would lose content.

---

## 3. CSV-to-Appwrite Field Mapping

### 3.1 Fields That Map to Existing `products` Columns

| CSV Column | Appwrite Column | Type | Transform | Notes |
|---|---|---|---|---|
| `product_name` | `Name` | `varchar(150)` | Direct copy | All names ≤ 150 chars ✅ |
| `slug` | `slug` | `varchar(150)` | Direct copy | All slugs ≤ 150 chars ✅ |
| `sku` | `productcode` | `varchar(50)` | Direct copy, verify uppercase | Already uppercase in source ✅ |
| `category` | `category` | `varchar(80)` | Direct copy | All 4 categories match `ALLOWED_CATEGORIES` ✅ |
| `price` | `price` | `integer` | `parseInt()` | All are whole numbers ✅ |
| `full_description` | `description` | `varchar(255→600)` | Direct copy (see §2) | Requires schema change for 7 products |
| `full_description` | `shortDescription` | `varchar(300)` | Truncate to 300 chars if needed | 5 products exceed 300 chars (see below) |
| `materials` | `material` | `varchar(150)` | Direct copy | Longest is 60 chars ✅ |
| `dimensions` | `dimensions` | `varchar(150)` | Direct copy | Longest is 65 chars ✅ |
| `age_display_label` | `ageRecommendation` | `varchar(100)` | Direct copy; `null` for MW-HW001 | All ≤ 100 chars ✅ |
| _(hardcoded)_ | `published` | `boolean` | **`false`** | Per policy: all imports start unpublished |
| _(hardcoded)_ | `featured` | `boolean` | **`false`** | Per policy: not featured initially |
| `catalogue_page` | `displayOrder` | `integer` | Use `cataloguePage` value (2–9) | Preserves catalogue ordering |

### 3.2 `shortDescription` Derivation

The CSV source has no separate `shortDescription`. The Appwrite schema **requires** it (`varchar(300)`, `required: true`).

**Proposed approach:** Derive `shortDescription` from `full_description`:
- If `full_description` ≤ 300 chars → use as-is.
- If > 300 chars → truncate to 299 chars + `…` (matching `applyOfficialTemplate` logic).

| SKU | Description Length | shortDescription Strategy |
|---|---:|---|
| MW-KS001 | 481 | Truncate to 300 |
| MW-MS001 | 422 | Truncate to 300 |
| MW-PG001 | 306 | Truncate to 300 |
| MW-BB001 | 394 | Truncate to 300 |
| MW-PC001 | 408 | Truncate to 300 |
| MW-DS001 | 417 | Truncate to 300 |
| MW-HW001 | 318 | Truncate to 300 |
| MW-DH001 | 207 | Use as-is |

### 3.3 CSV Fields With No Corresponding Appwrite Column

These fields exist in the CSV but have **no column** in the Appwrite `products` table:

| CSV Column | Sample Value | Action |
|---|---|---|
| `product_id` | _(empty in CSV)_ | Not needed — Appwrite auto-generates `$id` |
| `currency` | `₹` | Hardcoded in frontend; not stored in DB |
| `original_price` | _(empty)_ | No schema column exists |
| `subcategory` | _(empty)_ | No schema column exists |
| `minimum_age` | _(empty)_ | No schema column exists |
| `maximum_age` | _(empty)_ | No schema column exists |
| `age_note` | Business confirmation notes | No schema column — record in migration log |
| `featured_status` | _(empty)_ | Use `featured: false` per policy |
| `availability_status` | _(empty)_ | No schema column exists |
| `product_specifications` | JSON array of spec objects | No schema column — preserved in catalogue fallback |
| `weight_capacity` | e.g. `Up to 20 kg` | No schema column exists |
| `includes` | e.g. `Premium ceiling hook…` | No schema column exists |
| `finish` | e.g. `Child-safe, non-toxic…` | No schema column exists |
| `suitable_for` | e.g. `Indoor & Outdoor Use` | No schema column exists |
| `features` | _(empty)_ | No schema column exists |
| `tags` | _(empty)_ | No schema column exists |
| `sort_order` | _(empty)_ | Use `cataloguePage` for `displayOrder` instead |
| `spec_conflicts` | JSON array of conflict notes | No schema column — record in migration log |

> [!NOTE]
> Fields like `weight_capacity`, `includes`, `finish`, `suitable_for`, and `product_specifications` are rich catalogue data with no current Appwrite storage. The website's product detail page falls back to the local `src/data/products.js` catalogue data for specs display ([page.js#L39–L67](file:///Users/pranavagneesh/motherwood-toys/src/app/products/%5Bslug%5D/page.js#L39-L67)). These fields remain accessible via the catalogue fallback even after migration. No data is lost.

---

## 4. Existing Record Conflict Analysis

### 4.1 Unique Index Constraints

The `products` table has two unique indexes:
- `slug_unique` on `slug`
- `product_code_unique` on `productcode`

**If any existing Appwrite product rows already use the same slug or productcode**, the migration `createRow` calls will fail with a unique constraint violation.

### 4.2 Pre-Migration Conflict Check (Required)

Before importing, the migration script must:

1. **List all existing `products` rows** (paginate up to 100).
2. **Compare slugs:** Check if any of the 8 target slugs (`koala-swing`, `montessori-inspired-swing`, `play-gym`, `balance-beam`, `motherwood-cubes-and-planks`, `motherwood-disc-swing`, `hot-wheels-display-case`, `doll-house`) already exist.
3. **Compare productcodes:** Check if any of the 8 SKUs (`MW-KS001` through `MW-DH001`) already exist.
4. **If duplicates found:** Halt and report. The operator must decide whether to update existing records or skip them.

### 4.3 Known Risk: `applyOfficialTemplate` Past Usage

The admin UI includes a "Use Official Template" button ([AdminProductsClient.js#L187–L213](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L187-L213)) that pre-populates form fields from `src/data/products.js`. If any products were previously created via this template, they will conflict on slug and productcode.

The migration script must handle this gracefully — detect and report, never silently overwrite.

---

## 5. Image Upload Manifest

### 5.1 Summary

| Metric | Value |
|---|---|
| Total image files | 16 |
| Products with images | 8/8 |
| Images per product | 2 each |
| Primary images | 8 |
| Gallery images | 8 |
| File formats | 14 × `.jpg`, 2 × `.png` |
| Largest file | 710 KB (`hot-wheels-display-case-2.jpg`) |
| All within 5 MB limit | ✅ Yes |
| Max alt text length | 84 chars (within 200-char `altText` column) ✅ |

### 5.2 Per-Product Image Manifest

| # | SKU | Type | File Path | File Size | Alt Text | Display Order |
|---|---|---|---|---|---|---|
| 1 | MW-KS001 | primary | `public/images/products/koala-swing/koala-swing-1.jpg` | 253 KB | Child holding onto the MotherWood Koala Swing outdoors | 0 |
| 2 | MW-KS001 | gallery | `public/images/products/koala-swing/koala-swing-2.jpg` | 360 KB | Child swinging on the MotherWood Koala Swing | 1 |
| 3 | MW-MS001 | primary | `public/images/products/montessori-swing/montessori-swing-1.jpg` | 415 KB | Child seated on the MotherWood Montessori Inspired Swing reading a book | 0 |
| 4 | MW-MS001 | gallery | `public/images/products/montessori-swing/montessori-swing-2.png` | 327 KB | MotherWood Montessori Inspired Swing crafted from solid Malai Vembu wood | 1 |
| 5 | MW-PG001 | primary | `public/images/products/play-gym/play-gym-1.jpg` | 276 KB | MotherWood Play Gym with high-contrast hanging toys and wooden teethers | 0 |
| 6 | MW-PG001 | gallery | `public/images/products/play-gym/play-gym-2.jpg` | 509 KB | MotherWood Play Gym foldable A-frame wooden structure | 1 |
| 7 | MW-BB001 | primary | `public/images/products/balance-beam/balance-beam-1.jpg` | 335 KB | Child walking across the MotherWood modular Balance Beam | 0 |
| 8 | MW-BB001 | gallery | `public/images/products/balance-beam/balance-beam-2.jpg` | 379 KB | Close-up of interlocking solid wood planks and bricks on the MotherWood Balance Beam | 1 |
| 9 | MW-PC001 | primary | `public/images/products/cubes-and-planks/cubes-and-planks-1.jpg` | 230 KB | Child building a tall tower with Motherwood Cubes & Planks | 0 |
| 10 | MW-PC001 | gallery | `public/images/products/cubes-and-planks/cubes-and-planks-2.jpg` | 261 KB | Balanced architectural structure built from Motherwood Cubes & Planks | 1 |
| 11 | MW-DS001 | primary | `public/images/products/disc-swing/disc-swing-1.jpg` | 230 KB | Child swinging on the Motherwood Disc Swing outdoors | 0 |
| 12 | MW-DS001 | gallery | `public/images/products/disc-swing/disc-swing-2.png` | 252 KB | Motherwood Disc Swing solid wooden seat with strong cotton rope | 1 |
| 13 | MW-HW001 | primary | `public/images/products/hot-wheels-display-case/hot-wheels-display-case-1.jpg` | 234 KB | MotherWood Hot Wheels Display Case filled with 36 die-cast cars | 0 |
| 14 | MW-HW001 | gallery | `public/images/products/hot-wheels-display-case/hot-wheels-display-case-2.jpg` | 710 KB | Empty handcrafted solid wood Hot Wheels Display Case showing 36 compartments | 1 |
| 15 | MW-DH001 | primary | `public/images/products/doll-house/doll-house-1.jpg` | 333 KB | MotherWood 4x4 ft handcrafted Wooden Doll House | 0 |
| 16 | MW-DH001 | gallery | `public/images/products/doll-house/doll-house-2.jpg` | 166 KB | Child playing with wooden peg dolls inside the MotherWood Doll House | 1 |

### 5.3 Upload Flow Per Image

```mermaid
flowchart LR
    A["Read local file"] --> B["uploadMediaFile()\n category: product"]
    B --> C["Generate prd-* fileId"]
    C --> D["Upload to\nmotherwood_media bucket"]
    D --> E["Create product_images row\n productId, fileId, imageType,\n altText, displayOrder"]
```

Each image upload follows the existing `addAdminProductImage()` pipeline ([products.js#L697–L752](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L697-L752)):
1. Validate file (MIME type, extension, size, magic bytes).
2. Generate a `prd-{random}` file ID via `generateMediaFileId("product")`.
3. Upload to `motherwood_media` bucket with `Permission.read(Role.any())`.
4. Create a `product_images` row linking `productId`, `fileId`, `imageType`, `altText`, `displayOrder`.
5. On image-row-creation failure, clean up the uploaded storage file.

---

## 6. Required Schema Adjustments

### 6.1 Before Migration

| Change | Table | Column | Current | Proposed | Reason |
|---|---|---|---|---|---|
| Widen description | `products` | `description` | `varchar(255)` | `varchar(600)` | 7/8 catalogue descriptions exceed 255 chars (max: 481) |

### 6.2 Code Changes Required After Schema Widen

| File | Line | Current | Proposed |
|---|---|---|---|
| [`src/lib/appwrite/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L108) | 108 | `description.length > 255` | `description.length > 600` |
| [`src/lib/appwrite/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L109) | 109 | `"Description must be 255 characters or fewer."` | `"Description must be 600 characters or fewer."` |
| [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L897) | 897 | `Description * (max 255)` | `Description * (max 600)` |
| [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L902) | 902 | `maxLength={255}` | `maxLength={600}` |
| [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L195) | 195 | `item.description.length > 255` | `item.description.length > 600` |
| [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L196) | 196 | `item.description.slice(0, 254)` | `item.description.slice(0, 599)` |

### 6.3 No New Tables or Columns Required

The existing `products` and `product_images` tables cover all fields the migration needs to write. Catalogue-only fields (`weight_capacity`, `includes`, `finish`, `suitable_for`, `specs`, `specConflicts`) remain available through the local `src/data/products.js` fallback and are **not** proposed for new Appwrite columns in this phase.

---

## 7. Import Order and Procedure

### 7.1 Execution Sequence

```mermaid
flowchart TD
    S0["0. Pre-flight checks"] --> S1["1. Schema change\n description → varchar(600)"]
    S1 --> S2["2. Code changes\n widen validation limits"]
    S2 --> S3["3. Conflict check\n list existing products"]
    S3 --> C{Conflicts?}
    C -- Yes --> HALT["HALT — Report conflicts"]
    C -- No --> S4["4. Import products\n 8 × createRow (unpublished)"]
    S4 --> S5["5. Upload images\n 16 × uploadMediaFile"]
    S5 --> S6["6. Link images\n 16 × createRow in product_images"]
    S6 --> S7["7. Verification\n compare all fields"]
    S7 --> S8["8. Selective publish\n (manual, post-verification)"]
```

### 7.2 Step Details

#### Step 0: Pre-Flight Checks
- Verify Appwrite connectivity.
- Verify `motherwood_media` bucket exists and accepts uploads.
- Verify `products` and `product_images` tables are enabled.
- Read and parse the CSV; confirm 8 rows.

#### Step 1: Schema Change
- Widen `products.description` from `varchar(255)` to `varchar(600)` via Appwrite Console or API.
- Verify the column size change is `status: "available"`.

#### Step 2: Code Changes
- Update `buildAppwriteProductPayload()` description limit from 255 to 600.
- Update `AdminProductsClient` form maxLength and template truncation limits.

#### Step 3: Conflict Check
- List all existing products.
- Compare all 8 slugs and 8 productcodes against existing rows.
- If any match: halt and report (do not overwrite).

#### Step 4: Create Product Rows
For each of the 8 CSV rows, call `createAdminProduct()` with:
```javascript
{
  name: csv.product_name,         // → Name
  code: csv.sku,                  // → productcode
  slug: csv.slug,                 // → slug
  category: csv.category,         // → category
  price: parseInt(csv.price),     // → price
  description: csv.full_description,  // → description (after schema widen)
  shortDescription: truncate(csv.full_description, 300),  // → shortDescription
  material: csv.materials || null,
  dimensions: csv.dimensions || null,
  ageRecommendation: csv.age_display_label || null,
  isPublished: false,             // per policy
  featured: false,                // per policy
  displayOrder: parseInt(csv.catalogue_page),
}
```

**Record the returned `$id` for each product** — it is needed for image linking.

#### Step 5 & 6: Upload Images and Link
For each product's images (primary first, then gallery):
1. Read the local file from its `primary_image_path` or `additional_gallery_image_paths`.
2. Call `addAdminProductImage()` with:
   - `productId`: the `$id` from Step 4
   - `file`: the image file
   - `isPrimary`: `true` for image index 0, `false` for index 1+
   - `altText`: from CSV `primary_image_alt` / `additional_gallery_image_alts`
   - `displayOrder`: 0 for primary, 1+ for gallery

#### Step 7: Verification
After all 8 products and 16 images are created:
1. List all products and verify count = initial + 8.
2. For each imported product, `getAdminProduct($id)` and compare:
   - `Name`, `slug`, `productcode`, `category`, `price` — exact match.
   - `description` — exact match (or truncated if schema change deferred).
   - `shortDescription` — matches derived value.
   - `material`, `dimensions`, `ageRecommendation` — exact match or null.
   - `published === false`, `featured === false`.
   - `images.length === 2`.
   - Each image: `imageType`, `altText`, `displayOrder` verified.
   - Each image URL resolves (HTTP 200 from Appwrite storage endpoint).
3. Verify no slug or productcode duplicates across the full table.

#### Step 8: Selective Publish (Manual, Post-Verification)
After successful verification, the operator may publish individual products via the admin dashboard. This is intentionally manual — it is not part of the migration script.

---

## 8. Rollback Considerations

### 8.1 Product Row Rollback

If the import must be undone:

1. For each imported product `$id`:
   - Call `deleteAdminProduct($id)` — this automatically:
     - Deletes the product row.
     - Deletes linked `product_images` rows.
     - Deletes linked Storage files from `motherwood_media`.
2. Confirm zero orphaned `product_images` rows remain for the deleted `$id`.

### 8.2 Partial Failure Recovery

If the import fails mid-way:
- Products already created but without images are harmless (unpublished drafts).
- Images already uploaded but not linked to a `product_images` row become orphaned Storage files. The migration script should log all uploaded `fileId` values for cleanup.
- Resume from the point of failure using the recorded product `$id` mapping.

### 8.3 Schema Rollback

If `description` is widened to `varchar(600)` but the migration is cancelled:
- The wider column is backward-compatible — existing short values are unaffected.
- The column can be narrowed back to `varchar(255)` only if no row exceeds 255 chars.
- **Recommendation:** Leave the wider column in place even if the migration is deferred.

---

## 9. Environment Configuration

The migration script needs the following environment variables (all already configured in `.env.local`):

| Variable | Value | Status |
|---|---|---|
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | `https://sgp.cloud.appwrite.io/v1` | ✅ Set |
| `NEXT_PUBLIC_APPWRITE_PROJECT_ID` | `6b085df30022d4a6755e` | ✅ Set |
| `APPWRITE_DATABASE_ID` | `motherwood_database` | ✅ Set |
| `APPWRITE_PRODUCTS_TABLE_ID` | `products` | ✅ Set |
| `APPWRITE_PRODUCT_IMAGES_TABLE_ID` | _(not in .env.local)_ | Falls back to `"product_images"` in code ✅ |
| `APPWRITE_IMAGES_BUCKET_ID` | `motherwood_media` | ✅ Set |
| `APPWRITE_API_KEY` | _(set)_ | ✅ Set — required for server-side writes |

---

## 10. Risk Register

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| 1 | Existing products with same slug/SKU cause unique constraint violations | **High** | Pre-migration conflict check (Step 3); halt if found |
| 2 | Description column too narrow — 7/8 descriptions silently truncated | **High** | Widen to `varchar(600)` before import |
| 3 | Image upload failure leaves orphaned Storage files | Medium | Log all `fileId` values; cleanup script |
| 4 | `shortDescription` derived by truncation loses sentence integrity | Low | Acceptable — matches existing `applyOfficialTemplate` behaviour; can be manually refined post-import |
| 5 | `product_specifications` JSON not stored in Appwrite | Low | Catalogue fallback in `[slug]/page.js` continues to serve specs from `src/data/products.js` |
| 6 | API key quota or rate limits during 24 sequential API calls | Low | Add 500ms delay between calls; retry on 429 |

---

## 11. Checklist Summary

- [ ] Widen `products.description` from `varchar(255)` to `varchar(600)` in Appwrite Console
- [ ] Update `buildAppwriteProductPayload()` description limit to 600
- [ ] Update `AdminProductsClient` form maxLength and template truncation to 600
- [ ] Run conflict check against existing product rows
- [ ] Import 8 product rows (unpublished, not featured)
- [ ] Upload 16 images to `motherwood_media` bucket
- [ ] Create 16 `product_images` rows linking products to Storage files
- [ ] Verify all 8 products: fields, images, URLs
- [ ] Verify no slug or productcode duplicates
- [ ] Record all created `$id` and `fileId` values for rollback capability
- [ ] No existing records modified or deleted
- [ ] No website pages or APIs changed (beyond description limit code update)

---

## 12. Files Inspected (Read-Only)

| File | Purpose |
|---|---|
| [`reports/PRODUCT_DATA/product-mock-data-extraction.csv`](file:///Users/pranavagneesh/motherwood-toys/reports/PRODUCT_DATA/product-mock-data-extraction.csv) | Source CSV with 8 products |
| [`reports/production-schema-export.json`](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json) | Appwrite production schema |
| [`src/data/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/data/products.js) | Local catalogue data (8 products) |
| [`src/lib/appwrite/config.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/config.js) | Appwrite connection config |
| [`src/lib/appwrite/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js) | Product CRUD, image linking, DTO mapping |
| [`src/lib/appwrite/storage.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/storage.js) | Storage upload, file ID generation, permissions |
| [`src/app/products/[slug]/page.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/products/%5Bslug%5D/page.js) | Product detail — Appwrite/catalogue fallback merge |
| [`src/app/api/admin/products/route.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/products/route.js) | Admin product list/create API |
| [`src/app/api/admin/products/[id]/route.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/products/%5Bid%5D/route.js) | Admin product get/update/delete API |
| [`src/app/api/admin/products/[id]/images/route.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/products/%5Bid%5D/images/route.js) | Admin image upload/delete API |
| [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js) | Admin product form, template function |
| [`src/components/ProductGallery.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/ProductGallery.js) | Image gallery rendering |
| [`src/components/ProductCard.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/ProductCard.js) | Product card rendering |
| [`src/lib/appwrite/cachedPublic.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/cachedPublic.js) | Cached public product query |
| [`reports/PHASE_6_4/PHASE_6_4_DATABASE_SCHEMA_AUDIT.md`](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_6_4/PHASE_6_4_DATABASE_SCHEMA_AUDIT.md) | Schema audit reference |
| `.env.local` | Environment variables (read-only) |

