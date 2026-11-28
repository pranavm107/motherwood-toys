# Phase 5 Stage 5.3: Database Performance Comparison

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Environment:** Isolated mock `TablesDB` unit benchmarks (`tests/phase5-3-database.test.mjs`)

---

## Query Efficiency Comparison (Before vs. After)

| Operation | Before (Queries & Rows Retrieved) | After (Queries & Rows Retrieved) |
|---|---|---|
| `listImagesForProducts(db, [])` | `0` calls (guarded) | `0` calls |
| `listImagesForProducts(db, ["p1"])` (e.g. 3 images in 50-image table) | `1` call, **up to 100 rows** (whole table) | `1` call, **only matching `3` rows** (`Query.equal("productId", ["p1"])`) |
| `getWorkshopSeatStats(db, [])` | `0` calls (guarded) | `0` calls |
| `getWorkshopSeatStats(db, ["w1"])` (e.g. 10 regs in 400-reg table) | `1` call, **up to 500 rows** (whole table) | `1` call, **only matching `10` rows** (`Query.equal("workshopId", ["w1"])`) |
| `resolveProductsMap(db, ["p1"])` (in 50-product table) | `1` call, **up to 100 rows** (whole table) | `1` call, **only `1` matching row** (`Query.equal("$id", ["p1"])`) |
| `listAdminEnquiries({ search })` (140-row dataset, match at row 130) | `1` call, **misses all matches past row 100** | `2` cursor-paginated calls (bounded max 10 pages / 1,000 rows), **finds all 20 matches** |
| `getEnquirySummaryCounts(db)` | `5` parallel `limit(1)` queries | `5` parallel `limit(1)` queries (preserved for exact counts) |
| `listAdminWorkshops()` | `2` parallel (`Promise.all`) + `1` sequential broad `limit(500)` | `2` parallel (`Promise.all`) + `1` sequential selective `Query.equal("workshopId", pagedIds)` (`0` if empty) |

---

## Known Limitations
- Live production Appwrite row-count and latency deltas were not measured directly because the current production dataset has only 1 product, 1 product image, and 0 enquiries/registrations.
- `listAdminEnquiries()` search scans up to 1,000 rows (`10` pages of `100`) to remain bounded; full-dataset search beyond 1,000 rows would require Appwrite `fulltext` indexes + `Query.search`.

