# Phase 6.5: Resource Consumption Report
## MotherWood Toys | Reconciled Campaign Request, DB, Redis & Storage Usage

**Date:** 2026-11-29

| Resource | Measured Phase 6.5 Usage | Ceiling Policy | Remaining Account Quota |
|---|---|---|---|
| **Campaign 1 HTTP Requests** (`Stage B: 147` + `Stage C: 4,353`) | **4,500** | 5,000 per-campaign ceiling (stopped at 4,500) | N/A (local server) |
| **Campaign 2 HTTP Requests** (`Stage D: 514` + `Stage E: 390`) | **904** | 5,000 per-campaign ceiling | N/A (local server) |
| **Stage H Live HTTP Requests** (Scenarios 2 & 5) | **2** | Separate failure-check run | N/A (local server) |
| **Combined HTTP Requests Across All Runs** | **5,406** | *Note: Each campaign respected `≤5,000`, while combined total across runs was `5,406`* | N/A (local server) |
| **Staging Appwrite DB Operations** (`Stage F` + cache misses) | **~58** ops (`48` synthetic CRUD + `<10` read misses) | 1,000 ops | `UNVERIFIED` (dashboard inaccessible) |
| **Production Upstash Redis Commands** | **0** (staging server ran without production Redis) | N/A | `UNVERIFIED` |
| **Staging Storage Uploads** | **2** synthetic files (`20,496 B` total, cleaned up) | 5 files (≤100 KB each) | `UNVERIFIED` |
| **Vercel Production Bandwidth / Invocations** | **0** (production untouched) | N/A | `UNVERIFIED` |
