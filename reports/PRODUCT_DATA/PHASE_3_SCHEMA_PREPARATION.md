# Phase 3: Complete Appwrite Product Schema Preparation

## MotherWood Toys — Independent Appwrite Product Catalogue Architecture

**Prepared:** 2026-12-01  
**Phase:** Phase 3 — Preparation & Implementation Planning Only (No Code, Schema, or Production Data Modified)  
**Target Appwrite Project:** `6b085df30022d4a6755e` (`sgp.cloud.appwrite.io/v1`)  
**Database:** `motherwood_database` · **Tables:** `products`, `product_images` · **Bucket:** `motherwood_media`  
**Source References:**
- [`reports/PRODUCT_DATA/product-mock-data-extraction.csv`](file:///Users/pranavagneesh/motherwood-toys/reports/PRODUCT_DATA/product-mock-data-extraction.csv)
- [`reports/PRODUCT_DATA/APPWRITE_PRODUCT_MIGRATION_PLAN.md`](file:///Users/pranavagneesh/motherwood-toys/reports/PRODUCT_DATA/APPWRITE_PRODUCT_MIGRATION_PLAN.md)
- [`src/data/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/data/products.js)
- [`reports/production-schema-export.json`](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json)

---

## 1. Executive Summary & Audit Findings

A full read-only inspection of the live production Appwrite tables (`motherwood_database`), Next.js routes, Appwrite DAL (`src/lib/appwrite/products.js`), admin UI (`src/components/AdminProductsClient.js`), and storefront components revealed several critical gaps in both the current implementation and assumptions made in the Phase 2 migration plan:

1. **Live Production State (Read-Only Verified):**
   - `products` currently contains **`0` rows** (all 5 indexes and 13 columns are active; `bytesUsed: 6,635 / 65,535`).
   - `product_images` currently contains **`1` orphaned row** (`$id: 6b09881d003b4891f18a`, `productId: 6b0987a30031aca9fd97`, `fileId: prd-6ae12841ff62912172e90f98`, `imageType: "primary"`, `altText: "Koala Swing"`, `displayOrder: 1`). Its parent product row does not exist in `products`.
   - `motherwood_media` contains **`2` files**: `prd-6ae12841ff62912172e90f98` (`product-koala-swing.webp`, `121,864` bytes — orphaned) and `ref-b6f3f3313aba508a41fceb03` (`enquiry-custom_design.jpg`, `63,837` bytes — customer enquiry attachment).

2. **Phase 2 Assumptions Corrected:**
   - Phase 2 stated *"No new tables or columns required"* because it relied indefinitely on `src/data/products.js` fallback for `weightCapacity`, `includes`, `finish`, `suitableFor`, `specs`, `ageNote`, and `specConflicts`. Storing the complete catalogue in Appwrite **independently of local mock data** requires extending the `products` (and optionally `product_images`) schema.
   - Phase 2 proposed `displayOrder: 0` for primary images, whereas `addAdminProductImage()` in [`src/lib/appwrite/products.js#L719`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L719) evaluates `Number(displayOrder) || 1`, which silently coerces `0` to `1`!
   - **Data Discrepancy Between CSV and `src/data/products.js`:** `product-mock-data-extraction.csv` currently has `age_display_label` values `"4+"` (`MW-KS001`, `MW-MS001`), `"4"` (`MW-BB001`), and `"6+"` (`MW-PC001`), whereas [`src/data/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/data/products.js) (and the CSV's own `product_specifications` JSON) still contains `"18+"`, `"18+"`, `"18+"`, and `"12+"`. This must be confirmed with the business before Phase 4 import.

3. **Current Application Bottlenecks:**
   - **Description limit (`varchar(255)`):** **7 of 8** catalogue descriptions exceed 255 characters (min `207`, max `481`).
   - **Public Listing Does Not Read Appwrite:** [`src/app/page.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/page.js) and [`src/components/Footer.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/Footer.js) import `PRODUCTS` directly from `src/data/products.js`; no `listPublishedProducts()` or `getCachedPublishedProducts()` exists yet.
   - **Detail Page Overwrites Appwrite Data With Local Fallback:** `mergeWithCatalogueFallback()` in [`src/app/products/[slug]/page.js#L24-L68`](file:///Users/pranavagneesh/motherwood-toys/src/app/products/%5Bslug%5D/page.js#L24-L68) prefers `catalogueProduct?.description` over `appwriteProduct.description`, drops all extra spec rows (`Weight Capacity`, `Rope Height`, `Structure`, `Contents`, `Includes`, `Finish`, `Edges`, `Suitable for`, `Compartments`, `Mounting`, `Design`, `Plank/Brick/Cube Dimensions`), hardcodes `width: 1000, height: 1250` for Appwrite images, and `relatedProducts` (line 145) reads strictly from `PRODUCTS`.
   - **Crash / Missing Field Guards:** `ProductCard` ([`ProductCard.js#L9`](file:///Users/pranavagneesh/motherwood-toys/src/components/ProductCard.js#L9)) accesses `product.images[0].src` without a null check if a product has 0 images, and `mapAppwriteProductToDto` omits `currency` (causing `undefined` in `ProductCard` / `StickyProductBar` if fed raw DTOs).
   - **Admin UI Gaps:** [`AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js) lacks inputs for the extended catalogue fields, defaults `applyOfficialTemplate()` to `isPublished: true`, and its image modal cannot set or edit `altText`, `displayOrder`, or `isPrimary` (nor does `PATCH /api/admin/products/[id]/images` exist).

---

## 2. Complete Source Data Size Audit

Measured directly against all 8 objects in [`src/data/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/data/products.js):

| Field | Max Observed Length | Sample (Longest) | Current Appwrite Column | Fits Current Schema? |
|---|---:|---|---|---|
| `name` | 25 chars | `Montessori Inspired Swing` | `Name` `varchar(150)` req | ✅ Yes |
| `code` | 8 chars | `MW-KS001` | `productcode` `varchar(50)` req | ✅ Yes |
| `slug` | 27 chars | `motherwood-cubes-and-planks` | `slug` `varchar(150)` req | ✅ Yes |
| `category` | 22 chars | `Display & Pretend Play` | `category` `varchar(80)` req | ✅ Yes |
| `price` | integer (`490`–`7600`) | `7600` (`MW-DH001`) | `price` `integer` req | ✅ Yes |
| `description` | **481 chars** | `MW-KS001` (7/8 > 255) | `description` `varchar(255)` opt | ❌ **No (Needs `varchar(600)`)** |
| `shortDescription` | _(not in mock source)_ | Derived / admin-entered | `shortDescription` `varchar(300)` req | ⚠️ Truncated if derived from description |
| `material` | 60 chars | `MW-KS001` | `material` `varchar(150)` opt | ✅ Yes |
| `dimensions` | 56 chars | `MW-MS001` | `dimensions` `varchar(150)` opt | ✅ Yes |
| `ageRecommendation` | 4 chars (`null` on `MW-HW001`) | `"3+ m"` (`MW-PG001`) | `ageRecommendation` `varchar(100)` opt | ✅ Yes |
| `weightCapacity` | 20 chars | `"Supports up to 60 kg"` | _(none)_ | ❌ Missing column |
| `includes` | 82 chars | `MW-PG001` | _(none)_ | ❌ Missing column |
| `finish` | 36 chars | `MW-KS001` | _(none)_ | ❌ Missing column |
| `suitableFor` | 42 chars | `MW-DH001` | _(none)_ | ❌ Missing column |
| `ageNote` | 93 chars | `MW-KS001` | _(none)_ | ❌ Missing column |
| `specs` (JSON) | **509 chars** | `MW-MS001` (9 rows) | _(none)_ | ❌ Missing column |
| `specConflicts` (JSON) | **319 chars** | `MW-KS001` (3 notes) | _(none)_ | ❌ Missing column |
| `currency` | 1 char (`"₹"`) | All 8 (`"₹"`) | _(none)_ | ⚠️ Hardcoded in UI/DTO; optional column |
| `images[].alt` | 84 chars | `MW-BB001` img 1 | `product_images.altText` `varchar(200)` opt | ✅ Yes |
| `images[].width` / `height` | integer (`517`–`1836`) | `1836` (`MW-PG001`) | _(none)_ | ❌ Hardcoded `1000×1250` on read |

### Description Length Breakdown (All 8 Products)

| SKU | Name | `description.length` | Status vs `varchar(255)` | Status vs `varchar(600)` |
|---|---|---:|---|---|
| `MW-KS001` | Koala Swing | **481** | ❌ Exceeds by 226 | ✅ Fits (119 chars headroom) |
| `MW-MS001` | Montessori Inspired Swing | **422** | ❌ Exceeds by 167 | ✅ Fits (178 chars headroom) |
| `MW-PG001` | Play Gym | **306** | ❌ Exceeds by 51 | ✅ Fits (294 chars headroom) |
| `MW-BB001` | Balance Beam | **394** | ❌ Exceeds by 139 | ✅ Fits (206 chars headroom) |
| `MW-PC001` | Motherwood Cubes & Planks | **408** | ❌ Exceeds by 153 | ✅ Fits (192 chars headroom) |
| `MW-DS001` | Motherwood Disc Swing | **417** | ❌ Exceeds by 162 | ✅ Fits (183 chars headroom) |
| `MW-HW001` | Hot Wheels Display Case | **318** | ❌ Exceeds by 63 | ✅ Fits (282 chars headroom) |
| `MW-DH001` | Doll House | **207** | ✅ Fits | ✅ Fits (393 chars headroom) |

---

## 3. Proposed Final Appwrite Schema

### 3.1 `products` Table (`motherwood_database.products`)

**Design Principles:**
- Preserve all 13 existing column keys, types (except widening `description`), and index definitions for 100% backward compatibility.
- Widen `description` from `varchar(255)` to `varchar(600)` via in-place `tablesDB.updateVarcharColumn(...)`.
- Add nullable scalar `varchar` columns for `weightCapacity`, `includes`, `finish`, `suitableFor`, `ageNote`, and `currency` (optional, defaults to `"₹"` if null).
- Use Appwrite `text` columns for `specs` and `specConflicts` (matching `workshops.description`, `enquiries.message`, `instagram_posts.caption`, and `site_settings.settingValue`) so structured JSON arrays have no tight length cap and consume minimal inline row bytes toward Appwrite's 65,535-byte row limit.

| # | Column Key | Type | Size | Required | Default | Change Status | Purpose & Constraints |
|---|---|---|---|---|---|---|---|
| 1 | `Name` | `varchar` | 150 | **Yes** | `null` | Existing | Display name |
| 2 | `slug` | `varchar` | 150 | **Yes** | `null` | Existing | URL slug (`slug_unique`) |
| 3 | `productcode` | `varchar` | 50 | **Yes** | `null` | Existing | Uppercase SKU (`product_code_unique`) |
| 4 | `category` | `varchar` | 80 | **Yes** | `null` | Existing | Category allowlist |
| 5 | `price` | `integer` | int64 | **Yes** | `null` | Existing | Price in whole ₹ (`>= 0`) |
| 6 | `shortDescription` | `varchar` | 300 | **Yes** | `null` | Existing | Card/listing summary (max 300) |
| 7 | `description` | `varchar` | **600** | No | `null` | **MODIFY** (`255 → 600`) | Full catalogue description (max 600; required in app validation) |
| 8 | `material` | `varchar` | 150 | No | `null` | Existing | Material specification |
| 9 | `dimensions` | `varchar` | 150 | No | `null` | Existing | Dimension summary |
| 10 | `ageRecommendation` | `varchar` | 100 | No | `null` | Existing | Age display badge (`null` allowed, e.g. `MW-HW001`) |
| 11 | `featured` | `boolean` | — | **Yes** | `null` | Existing | Featured flag |
| 12 | `published` | `boolean` | — | **Yes** | `null` | Existing | Published visibility flag |
| 13 | `displayOrder` | `integer` | int64 | **Yes** | `null` | Existing | Sort order |
| 14 | `currency` | `varchar` | 10 | No | `null` | **ADD** | Currency symbol (e.g. `"₹"`; DTO defaults `"₹"` when null) |
| 15 | `weightCapacity` | `varchar` | 100 | No | `null` | **ADD** | e.g. `"Up to 20 kg"`, `"Supports up to 60 kg"` |
| 16 | `includes` | `varchar` | 255 | No | `null` | **ADD** | Included accessories / contents |
| 17 | `finish` | `varchar` | 150 | No | `null` | **ADD** | Finish / edge treatment |
| 18 | `suitableFor` | `varchar` | 150 | No | `null` | **ADD** | Usage suitability / design summary |
| 19 | `ageNote` | `varchar` | 255 | No | `null` | **ADD** | Internal age badge note (admin-only) |
| 20 | `specs` | `text` | — | No | `null` | **ADD** | JSON array `Array<{ label: string, value: string }>` |
| 21 | `specConflicts` | `text` | — | No | `null` | **ADD** | JSON array `string[]` of internal review notes (admin-only) |

#### Row-Size Byte Budget Verification (`bytesMax: 65,535`)

| Component | Byte Contribution (UTF-8mb4 estimate) |
|---|---:|
| Current `products` table (13 columns) | `6,635` (measured live) |
| Widen `description` (`varchar(255)` → `varchar(600)`) | `+1,380` |
| Add `currency` (`varchar(10)`) | `+41` |
| Add `weightCapacity` (`varchar(100)`) | `+401` |
| Add `includes` (`varchar(255)`) | `+1,021` |
| Add `finish` (`varchar(150)`) | `+601` |
| Add `suitableFor` (`varchar(150)`) | `+601` |
| Add `ageNote` (`varchar(255)`) | `+1,021` |
| Add `specs` (`text`) + `specConflicts` (`text`) | `~80` |
| **Projected Total `bytesUsed`** | **`~11,781 / 65,535` (~18.0% used, >53 KB headroom)** |

#### `products` Indexes (Unchanged — 5 Indexes)

1. `slug_unique` — `unique` (`slug`)
2. `product_code_unique` — `unique` (`productcode`)
3. `published_order` — `key` (`published` ASC, `displayOrder` ASC)
4. `category_lookup` — `key` (`category` ASC)
5. `idx_products_slug_pub` — `key` (`slug` ASC, `published` ASC)

> **Optional Index Note:** Existing `published_order` (`published`, `displayOrder`) already accelerates `listPublishedProducts()` (`Query.equal("published", true)`, `Query.orderAsc("displayOrder")`). No new index is required.

---

### 3.2 `product_images` Table (`motherwood_database.product_images`)

Current `bytesUsed: 2,599 / 65,535`. Adding optional `width` and `height` (`integer`) preserves original aspect ratios for `<Image />` and OpenGraph metadata while remaining backward-compatible (`null` falls back to `1000 × 1250`).

| # | Column Key | Type | Size | Required | Default | Change Status | Purpose |
|---|---|---|---|---|---|---|---|
| 1 | `productId` | `varchar` | 50 | **Yes** | `null` | Existing | Foreign reference to `products.$id` |
| 2 | `fileId` | `varchar` | 100 | **Yes** | `null` | Existing | Storage file `$id` in `motherwood_media` |
| 3 | `imageType` | `varchar` | 30 | **Yes** | `null` | Existing | `"primary"` or `"gallery"` |
| 4 | `altText` | `varchar` | 200 | No | `null` | Existing | Accessible image alt text (max observed: 84) |
| 5 | `displayOrder` | `integer` | int64 | **Yes** | `null` | Existing | Order within product (`1, 2, ...` or `0, 1, ...`) |
| 6 | `width` | `integer` | int64 | No | `null` | **ADD** | Original pixel width (fallback `1000`) |
| 7 | `height` | `integer` | int64 | No | `null` | **ADD** | Original pixel height (fallback `1250`) |

**Indexes (Unchanged — 3 Indexes):** `product_lookup` (`productId`), `file_unique` (unique `fileId`), `product_image_order` (`productId`, `displayOrder`).

### 3.3 Storage Bucket (`motherwood_media`)

No bucket schema changes required:
- Max file size: `5 MB` (`MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024`; largest product asset is `710 KB`).
- Allowed MIME types: `image/jpeg`, `image/png`, `image/webp` (all 16 assets are `.jpg` or `.png`).
- Prefix & ACL: `prd-` + 24 hex chars, `Permission.read(Role.any())`.
- `next.config.mjs` already allows `https://sgp.cloud.appwrite.io/v1/storage/buckets/**` and `https://cloud.appwrite.io/v1/storage/buckets/**` in both `images.remotePatterns` and public CSP `img-src`.

---

## 4. Description Compatibility & Limit Audit (`varchar(255)` → `varchar(600)`)

Every location in the codebase enforcing the 255-character limit (or truncating near it) that must be updated:

| # | File | Location | Current Code | Required Update |
|---|---|---|---|---|
| 1 | Appwrite Production DB | `products.description` | `varchar(255)` | Widen to `varchar(600)` via `updateVarcharColumn` |
| 2 | [`src/lib/appwrite/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L108-L110) | `buildAppwriteProductPayload()` L108–109 | `if (description.length > 255)` / `"Description must be 255 characters or fewer."` | Change `255` → `600` |
| 3 | [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L897) | Form label L897 | `Description * (max 255)` | Change to `Description * (max 600)` |
| 4 | [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L902) | `<textarea>` L902 | `maxLength={255}` | Change to `maxLength={600}` (and consider `rows={4}`) |
| 5 | [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L195-L196) | `applyOfficialTemplate()` L195–196 | `item.description.length > 255 ? item.description.slice(0, 254)...` | Change `255` → `600`, `254` → `599` |
| 6 | [`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js#L191-L192) | `applyOfficialTemplate()` L191–192 | `shortDescription` truncated at `295` / `294` | Align with `300` / `299` (or provide dedicated short descriptions) |

---

## 5. Required Application Changes (Detailed Blueprint)

### 5.1 Backend Data Access & Validation ([`src/lib/appwrite/products.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js))

1. **Extend `mapAppwriteProductToDto(row, images = [], { includeInternal = false } = {})`:**
   - Default `currency: row.currency || "₹"` so `ProductCard` and `StickyProductBar` never render `undefined`.
   - Map `weightCapacity: row.weightCapacity || ""`, `includes: row.includes || ""`, `finish: row.finish || ""`, `suitableFor: row.suitableFor || ""`.
   - Parse `specs` safely from `row.specs` (defensive `parseJsonArray(row.specs)` validating `{ label, value }` strings; falls back to `[]` on null/malformed JSON so legacy rows never crash).
   - Map internal-only fields (`ageNote`, `specConflicts` parsed as `string[]`) **only** when `includeInternal: true` (admin endpoints), ensuring internal review notes (`specConflicts`, `ageNote`) never leak onto public product pages or public DTOs.
   - In `images` mapping, preserve `width: img.width ?? 1000` and `height: img.height ?? 1250`, plus `src: getPublicMediaUrl(img.fileId)` (or keep `url` + `src` alias cleanly).

2. **Extend `buildAppwriteProductPayload(input, { partial = false } = {})`:**
   - Raise `description` limit from `255` to `600`.
   - Validate optional string fields with exact schema limits:
     - `currency`: trim, max `10` (null if empty)
     - `weightCapacity`: trim, max `100` (null if empty)
     - `includes`: trim, max `255` (null if empty)
     - `finish`: trim, max `150` (null if empty)
     - `suitableFor`: trim, max `150` (null if empty)
     - `ageNote`: trim, max `255` (null if empty)
   - Validate and normalize `specs`:
     - Accept either an `Array<{ label, value }>` or a JSON string; reject invalid JSON or non-array payloads with a `400` validation error; serialize cleanly via `JSON.stringify(...)` (or `null` when empty/omitted).
   - Validate and normalize `specConflicts`:
     - Accept either `string[]` or JSON string; filter/trim non-empty strings; serialize via `JSON.stringify(...)` (or `null` when empty/omitted).
   - Ensure `partial: true` (`PATCH`) only validates and writes fields present in `input` so existing rows with `null` in new columns can be partially updated (e.g. toggling `published`) without breaking.

3. **Add Public Listing Query (`listPublishedProducts`):**
   - Query `products` with `Query.equal("published", true)`, `Query.orderAsc("displayOrder")`, `Query.limit(100)` (plus cursor pagination if ever > 100).
   - Batch-fetch all linked `product_images` via `listImagesForProducts(tablesDB, rowIds)`.
   - Sort each product's images so `imageType === "primary"` comes first, then by `displayOrder` ascending.
   - Return DTOs with `includeInternal: false`.

4. **Fix `addAdminProductImage()` and Add `updateAdminProductImage()`:**
   - **Bug fix on line 719:** Replace `Math.max(0, Math.round(Number(displayOrder) || 1))` with `Number.isFinite(Number(displayOrder)) ? Math.max(0, Math.round(Number(displayOrder))) : 1` so `displayOrder: 0` is not coerced to `1`.
   - Accept optional `width` and `height` (validated positive integers or `null`) and persist them on `product_images`.
   - Add `updateAdminProductImage({ productId, imageRowId, altText, displayOrder, isPrimary })` so admins can edit alt text, reorder images, and switch the primary image without deleting and re-uploading Storage files.

5. **Fix `listImagesForProducts()` Query Selection (line 192–199):**
   - Add `"width"` and `"height"` to `Query.select([...])` once those columns exist in Appwrite (or guard until schema migration completes).

### 5.2 Public Caching & API Routes

1. **[`src/lib/appwrite/cachedPublic.js`](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/cachedPublic.js):**
   - Add `getCachedPublishedProducts()` (`"use cache"`, `cacheTag("products")`, `cacheLife("minutes")`, wrapped in `withReadTimeout`) calling `listPublishedProducts({ throwOnError: true })`.
   - Existing `revalidateTag("products", "max")` calls in `src/app/api/admin/products/**` will automatically invalidate this cache!
2. **[`src/app/api/admin/products/[id]/images/route.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/products/%5Bid%5D/images/route.js):**
   - Extend `POST` to accept optional `width` and `height`.
   - Add `PATCH` handler (with `requireAdmin`, `revalidateTag("products", "max")`) for updating `altText`, `displayOrder`, and `isPrimary` (`imageType`).

### 5.3 Public Website Pages & Components (Preserving Local Fallback)

1. **[`src/app/page.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/page.js):**
   - Replace direct `PRODUCTS` pass-through with a cached server lookup `getCachedPublishedProducts()` inside `<Suspense fallback={<CollectionShowcase products={PRODUCTS} />}>` (matching the existing `InstagramSectionServer` / `BrandSectionsServer` pattern on lines 13–45!).
   - If Appwrite returns `0` published products or throws/times out, fall back safely to `PRODUCTS` from `src/data/products.js` (do **not** remove fallback until Phase 4+ verification confirms live published products).
   - Once Appwrite has published products, merge/prefer Appwrite fields while keeping `PRODUCTS` fallback only when Appwrite is empty or unavailable.

2. **[`src/app/products/[slug]/page.js`](file:///Users/pranavagneesh/motherwood-toys/src/app/products/%5Bslug%5D/page.js):**
   - Update `mergeWithCatalogueFallback(appwriteProduct, catalogueProduct)` so **Appwrite is authoritative** when non-empty:
     - `description`: `appwriteProduct.description || catalogueProduct?.description || appwriteProduct.shortDescription` (fixes current bug where local mock description overrides Appwrite edits!).
     - `specs`: use `appwriteProduct.specs` when non-empty; otherwise build structured specs from Appwrite scalar fields (`code`, `dimensions`, `material`, `weightCapacity`, `includes`, `finish`, `suitableFor`, `ageRecommendation`), falling back to `catalogueProduct?.specs` only when Appwrite has no specs yet.
     - `dimensions`, `material`, `ageRecommendation`, `weightCapacity`, `includes`, `finish`, `suitableFor`: prefer Appwrite value, fallback to `catalogueProduct` only when Appwrite field is null/empty.
     - `images`: use `appwriteProduct.images` (preserving `width` / `height` from `product_images`), fallback to `catalogueProduct?.images` when `appwriteProduct.images.length === 0`.
   - Update `relatedProducts` (line 145) to fetch from `getCachedPublishedProducts()` (falling back to `PRODUCTS` if empty/error).
   - Update `generateStaticParams()` to combine slugs from `PRODUCTS` and published Appwrite products (deduplicated).

3. **[`src/components/CollectionShowcase.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/CollectionShowcase.js):**
   - Current category filter uses hardcoded `matchCodes` (`["MW-KS001", ...]`). Update filter predicate so if a product's `code` is in `matchCodes` **or** (for newly created Appwrite products) matches a category mapping (e.g. `"Swings"` → `"Swings & Movement"`), new Appwrite products appear under their category filter!
   - Replace hardcoded `"Show All 8 Products"` (line 90) with `Show All ${products.length} Products` and consider dynamic/generalized subtitle text.

4. **[`src/components/ProductCard.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/ProductCard.js):**
   - Guard `const primaryImage = product.images?.[0] || null;` and render a graceful placeholder div (matching `page.js` line 171) if `primaryImage?.src` is missing, preventing runtime crashes on imageless drafts/products.
   - Default currency: `{product.currency || "₹"}{Number(product.price || 0).toLocaleString("en-IN")}`.

5. **[`src/components/ProductGallery.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/ProductGallery.js):**
   - Use `key={img.$id || `${img.src}-${idx}`}` (line 30) to avoid duplicate-key errors.
   - Guard missing `width` / `height` (`width={current.width || 1000} height={current.height || 1250}`).

6. **[`src/components/StickyProductBar.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/StickyProductBar.js) & [`src/components/Footer.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/Footer.js):**
   - `StickyProductBar`: default `product.currency || "₹"`.
   - `Footer`: pass published Appwrite products from server layout/wrapper (or retain `PRODUCTS` fallback until Appwrite products are published).

### 5.4 Admin UI ([`src/components/AdminProductsClient.js`](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminProductsClient.js))

1. **Extend `EMPTY_FORM`, `openEditModal`, and `applyOfficialTemplate`:**
   - Add form fields: `weightCapacity`, `includes`, `finish`, `suitableFor`, `ageNote`, `specs` (editable key/value rows or structured table editor + JSON fallback), `specConflicts` (multi-line or editable list for internal notes).
   - Update `applyOfficialTemplate()`:
     - Populate all extended fields (`weightCapacity`, `includes`, `finish`, `suitableFor`, `ageNote`, `specs`, `specConflicts`).
     - Update `description` truncation from `255` → `600`, `shortDescription` from `295` → `300`.
     - Change default `isPublished` from `true` to `false` (safer draft-first workflow aligned with import policy).
2. **Enhance Product Images Modal:**
   - Add inputs for `altText`, `isPrimary` checkbox, and `displayOrder` on upload (matching `WorkshopImagesManager.js`).
   - Add inline edit controls (`altText`, `Set as Primary`, `Move Up / Down` order) backed by `PATCH /api/admin/products/[id]/images`.

---

## 6. Migration Compatibility Checklist

Ensuring Phase 4 import will be 100% lossless and safe:

1. **Pre-Import Orphan Cleanup (Requires Authorization):**
   - Resolve the 1 orphaned `product_images` row (`$id: 6b09881d003b4891f18a`) and orphaned Storage file (`fileId: prd-6ae12841ff62912172e90f98`) before/during migration so `product_images` has zero dangling references.
2. **Business Confirmation on `ageRecommendation` Discrepancy:**
   - Reconcile CSV `age_display_label` (`"4+"`, `"4"`, `"6+"` on `MW-KS001`, `MW-MS001`, `MW-BB001`, `MW-PC001`) vs `src/data/products.js` (`"18+"`, `"18+"`, `"18+"`, `"12+"`). Ensure `ageRecommendation` and the `"Age Recommendation"` entry inside `specs` are consistent with business decision.
3. **Complete Field Preservation (All 8 Products):**
   - `Name`, `slug`, `productcode`, `category`, `price`, `currency` (`"₹"`), `description` (full 207–481 chars, zero truncation), `shortDescription` (up to 300 chars), `material`, `dimensions`, `ageRecommendation`, `weightCapacity`, `includes`, `finish`, `suitableFor`, `ageNote`, `specs` (full JSON array, 4–9 entries per product), `specConflicts` (JSON array), `displayOrder` (from `cataloguePage` 2–9).
4. **Initial Publishing Policy:**
   - Every imported product created with `published: false` and `featured: false`.
5. **All 16 Original Image Assets:**
   - Upload original `.jpg` / `.png` files from `public/images/products/...` to `motherwood_media` without renaming/re-encoding.
   - Preserve exact `altText` (max 84 chars ≤ 200), `width` & `height`, `imageType` (`"primary"` for image 1, `"gallery"` for image 2), and `displayOrder` (`1` for primary, `2` for gallery — avoiding the `0`-coercion trap or fixing line 719 first).

---

## 7. Baseline Verification & Proposed Test Suite

### 7.1 Baseline Automated Tests Observed (Read-Only Run)

Executed `node --env-file=.env.local --test tests/admin-dashboard-loading.test.mjs tests/phase5-3-database.test.mjs tests/phase5-6-database-indexes.test.mjs tests/phase8-2-batch-b-reliability.test.mjs`:
- **28 / 29 passed**, **1 pre-existing failure** unrelated to products (`tests/phase5-3-database.test.mjs:60` — `getWorkshopSeatStats` now returns `totalParticipants`).
- All product-specific tests (`listImagesForProducts`, `resolveProductsMap`, `getPublishedProductBySlug`, `deleteAdminProduct`, `admin-dashboard-loading`) **passed**.

### 7.2 Proposed Phase 3 Test Suite (`tests/phase3-product-schema.test.mjs`)

To be implemented alongside the application code changes in the implementation phase:

| # | Test Case | What It Verifies |
|---|---|---|
| 1 | **Complete product creation & retrieval** | `createAdminProduct` + `getAdminProduct` round-trips all 21 columns (`weightCapacity`, `includes`, `finish`, `suitableFor`, `ageNote`, `specs`, `specConflicts`, `currency`) cleanly using mocked `TablesDB`. |
| 2 | **Description length boundary (up to 600 chars)** | `buildAppwriteProductPayload` accepts 481-char (`MW-KS001`) and 600-char descriptions without truncation, and rejects 601-char descriptions with a clear validation error. |
| 3 | **Specification serialization & retrieval** | `specs` and `specConflicts` accept arrays or JSON strings, validate structure (`{ label, value }`), serialize deterministically, and `mapAppwriteProductToDto` strips internal fields (`specConflicts`, `ageNote`) when `includeInternal: false`. |
| 4 | **Missing optional fields & legacy rows** | Existing/minimal rows with `null`/`undefined` for `material`, `dimensions`, `ageRecommendation`, `weightCapacity`, `includes`, `finish`, `suitableFor`, `specs`, `width`/`height` map cleanly with safe defaults (`currency: "₹"`, `specs: []`, `width: 1000`, `height: 1250`). |
| 5 | **Admin form & image validation** | `AdminProductsClient` form source check confirms `maxLength={600}`, extended field inputs, `isPublished: false` template default, and `addAdminProductImage` preserves `displayOrder: 0` without coercing to `1` and validates `width`/`height`. |
| 6 | **Product detail & card rendering safety** | `mergeWithCatalogueFallback` prefers Appwrite `description` and `specs` over local mock fallback when present, and `ProductCard` / `ProductGallery` handle products with `0` images or missing dimensions without throwing. |
| 7 | **Backward compatibility & published filter** | `listPublishedProducts` enforces `Query.equal("published", true)` and `Query.orderAsc("displayOrder")`, and partial `PATCH` updates on legacy rows succeed without requiring new optional columns. |

---

## 8. Remaining Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| 1 | **Orphaned production `product_images` row & `prd-*` file** | Skewed image counts in `/admin` (`1` image for `0` products); dangling reference | Clean up `6b09881d003b4891f18a` and `prd-6ae12841ff62912172e90f98` before import |
| 2 | **CSV vs `src/data/products.js` `ageRecommendation` mismatch** | Importing unconfirmed `"4+"`/`"6+"` vs `"18+"`/`"12+"` could display wrong age badge or contradict `specs` | Get explicit sign-off from business before Phase 4 import |
| 3 | **Backup & staging scripts schema parity** | [`scripts/recreate-staging-schema.mjs`](file:///Users/pranavagneesh/motherwood-toys/scripts/recreate-staging-schema.mjs) reads `reports/production-schema-export.json`; after altering production schema, stale export would miss new columns | Re-export `reports/production-schema-export.json` (and update staging) immediately after production schema migration |
| 4 | **`addAdminProductImage` `displayOrder: 0` coercion** | Passing `0` currently stores `1`, creating collisions or unexpected ordering | Fix falsy `|| 1` check in `src/lib/appwrite/products.js` line 719 before import |
| 5 | **Malformed JSON in `specs` / `specConflicts` if edited directly in Appwrite Console** | Could break `JSON.parse` on read | Wrap `JSON.parse` in `try/catch` returning `[]` + log warning in `mapAppwriteProductToDto` |
| 6 | **Removing fallback too early** | Since newly imported products start with `published: false`, removing local fallback before publishing would empty the storefront | Keep `PRODUCTS` fallback active until all 8 products are verified and explicitly published in Appwrite |

---

## 9. Changes Requiring Explicit Production Authorization

**None of the following have been executed. All require explicit authorization before proceeding:**

### A. Production Appwrite Schema Changes (`motherwood_database`)
1. **Modify column `products.description`:** Widen from `varchar(255)` → `varchar(600)` (`required: false`).
2. **Add 8 columns to `products`:** `currency` (`varchar(10)`), `weightCapacity` (`varchar(100)`), `includes` (`varchar(255)`), `finish` (`varchar(150)`), `suitableFor` (`varchar(150)`), `ageNote` (`varchar(255)`), `specs` (`text`), `specConflicts` (`text`) — all optional (`required: false`).
3. **Add 2 columns to `product_images`:** `width` (`integer`), `height` (`integer`) — both optional (`required: false`).
4. **Refresh `reports/production-schema-export.json`** (and replicate schema update to staging `motherwood-database-staging`).

### B. Production Data & Storage Operations
5. **Orphan Cleanup:** Delete orphaned row `6b09881d003b4891f18a` in `product_images` and orphaned file `prd-6ae12841ff62912172e90f98` in `motherwood_media` (confirm no active enquiry or external reference depends on it).
6. **Product Import:** Insert 8 product rows into `products` with `published: false`, `featured: false`.
7. **Image Migration:** Upload 16 image files to `motherwood_media` and create 16 linked rows in `product_images`.
8. **Product Publishing:** Manually flip `published: true` (and `featured` as desired) after storefront & admin verification.

### C. Application Code & Deployment (Next Phase)
9. Implement the code and test updates outlined in **Sections 4, 5, and 7.2** (while keeping `src/data/products.js` fallback intact).
10. Commit, push to `origin/main`, and deploy to Vercel Production.

