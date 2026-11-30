# Phase 6.5: Traffic Spike Report
## MotherWood Toys | Stage D (1 -> 5 -> 10 -> 20 -> 1 VU Spike)

**Date:** 2026-11-29  
**Environment:** Local `next start -p 3100` -> `motherwood-toys-staging` (**local Next.js concurrent test**, not Vercel Edge or live Upstash).

| Phase | VUs | Configured Window | Actual Active Duration | Total Reqs | Active-Generation RPS | Configured-Window RPS | Error Rate | 429 / 5xx | P50 (ms) | P95 (ms) | P99 (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| **D-Baseline** | 1 | 2.00 s | ~2.05 s | 10 | **4.88** | 5.00 | 0% | 0 / 0 | 7.46 | 129.20 | 129.20 |
| **D-Ramp** | 5 | 2.00 s | ~2.06 s | 65 | **31.52** | 32.50 | 0% | 0 / 0 | 3.60 | 15.06 | 17.16 |
| **D-Spike** | 10 | 2.00 s | ~2.09 s | 130 | **62.23** | 65.00 | 0% | 0 / 0 | 8.53 | 23.27 | 28.48 |
| **D-Peak** | 20 | 3.00 s | ~3.20 s | 296 | **92.43** | 98.67 | 0% | 0 / 0 | 9.87 | 35.69 | 60.09 |
| **D-Recovery** | 1 | 2.00 s | ~2.07 s | 13 | **6.28** | 6.50 | 0% | 0 / 0 | 3.33 | 21.33 | 21.33 |

- **RPS Note:** Slight difference between actual active duration (e.g. `~3.20 s` for `D-Peak`) and configured window (`3.00 s`) reflects completion of the final in-flight request plus the `200 ms` per-iteration `setTimeout` pacing.
- **Recovery:** Latency returned cleanly to `3.33 ms` P50 immediately after the 20-VU peak with `0%` errors across all 514 spike requests.
