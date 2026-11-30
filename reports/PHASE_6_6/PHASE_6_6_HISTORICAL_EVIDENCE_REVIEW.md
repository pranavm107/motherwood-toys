# Phase 6.6: Historical Evidence Review
## MotherWood Toys | Verification of Phases 6.1–6.5 Artifacts

**Assessment Date:** 2026-11-29

---

## 1. Phase-by-Phase Evidence Audit

| Phase | Artifacts Verified | Key Verified Facts & Known Limitations |
|---|---|---|
| **6.1** | `reports/PHASE_6_1/` (5 reports) | 30 route files, 30 patterns, 46 HTTP methods; 5 distinct cache layers; `Promise.race` read timeout does not cancel underlying `node-appwrite@32.3.0` sockets; account quotas `UNVERIFIED`. |
| **6.2** | `reports/PHASE_6_2/` (5 reports) | Lighthouse `12.8.2` lab measurements (`/` Mobile Perf `50 -> 83`, TBT `4,330 -> 10 ms`, First-Load JS `813.25 -> 766.39 KB`, Framer Motion `136.06 -> 88.83 KB`, `/products/koala-swing` Mobile Perf `88 -> 90`, CLS `0.00`, client API fetches `2 -> 0`). Lab metrics ≠ real-user field CWV; INP unmeasured; `/` mobile LCP `4.7 s`. |
| **6.3** | `reports/PHASE_6_3/` (10 reports) | `GET /api/workshops/[id]` cached (`107.64 -> 1.66 ms` local warm P50); `Query.limit(1)` on health check; `listAdminProducts()` server-side pagination; `getAppwriteServer()` singleton reuse; `X-Request-ID` on 11/30 routes; sequential local benchmarks ≠ concurrent capacity. |
| **6.4 & Remediation** | `reports/PHASE_6_4/` (15 reports) & `reports/PHASE_6_4_OPERATIONAL_REMEDIATION/` (5 reports) | 8 tables, 61 cols, 28 indexes; staging `motherwood_media_staging` `fileSecurity: false -> true` (public anon `200`, private anon `404`, admin `200`); production `motherwood_media` `fileSecurity` `UNVERIFIED` (missing `buckets.read` scope); Appwrite/Vercel/Upstash Free-tier remaining usage `UNVERIFIED`. |
| **6.5 & Reconciliation** | `reports/PHASE_6_5/` (15 reports) | Local `next start -p 3100` -> `motherwood-toys-staging` (no production Redis/Vercel): Campaign 1 (`4,500`), Campaign 2 (`904`), Stage H (`2`) = `5,406` combined reqs; C4 stopped at `~4.42 s` (`442.49` active RPS vs `163.08` 12s-window RPS); zero-based floor-index percentiles (`d[Math.floor((d.length - 1) * q)]`), raw latency arrays unavailable on disk. |

---

## 2. Consistency Check
All historical numbers, caveats, request totals (`4,500 + 904 + 2 = 5,406`), and percentile methodology descriptions match across Phases 6.1–6.5 with zero silent alterations.

