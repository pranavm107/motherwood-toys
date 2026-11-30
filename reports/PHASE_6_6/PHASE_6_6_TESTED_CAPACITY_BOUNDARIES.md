# Phase 6.6: Tested Capacity Boundaries
## MotherWood Toys | Evidence-Based Capability Classification

**Assessment Date:** 2026-11-29

> **Classification Key:**
> - **A. Demonstrated and directly measured**
> - **B. Partially demonstrated under constrained test conditions**
> - **C. Estimated, requiring additional validation**
> - **D. Untested**

---

## 1. Capability Classification Matrix

| Capability | Evidence-Based Status | Category | Supporting Evidence & Conditions |
|---|---|---|---|
| Sequential local cached routes | **Tested** | **A** | Phase 6.3 (`n=15`, P50 `1.36–2.71 ms`) & Phase 6.5 Stage B (`n=20`, P50 `1.26–14.00 ms`) |
| Local Next.js concurrency up to 20 VUs | **Tested** | **A** | Phase 6.5 C1–C4 (`4,353` reqs, `0%` errors, C4 `442.49` active RPS over `4.42 s` / `163.08` 12s-window RPS) |
| Short spike recovery up to 20 VUs | **Tested** | **A** | Phase 6.5 Stage D (`1->5->10->20->1` VUs, `514` reqs, `0%` errors, recovery P50 `3.33 ms`) |
| 20-second sustained traffic (10 VUs) | **Tested** | **A** | Phase 6.5 Stage E (`390` reqs, `~20.49 s`, `19.03` active RPS, P95 `34.82 ms`, `0%` errors) |
| Appwrite staging CRUD | **Tested at limited sample size** | **B** | Phase 6.4 (`100` rows) & Phase 6.5 Stage F (`20` rows / `48` ops, concurrent `getRow` P50 `216.01 ms`, P95 `355.86 ms`) |
| Appwrite staging storage | **Tested with two small files** | **B** | Phase 6.5 Stage G (`2` x `10,248 B` PNGs; anon public `200`, anon private `404`, admin `200`) |
| Appwrite unavailable recovery | **Tested** | **B** | Phase 6.5 Stage H1 (mock `tablesDBOverride`: `503 -> 200`) |
| Redis fail-closed behavior | **Tested with Redis config absent** | **B** | Phase 6.5 Stage H2 (live `POST /api/enquiries` with `UPSTASH_REDIS_REST_*` unset -> `503`) |
| Live Upstash throughput | **Untested** | **D** | Production Redis isolated; no live staging Redis load test executed |
| Vercel deployed serverless concurrency | **Untested** | **D** | Phase 6.5 ran on local `next start`, not Vercel Serverless / Fluid Compute |
| Vercel Edge/CDN capacity | **Untested** | **D** | Only 5-iteration sequential production smoke probes exist (`smoke-benchmark-*.json`) |
| More than 20 VUs | **Untested** | **D** | Capped at 20 VUs for Free-tier safety |
| Multi-hour endurance | **Untested** | **D** | Only 20 s sustained run executed |
| 1,000 concurrent users | **Untested** | **D** | No test executed |
| 10,000+ concurrent users | **Untested** | **D** | No test executed (`NOT TESTED`) |

---

## 2. Terminology Distinction
Concurrent users (total people with open tabs), active sessions, Virtual Users (VUs executing scripted loops), and Requests Per Second (RPS) are distinct metrics. **RPS cannot be converted 1:1 into concurrent-user capacity** without a defined think-time and user-journey model.

