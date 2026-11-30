# Phase 6.4: Pagination and Large-Dataset Report
## MotherWood Toys | Synthetic Staging Pagination & Scaling Analysis

**Audit Date:** 2026-11-29  
**Environment Tested:** `motherwood-toys-staging` / `motherwood-database-staging`

---

## 1. Staging Pagination Benchmark (100 Synthetic `products` Rows, Sequential)

| Operation | Sample Size (`n`) | Avg (ms) | P50 (ms) | P95 (ms) |
|---|---:|---:|---:|---:|
| `listRows` (`offset=0, limit=10, total: true`) | 5 | 113.78 | 109.42 | 127.59 |
| `listRows` (`offset=40, limit=10, total: true`) | 5 | 137.31 | 109.71 | 231.57 |
| `listRows` (`offset=90, limit=10, total: true`) | 5 | 126.13 | 129.32 | 135.38 |
| `listRows` indexed (`published=true`, `displayOrder asc`, `limit=10`) | 5 | 121.47 | 109.53 | 165.33 |

---

## 2. Large-Dataset Scaling Analysis & Quota Limitations
- **1,000 / 10,000 / 50,000-Row Staging Tests:** Not executed because Appwrite Cloud account quotas are `UNVERIFIED` (avoiding quota exhaustion on an unverified tier).
- **Current Application Behavior:**
  - `listAdminProducts()` and `listAdminEnquiries()` use `offset`/`limit` for unfiltered pagination and a bounded `10 x 100` (1,000-row) cursor scan for free-text search.
  - At >10,000–50,000 rows, deep `offset` pagination degrades linearly and 1,000-row search scans will miss older matches unless `fulltext` indexes + `Query.search` are introduced.

