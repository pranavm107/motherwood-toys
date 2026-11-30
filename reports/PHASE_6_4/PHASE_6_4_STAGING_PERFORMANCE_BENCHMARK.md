# Phase 6.4: Staging Performance Benchmark
## MotherWood Toys | Controlled Sequential Database & Storage Benchmark

**Audit Date:** 2026-11-29  
**Verified Target:** `motherwood-toys-staging` / `motherwood-database-staging` / `motherwood_media_staging`  
*(Note: Sequential benchmarks only; not concurrency tests. All 100 synthetic rows and 1 synthetic 10 KB file were deleted after testing, restoring staging to 3 records and 2 files.)*

---

## 1. Staging Database Benchmark (`products` table, 100 synthetic rows)

| Operation | Sample Size (`n`) | Avg (ms) | P50 (ms) | P95 (ms) | Failures / Timeouts |
|---|---:|---:|---:|---:|---:|
| `createRow` (synthetic seed) | 100 | 161.34 | 140.77 | 249.73 | 0 / 0 |
| `getRow` (single record) | 5 | 117.12 | 117.74 | 131.13 | 0 / 0 |
| `listRows` (`offset=0, limit=10`) | 5 | 113.78 | 109.42 | 127.59 | 0 / 0 |
| `listRows` (`offset=40, limit=10`) | 5 | 137.31 | 109.71 | 231.57 | 0 / 0 |
| `listRows` (`offset=90, limit=10`) | 5 | 126.13 | 129.32 | 135.38 | 0 / 0 |
| `listRows` indexed (`published=true, displayOrder asc`) | 5 | 121.47 | 109.53 | 165.33 | 0 / 0 |
| `updateRow` | 5 | 162.30 | 140.40 | 255.32 | 0 / 0 |
| `deleteRow` (cleanup) | 100 | 241.73 | 235.23 | 289.53 | 0 / 0 |

---

## 2. Staging Storage Benchmark (`motherwood_media_staging`)

| Operation | File / Size | Status | Latency (ms) |
|---|---|---:|---:|
| Anonymous `GET /view` (private `ref-*` file) | 63,837 B | `401` | 104.30 |
| Anonymous `GET /view` (public `prd-*` file) | — | `401` (`fileSecurity: false`) | 222.45 |
| Server SDK `getFile` (private `ref-*` metadata) | — | `200` | 93.02 |
| Server SDK `getFileDownload` (private `ref-*` bytes) | 63,837 B | `200` | 301.48 |
| `createFile` (10 KB synthetic PNG) | 10,248 B | `201` | 433.26 |
| `deleteFile` (cleanup) | 10,248 B | `204` | 308.33 |

