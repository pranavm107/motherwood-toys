# Phase 6.4: Query Performance Report
## MotherWood Toys | Appwrite TablesDB Read/Write Audit

**Audit Date:** 2026-11-29  
**Source Inspected:** `src/lib/appwrite/*.js` (`node-appwrite@32.3.0`)

---

## 1. TablesDB Operation Audit

- **Public Reads (Cached in Phase 6.3):**
  - `getCachedPublishedProductBySlug()`, `getCachedPublicInstagramPosts()`, `getCachedPublicWorkshops()`, `getCachedPublicWorkshopBySlug()`, `getCachedPublicSettings()` all use Next.js `"use cache"` with `withReadTimeout(..., 8000ms)` and `throwOnError: true`.
  - `checkAppwriteHealth()` now uses `Query.limit(1)` (1 row per miss, 15s/5s in-memory cache).
- **Admin Reads & Fan-Out:**
  - `getDashboardOverview()` (`products.js:210-285`): 6 parallel calls (`5 listRows + 1 storage.listFiles`).
  - `getEnquirySummaryCounts()` (`enquiries.js:190-272`): 5 parallel `Query.limit(1)` `total: true` calls (skipped on pagination/filter/search when `includeSummary=false`).
  - `listAdminProducts()` (`products.js:287-439`): Upgraded in Phase 6.3 to server-side `offset`/`limit` pagination (no 100-row truncation) + batch `listImagesForProducts()`.
- **Batching & N+1 Prevention:**
  - `listImagesForProducts()`, `getWorkshopSeatStats()`, and `resolveProductsMap()` all batch IDs in chunks of 100 (`Query.equal(..., idChunk)`) with cursor pagination, avoiding N+1 queries.
- **Transactional Writes:**
  - `createPublicWorkshopRegistration()` and `updateAdminRegistrationStatus()` (`workshops.js`) use Appwrite `tablesDB.createTransaction()` + `updateTransaction({ commit: true })` for atomic seat capacity updates.
- **Timeout Limitation:** `withReadTimeout()` (`readTimeout.js`) uses `Promise.race()` without `AbortSignal` because `node-appwrite@32.3.0` does not expose `AbortSignal` cancellation.

