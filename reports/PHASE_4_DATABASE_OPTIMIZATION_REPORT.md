# MotherWood Toys: Phase 4 Database Optimization Report

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Read-only analysis of Appwrite query patterns, pagination, race conditions, and recommended indexes in `src/lib/appwrite/*.js`.

---

## 1. Query Efficiency & Scalability Findings

| ID | Finding | Severity | Affected File(s) | Details & Recommendation |
|---|---|---|---|---|
| **P4-02** | Over-fetching in `listImagesForProducts` and `getWorkshopSeatStats` | **Low** | `src/lib/appwrite/products.js`, `src/lib/appwrite/workshops.js` | `listImagesForProducts()` fetches up to 100 rows from `product_images` and filters by `productIds` in JS instead of `Query.equal("productId", productIds)`. `getWorkshopSeatStats()` fetches up to 500 `workshop_registrations` rows instead of filtering by `workshopIds` (or using `seatsBooked` when available). |
| **P4-03** | Admin search limited to first 100 rows & 5 parallel count queries | **Low** | `src/lib/appwrite/enquiries.js` | When `search` is non-empty, `listAdminEnquiries()` fetches `Query.limit(100)` and filters in JS; `getEnquirySummaryCounts()` issues 5 `listRows` queries per request. |
| **P4-04** | Uncached public DB reads on workshops, Instagram, and product pages | **Low** | `src/lib/appwrite/workshops.js`, `instagram.js`, `products.js` | Unlike `cachedSettings.js` (which uses `use cache` + `cacheTag`), public `listPublicWorkshops()`, `listPublicInstagramPosts()`, and `getPublishedProductBySlug()` query Appwrite directly on each request. |

### Verified Strengths
- **Atomic Seat Reservation:** `createPublicWorkshopRegistration()` and `updateAdminRegistrationStatus()` use Appwrite `TablesDB` transactions (`createTransaction`, `incrementRowColumn` with `max: capacity`, `decrementRowColumn` with `min: 0`) and deterministic `idempotencyKey` row IDs to prevent overselling and race conditions.
- **Deletion Cleanup:** `deleteAdminProduct()`, `deleteAdminWorkshop()`, and `deleteAdminInstagramPost()` clean up child rows and associated storage files (checking `isFileReferencedElsewhere` for Instagram).

---

## 2. Recommended Appwrite Indexes (Based on Actual Queries)

*(No indexes were created or modified during this read-only audit.)*

| Table | Recommended Index Columns | Query Pattern Supported |
|---|---|---|
| `products` | `(published, displayOrder)` | Public catalogue listing |
| `products` | `(published, slug)` | `getPublishedProductBySlug()` |
| `products` | `(category, published, $createdAt)` | `listAdminProducts()` category/status filter |
| `product_images` | `(productId, displayOrder)` | `listImagesForProducts()` |
| `enquiries` | `(status, $createdAt)` & `(enquiryType, status, $createdAt)` | `listAdminEnquiries()` & `getEnquirySummaryCounts()` |
| `enquiry_notes` | `(enquiryId, $createdAt)` | `listEnquiryNotes()` |
| `workshops` | `(published, eventDate)` & `(published, slug)` | `listPublicWorkshops()` & `getPublicWorkshopBySlug()` |
| `workshop_registrations` | `(workshopId, status)` | `getWorkshopSeatStats()` & `listAdminWorkshopRegistrations()` |
| `instagram_posts` | `(published, displayOrder)` & `(imageFileId)` | `listPublicInstagramPosts()` & `isFileReferencedElsewhere()` |

