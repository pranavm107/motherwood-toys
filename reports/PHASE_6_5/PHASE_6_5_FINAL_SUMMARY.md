# Phase 6.5: Final Summary
## MotherWood Toys | Controlled Staging Load, Spike, Storage & Failure Testing

**Date:** 2026-11-29  
**Final Status:** **`PARTIALLY COMPLETE`** *(20-VU local->staging campaign passed with 0% errors; higher concurrency, Vercel Edge serverless scaling, live Upstash Redis throughput, and 10,000+ concurrent users remain untested due to Free-tier plans and unverified account quotas.)*

---

## Summary of Verified & Reconciled Results
- **Staging Environment:** Local `next start -p 3100` isolated to `motherwood-toys-staging` / `motherwood-database-staging` / `motherwood_media_staging` (`UPSTASH_REDIS_REST_*` unset).
- **Request Accounting:** Campaign 1 (`Stage B: 147 + Stage C: 4,353 = 4,500`), Campaign 2 (`Stage D: 514 + Stage E: 390 = 904`), Stage H (`2`) = **`5,406`** combined requests across separate runs (each run remained `≤5,000`).
- **Concurrency (up to 20 VUs):** Stage C4 achieved **442.49 active-generation RPS** over **4.42 s** (`1,957` reqs before hitting the 4,500-req cap; `163.08` RPS over the 12 s configured window), `P50 = 19.57 ms`, `P95 = 36.32 ms`, `0%` errors.
- **Spike (`1->5->10->20->1` VUs) & Sustained (`10` VUs, ~20.49 s):** `0%` errors, clean recovery to `3.33 ms` P50.
- **Database (Stage F) & Storage (Stage G):** `0` errors; `prd-` anon `200`, `ref-` anon `404`, `ref-` admin `200`; 100% synthetic cleanup verified.
- **Failure & Recovery (Stage H):** All 5 scenarios (`503` Appwrite down, `503` Redis fail-closed, `429` rate limit, `40.56 ms` `withReadTimeout`, `400` invalid payload) verified.
- **Percentile Methodology Note:** Reported `P50`/`P95`/`P99` values were computed from individual request timings using **zero-based floor-index percentile selection** (`d[Math.floor((d.length - 1) * q)]`), not conventional nearest-rank (`d[Math.ceil(d.length * q) - 1]`); original benchmark values are preserved as-is because raw per-request sample arrays are unavailable on disk.
- **Claims Explicitly Excluded:** No Vercel Edge capacity claim, no live Upstash throughput claim, and **10,000+ Concurrent User Capacity remains `NOT TESTED`**.
- **Phase 6.6 Readiness:** Ready for **Phase 6.6 (Final Validation & Sign-off)** on current evidence, with **10,000+ user load validation explicitly deferred** until paid Vercel/Appwrite/Upstash tiers and dedicated staging cloud resources are provisioned.
