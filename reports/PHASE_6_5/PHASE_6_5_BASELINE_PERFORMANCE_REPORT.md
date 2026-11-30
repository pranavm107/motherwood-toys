# Phase 6.5: Baseline Performance Report
## MotherWood Toys | Local Staging-Connected Server Baseline (Stage B)

**Date:** 2026-11-29  
**Environment:** Local `npx next start -p 3100` connected exclusively to `motherwood-toys-staging` (`motherwood-database-staging`, `motherwood_media_staging`, Redis unset).  
*(Note: Sequential `1` cold + `20` warm `GET` requests per route; isolates local Next.js + remote Appwrite staging latency without Vercel Edge CDN.)*

| Route | Cold (Status / ms) | Warm P50 (ms) | Warm P95 (ms) | Warm P99 (ms) | Warm Avg (ms) | Error Rate |
|---|---|---:|---:|---:|---:|---:|
| `/` | `200` / 418.91 | 14.00 | 18.19 | 18.19 | 14.55 | 0% |
| `/products/koala-swing` | `200` / 13.51 | 2.50 | 3.29 | 3.29 | 2.62 | 0% |
| `/api/settings` | `200` / 9.93 | 1.53 | 2.92 | 2.92 | 1.76 | 0% |
| `/api/instagram` | `200` / 4.23 | 1.26 | 1.87 | 1.87 | 1.36 | 0% |
| `/api/workshops` | `200` / 29.84 | 1.51 | 2.19 | 2.19 | 1.64 | 0% |
| `/api/workshops/nonexistent-slug` | `404` / 124.81 | 1.69 | 2.65 | 2.65 | 1.82 | 0% |
| `/api/health/appwrite` | `200` / 133.52 | 1.32 | 2.39 | 2.39 | 1.48 | 0% |

