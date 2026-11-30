# Phase 6.3: Before-and-After Comparison
## MotherWood Toys | Sequential Local API Benchmark Comparison

**Date:** 2026-11-29  
**Environment:** Local `next start -p 3099`, `1` cold/initial + `15` warm sequential `GET` requests per endpoint.  
*(Note: Sequential benchmarks isolate origin/cache behavior; they are not concurrency load tests. Authenticated admin `200` latencies remain unmeasured without staging session credentials.)*

---

## 1. Before-and-After Latency & Cache Comparison

| Endpoint | Before Cold | After Cold | Before Warm P50 / P95 | After Warm P50 / P95 | Delta (Warm P50 / P95) |
|---|---:|---:|---:|---:|---|
| `/api/settings` (`200`) | 90.82 ms | 51.52 ms | 2.93 / 4.70 ms | 2.71 / 4.42 ms | -0.22 ms / -0.28 ms |
| `/api/instagram` (`200`) | 8.03 ms | 5.18 ms | 1.70 / 2.25 ms | 1.57 / 2.13 ms | -0.13 ms / -0.12 ms |
| `/api/workshops` (`200`) | 328.80 ms | 298.66 ms | 1.81 / 2.48 ms | 2.39 / 3.72 ms | +0.58 ms / +1.24 ms (local noise) |
| **`/api/workshops/[id]` (`404` probe)** | **246.11 ms** | **172.42 ms** | **107.64 / 219.87 ms** | **1.66 / 3.37 ms** | **-98.5% / -98.5%** |
| `/api/health/appwrite` (`200`) | 242.61 ms | 137.06 ms | 2.38 / 4.56 ms | 1.36 / 1.98 ms | -42.9% / -56.6% |
| `/api/admin/overview` (`401` unauth) | 5.04 ms | 3.70 ms | 1.34 / 2.58 ms | 1.52 / 3.57 ms | +0.18 ms / +0.99 ms |
| `/api/admin/enquiries` (`401` unauth) | 3.32 ms | 3.41 ms | 1.43 / 1.84 ms | 1.47 / 1.77 ms | +0.04 ms / -0.07 ms |

## 2. Structural & Query Deltas

| Metric | Before | After |
|---|---|---|
| Health check returned rows per miss | Up to 25 (`queries: []`) | **1** (`Query.limit(1)`) |
| `listAdminProducts()` max rows before truncation | 100 (`Query.limit(100)`) | **Unbounded via server-side offset** (search: 1,000-row bounded scan) |
| `getAppwriteServer()` client instantiations | 1 bundle per call | **1 module-level singleton** per warm instance |
| `getCachedPublicSettings()` transient error caching | Cached defaults for `"minutes"` | **Throws on error**; callers fall back safely |
| API routes with `X-Request-ID` | 9 / 30 | **11 / 30** (`+ /api/workshops/[id]`, `/api/health/appwrite`) |
| API error / timeout rate (sequential probes) | 0% | **0%** |

