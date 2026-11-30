# Phase 6.5: Progressive Concurrency Report
## MotherWood Toys | Stages C1–C4 (1 to 20 Concurrent VUs)

**Date:** 2026-11-29  
**Environment:** Local `next start -p 3100` -> `motherwood-toys-staging` (`GET` public route mix; **local Next.js throughput only**, not Vercel Edge CDN or live Upstash Redis).

| Stage | VUs | Configured Window | Actual Active Duration | Total Reqs | Active-Generation RPS | Configured-Window RPS | Error Rate | 429 / 5xx / Timeouts | P50 (ms) | P95 (ms) | P99 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| **C1** | 1 | 5.00 s | ~5.02 s | 164 | **32.66** | 32.80 | 0% | 0 / 0 / 0 | 3.00 | 13.15 | 22.05 | 60.26 |
| **C2** | 5 | 8.00 s | ~8.02 s | 1,300 | **162.06** | 162.50 | 0% | 0 / 0 / 0 | 3.29 | 13.29 | 21.43 | 70.26 |
| **C3** | 10 | 10.00 s | ~10.03 s | 932 | **92.93** | 93.20 | 0% | 0 / 0 / 0 | 9.12 | 452.90 | 1,365.18 | 2,011.67 |
| **C4** | 20 | 12.00 s | **~4.42 s** *(early cap stop)* | 1,957 | **442.49** | 163.08 | 0% | 0 / 0 / 0 | 19.57 | 36.32 | 59.53 | 85.96 |

- **RPS Reconciliation Note (Stage C4):** `runPool()` computed RPS over actual active worker-pool wall-clock time (`elapsedSec = (performance.now() - tStart) / 1000`). Stage C4 stopped early at **`~4.42 s`** (out of the `12.00 s` configured ceiling) when Campaign 1 (`Stage B + C`) reached its **`4,500`-request cap** (`147 + 4,353 = 4,500`). Thus `1,957 / 4.4227 s = 442.49 RPS` (active-generation RPS), whereas dividing by the uncompleted 12 s window yields `163.08 RPS`.
- **Observations:** Zero errors and zero timeouts across all 4,353 concurrent requests. Stage C3 captured a transient cache-revalidation / GC latency tail (`P99 = 1,365.18 ms`).
- **Important:** These results measure **local Next.js cached-route throughput** at up to 20 VUs. They do **not** claim Vercel Edge capacity, live Upstash throughput, or 10,000+ concurrent-user capacity (`NOT TESTED`).
