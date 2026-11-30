# Phase 5: Database Query Optimization Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Read-only audit of all 8 Appwrite tables, query patterns, pagination, and Phase 4 carried-forward findings (`P4-02`, `P4-03`, `P4-05`).

---

## 1. Eight-Table Query Audit

| Table | Primary Queries | Bounded? | Findings |
|---|---|---|---|
| `products` | `listAdminProducts` (`limit(100)` + JS search), `getPublishedProductBySlug` (`slug`, `published`, `limit(1)`), `getDashboardOverview` | Partial (`limit(100)`) | Admin search misses rows >100; `resolveProductsMap` in `enquiries.js` fetches `limit(100)` instead of `Query.equal("$id", uniqueIds)`. |
| `product_images` | `listImagesForProducts` (`orderAsc("displayOrder")`, `limit(100)`) | **No** (fetches whole table up to 100) | **P4-02:** Must filter with `Query.equal("productId", productIds)` (verified). |
| `enquiries` | `listAdminEnquiries` (server pagination when no search; `limit(100)` + JS filter when searching), `getEnquirySummaryCounts` (5 queries) | Partial | **P4-03:** JS search misses rows >100; 5 status queries per load (verified). |
| `workshops` | `listPublicWorkshops` (`published=true`, `orderAsc("eventDate")`, `limit(50)`), `getPublicWorkshopBySlug`, `listAdminWorkshops` (`limit(100)`) | Yes | `listPublicWorkshops` uncached (see Caching Strategy). |
| `workshop_registrations` | `getWorkshopSeatStats` (`limit(500)` + JS filter), `createPublicWorkshopRegistration` (atomic TX + idempotency), `listAdminWorkshopRegistrations` | **No** (in `getWorkshopSeatStats`) | **P4-02:** Must filter `Query.equal("workshopId", workshopIds)` and prefer `workshop.seatsBooked` when present; preserve atomic TX. |
| `instagram_posts` | `listPublicInstagramPosts` (`published=true`, `orderAsc("displayOrder")`, `limit(24)`), `listAdminInstagramPosts` (`limit(100)`), `isFileReferencedElsewhere` | Yes | Public query uncached. |
| `site_settings` | `getAllSettings` (`limit(100)`) | Yes | `getCachedPublicSettings` caches it, but `/api/settings` bypasses cache and calls `getPublicSettings()`. |
| `enquiry_notes` | `listEnquiryNotes` (`Query.equal("enquiryId", enquiryId)`, `orderAsc("$createdAt")`, `limit(100)`) | Yes | Properly scoped and bounded. |

---

## 2. P4-05 Index Verification Status

- Because `APPWRITE_API_KEY` lacks `tables.read` scope (`401 missing scopes`), existing indexes **could not be inspected programmatically** (requires manual Appwrite Console check).
- **Recommended Indexes (Justified by Observed `Query.*` Patterns):**
  - `products`: `(published, slug)`, `(published, displayOrder)`, `(category, published, $createdAt)`
  - `product_images`: `(productId, displayOrder)`
  - `enquiries`: `(status, $createdAt)`, `(enquiryType, status, $createdAt)`
  - `enquiry_notes`: `(enquiryId, $createdAt)`
  - `workshops`: `(published, eventDate)`, `(published, slug)`
  - `workshop_registrations`: `(workshopId, status)`
  - `instagram_posts`: `(published, displayOrder)`, `(imageFileId)`

