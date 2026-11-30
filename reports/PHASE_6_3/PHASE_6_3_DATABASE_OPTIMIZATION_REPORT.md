# Phase 6.3: Database Optimization Report
## MotherWood Toys | Appwrite TablesDB Query, Limit, Pagination & Index Review

**Date:** 2026-11-29  
**Schema Baseline:** 8 tables, 61 columns, 28 indexes (`reports/production-schema-export.json`, unmodified).

---

## 1. Implemented Database Optimizations

1. **`checkAppwriteHealth()` (`src/lib/appwrite/health.js:44-49`):**
   - **Before:** `tablesDB.listRows({ ..., queries: [], total: false })` fetched up to 25 product rows per health check miss.
   - **After:** Added `Query.limit(1)` so only 1 row is read per health check miss (reducing Appwrite row-read consumption by up to 96%).
2. **`listAdminProducts()` (`src/lib/appwrite/products.js:287-439`):**
   - **Before:** Hardcoded `Query.limit(100)` and paginated in JS memory, silently truncating any catalogue beyond 100 products.
   - **After:** Uses true server-side `Query.limit(safeLimit)` + `Query.offset(offset)` with `total: true` and out-of-range page clamping when `!term`. When free-text `term` is active, uses bounded cursor pagination (`SCAN_BATCH = 100`, `MAX_SCAN_PAGES = 10`, up to 1,000 rows) matching `listAdminEnquiries()`.
3. **`getAppwriteServer()` (`src/lib/appwrite/server.js:1-35`):**
   - **Before:** Instantiated new `Client`, `TablesDB`, `Storage`, and `Users` objects on every call.
   - **After:** Reuses a module-level client bundle keyed by `${endpoint}|${projectId}|${apiKey}` (stateless HTTP/undici handles).

---

## 2. Pagination & Index Recommendations (No Production Schema Changes Made)

- **Offset Pagination Scaling Note:** Both `listAdminProducts()` and `listAdminEnquiries()` use offset pagination for non-search admin browsing. For small-to-medium admin tables (<10,000 rows) this is fast and deterministic (`Query.orderDesc("$createdAt")`), though deep offsets at >50,000 rows would warrant cursor-based admin pagination.
- **Search Index Recommendation:** `listAdminEnquiries()` and `listAdminProducts()` scan up to 1,000 rows for substring search because Appwrite `Query.search` requires `fulltext` indexes. If `enquiries` or `products` grows beyond 1,000 rows, adding Appwrite `fulltext` indexes in a future schema-migration phase is recommended.
- **Existing 28 Indexes:** Verified aligned with current `Query.equal` and `Query.order*` access patterns across all 8 tables.

