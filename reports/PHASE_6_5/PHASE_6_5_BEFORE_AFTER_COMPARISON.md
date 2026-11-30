# Phase 6.5: Before-and-After Comparison
## MotherWood Toys | Baseline vs. Concurrent Staging Behavior

**Date:** 2026-11-29

| Workload Condition | Test Type | P50 Latency (ms) | P95 Latency (ms) | Error Rate | Scope & Notes |
|---|---|---:|---:|---:|---|
| Phase 6.3 Local Sequential Baseline (Cached Public APIs) | Sequential (`n=15`) | 1.36–2.71 | 1.98–4.42 | 0% | Local Next.js only |
| Phase 6.5 Stage B Local->Staging Sequential Baseline | Sequential (`n=20`) | 1.26–14.00 | 1.87–18.19 | 0% | Local Next.js + remote Appwrite staging cache warm |
| Phase 6.5 Stage C4 Concurrent (20 VUs, 442.49 active RPS over 4.42 s) | Concurrent (`20` VUs) | 19.57 | 36.32 | 0% | Local Next.js + `"use cache"` (stopped at 4,500-req cap) |
| Phase 6.5 Stage F Staging Appwrite Cloud DB (5 concurrent `getRow`) | Concurrent (`5` ops) | 216.01 | 355.86 | 0% | Remote `sgp.cloud.appwrite.io` latency |
| Phase 6.5 Stage G Staging Storage (`getFileDownload`, 10 KB) | Sequential (`1` op) | 224.23 | 224.23 | 0% | Remote `sgp.cloud.appwrite.io` latency |

- **Key Distinction:** Local Next.js cached-route throughput reached **442.49 active RPS** (`163.08` configured-12s-window RPS) at 20 VUs, whereas remote Appwrite Cloud (`sgp`) DB/Storage round-trips take `~110–225 ms` per call. Neither Vercel Edge capacity, live Upstash throughput, nor 10,000+ concurrent-user capacity is claimed (`NOT TESTED`).
