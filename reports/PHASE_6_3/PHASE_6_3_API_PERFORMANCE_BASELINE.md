# Phase 6.3: API Performance Baseline
## MotherWood Toys | Pre-Optimization Backend Latency & Cache Baseline

**Date:** 2026-11-29  
**Environment:** Local production server (`npx next start -p 3099`), sequential `GET` probes (`1` cold/initial + `15` warm runs per endpoint).  
*(Note: Sequential local measurements isolate origin/cache behavior without network RTT; they are not concurrency load tests. Authenticated admin endpoints were not probed against production/staging due to credential isolation; unauthenticated `401` baseline is recorded instead.)*

---

## 1. Baseline Sequential API Latency (`n = 1` Cold + `n = 15` Warm)

| Endpoint | Status | Cold (ms) | Warm P50 (ms) | Warm P95 (ms) | Warm Avg (ms) | Payload | `Cache-Control` | `X-Request-ID` |
|---|---:|---:|---:|---:|---:|---:|---|---|
| `/api/settings` | 200 | 90.82 | 2.93 | 4.70 | 3.11 | 1,837 B | `public, max-age=0, s-maxage=60, stale-while-revalidate=300` | No |
| `/api/instagram` | 200 | 8.03 | 1.70 | 2.25 | 1.67 | 22 B | `public, max-age=0, s-maxage=60, stale-while-revalidate=300` | No |
| `/api/workshops` | 200 | 328.80 | 1.81 | 2.48 | 1.87 | 26 B | `public, max-age=0, s-maxage=30, stale-while-revalidate=30` | No |
| `/api/workshops/nonexistent-slug-probe` | 404 | 246.11 | **107.64** | **219.87** | **118.49** | 42 B | **None** | No |
| `/api/health/appwrite` | 200 | 242.61 | 2.38 | 4.56 | 2.51 | 32 B | `public, max-age=0, s-maxage=15` | No |
| `/api/admin/overview` (unauth) | 401 | 5.04 | 1.34 | 2.58 | 1.44 | 47 B | `private, no-store` | Yes |
| `/api/admin/enquiries` (unauth) | 401 | 3.32 | 1.43 | 1.84 | 1.41 | 47 B | `private, no-store` | Yes |

---

## 2. Key Baseline Observations

1. **Uncached `/api/workshops/[id]` Outlier:** While cached public endpoints respond in `1.70–2.93 ms` P50 when warm, `/api/workshops/[id]` hits Appwrite Cloud (`sgp.cloud.appwrite.io`) on every request (`107.64 ms` warm P50, `219.87 ms` P95).
2. **Observability Gap:** Public API routes (`/api/settings`, `/api/instagram`, `/api/workshops`, `/api/workshops/[id]`, `/api/health/appwrite`) emit no `X-Request-ID` header and no `durationMs` structured logs.
3. **Measurement Limitations:**
   - Authenticated admin endpoint latencies (e.g. `GET /api/admin/overview` `200`, `GET /api/admin/enquiries` `200`) are unavailable without staging admin session credentials.
   - Internal Appwrite/Redis sub-operation timings were not yet instrumented at baseline.

