# MotherWood Toys — Phase 5 Stage 5.6 Database Index Completion Plan

**Project:** MotherWood Toys  
**Appwrite Endpoint:** `https://sgp.cloud.appwrite.io/v1`  
**Database ID:** `motherwood_database`  
**Branch:** `main`  
**Current Production Code Commit:** `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`  
**Plan Date:** 29 November 2026  
**Status:** **CLOSED / EXECUTED** — All 4 required indexes created manually in Appwrite Console and verified as **Available** via owner-supplied screenshots (optional 3 indexes deferred).

---

## 1. Existing Verified Indexes (Do Not Recreate)

Confirmed **Available** in supplied Appwrite Console screenshots:

| Table | Index Key | Attributes | Status |
|---|---|---|---|
| `product_images` | `product_image_order` | `productId`, `displayOrder` | Available |
| `workshops` | `workshop_published_date` | `published`, `eventDate` | Available |
| `instagram_posts` | `instagram_published_order` | `published`, `displayOrder` | Available |
| `site_settings` | `setting_key_unique` | `settingKey` | Available |

---

## 2. Required Missing Indexes (4)

| # | Table | Index Name | Type | Attributes & Sort Direction | Source-Code Query Reference |
|---|---|---|---|---|---|
| 1 | `products` | `idx_products_slug_pub` | `key` | `slug` (`ASC`), `published` (`ASC`) | [products.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L380-L392) (`getPublishedProductBySlug`) |
| 2 | `enquiries` | `idx_enq_status_created` | `key` | `status` (`ASC`), `$createdAt` (`DESC`) | [enquiries.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiries.js#L208-L230) (`getEnquirySummaryCounts`) & [enquiries.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiries.js#L290-L325) (`listAdminEnquiries`) |
| 3 | `workshop_registrations` | `idx_wreg_ws_status` | `key` | `workshopId` (`ASC`), `status` (`ASC`) | [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js#L176-L182) (`getWorkshopSeatStats`) & [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js#L726-L734) (`listAdminWorkshopRegistrations`) |
| 4 | `enquiry_notes` | `idx_notes_enq_created` | `key` | `enquiryId` (`ASC`), `$createdAt` (`ASC`) | [enquiryNotes.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiryNotes.js#L79-L84) (`listEnquiryNotes`) |

---

## 3. Optional Recommended Indexes (3)

| # | Table | Index Name | Type | Attributes & Sort Direction | Justification & Priority |
|---|---|---|---|---|---|
| 1 | `products` | `idx_products_pub_cat` | `key` | `published` (`ASC`), `category` (`ASC`) | Supports `listAdminProducts()` (`lines 299–307`) category/status filtering; optional while catalog < 100 rows |
| 2 | `enquiries` | `idx_enq_type_status` | `key` | `enquiryType` (`ASC`), `status` (`ASC`) | Supports combined `enquiryType` + `status` admin filter (`lines 291–295`); recommended as enquiry volume grows |
| 3 | `workshops` | `idx_ws_slug_pub` | `key` | `slug` (`ASC`), `published` (`ASC`) | Supports `getPublicWorkshopBySlug()` (`lines 482–486`); optional while workshop count is small |

---

## 4. Attribute Compatibility & Index-Size Verification

- **`products.slug` & `published`:** `slug` is bounded to `<= 150` chars (`slugify()`), `published` is boolean. Compatible with Appwrite `key` index (well within InnoDB 767/3072-byte key prefix limits).
- **`enquiries.status` & `$createdAt`:** `status` is a short enum string (`NEW`, `CONTACTED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`), `$createdAt` is an Appwrite system datetime. `$createdAt DESC` matches `listAdminEnquiries()`'s default `sort = "newest"`.
- **`workshop_registrations.workshopId` & `status`:** `workshopId` is a `<= 36`-char ID string and `status` is a short enum (`CONFIRMED`, `CANCELLED`). Placing `workshopId` first also accelerates single-attribute `workshopId` lookups in `getWorkshopSeatStats()`.
- **`enquiry_notes.enquiryId` & `$createdAt`:** `enquiryId` is a `<= 36`-char ID string; `$createdAt ASC` matches `Query.orderAsc("$createdAt")` in `listEnquiryNotes()`.
- **Compatibility Warning:** Do **not** index `message`, `description`, `shortDescription`, or unbounded text fields. Keep existing `idx_*` creation one table at a time and wait for `Available` status before moving to the next.

---

## 5. Exact Manual Appwrite Console Creation Instructions

Path for all steps: **Appwrite Console → MotherWood Toys (`sgp`) → Databases → `motherwood_database` → `[Table]` → Indexes → Create index**.

1. **Table `products`:**
   - Index Key: `idx_products_slug_pub` | Type: `key`
   - Attributes: `1) slug (ASC)`, `2) published (ASC)`
   - Reason: Eliminates table scans on `/products/[slug]`.
2. **Table `enquiries`:**
   - Index Key: `idx_enq_status_created` | Type: `key`
   - Attributes: `1) status (ASC)`, `2) $createdAt (DESC)`
   - Reason: Accelerates admin summary counts and newest-first filtered enquiry pagination.
3. **Table `workshop_registrations`:**
   - Index Key: `idx_wreg_ws_status` | Type: `key`
   - Attributes: `1) workshopId (ASC)`, `2) status (ASC)`
   - Reason: Accelerates `getWorkshopSeatStats()` and admin registration status filtering.
4. **Table `enquiry_notes`:**
   - Index Key: `idx_notes_enq_created` | Type: `key`
   - Attributes: `1) enquiryId (ASC)`, `2) $createdAt (ASC)`
   - Reason: Accelerates chronological note retrieval per enquiry.
5. *(Optional)* Repeat for `idx_products_pub_cat` (`products`: `published ASC`, `category ASC`), `idx_enq_type_status` (`enquiries`: `enquiryType ASC`, `status ASC`), and `idx_ws_slug_pub` (`workshops`: `slug ASC`, `published ASC`).

---

## 6. Risks & Rollback Considerations

- **Online Build:** Appwrite builds indexes asynchronously; on small-to-medium tables, impact is minimal, though creating one index at a time avoids concurrent write contention.
- **Write Overhead:** Minimal for the 4 required `key` indexes (`products`, `enquiries`, `workshop_registrations`, `enquiry_notes`).
- **Rollback:** If any index enters `Failed` status or degrades writes, delete **only** the newly created `idx_*` index from the table's **Indexes** tab; never delete pre-existing indexes (`product_image_order`, `workshop_published_date`, `instagram_published_order`, `setting_key_unique`).

---

## 7. Final Verification Checklist

- [x] `products.idx_products_slug_pub` status is **Available** *(screenshot-verified)*
- [x] `enquiries.idx_enq_status_created` status is **Available** *(screenshot-verified)*
- [x] `workshop_registrations.idx_wreg_ws_status` status is **Available** *(screenshot-verified)*
- [x] `enquiry_notes.idx_notes_enq_created` status is **Available** *(screenshot-verified)*
- [x] Existing 4 verified indexes remain untouched and **Available** *(screenshot-verified)*
- [ ] Optional indexes (`idx_products_pub_cat`, `idx_enq_type_status`, `idx_ws_slug_pub`) — **Deferred**
- [x] Public smoke check (`/` and `/products/koala-swing`) returns HTTP `200`

