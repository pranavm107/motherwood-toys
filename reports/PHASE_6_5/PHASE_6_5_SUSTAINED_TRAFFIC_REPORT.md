# Phase 6.5: Sustained Traffic Report
## MotherWood Toys | Stage E (10 Concurrent VUs, 20 s Sustained)

**Date:** 2026-11-29  
**Environment:** Local `next start -p 3100` -> `motherwood-toys-staging` (**local Next.js concurrent test**, not Vercel Edge or live Upstash).

| Stage | VUs | Configured Window | Actual Active Duration | Total Reqs | Active-Generation RPS | Configured-Window RPS | Error Rate | 429 / 5xx / Timeouts | Avg (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| **E-Sustained** | 10 | 20.00 s | ~20.49 s | 390 | **19.03** | 19.50 | 0% | 0 / 0 / 0 | 15.09 | 10.17 | 34.82 | 80.40 | 276.43 |

- **RPS Note:** Active duration (`~20.49 s`) includes completion of the final `500 ms` `setTimeout` pacing cycle across the 10 concurrent workers.
- **Stability:** Zero errors, zero timeouts, and stable cache-hit latency across the 20 s sustained run. Extended multi-hour endurance remains deferred until paid/verified quotas are in place.
