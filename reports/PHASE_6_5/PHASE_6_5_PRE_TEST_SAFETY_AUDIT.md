# Phase 6.5: Pre-Test Safety Audit
## MotherWood Toys | Resource Budget, Stop Conditions & Isolation Gate

**Audit Date:** 2026-11-29  
**Pre-Test Gate Status:** **APPROVED FOR CONSERVATIVE STAGING LOAD TESTING**

---

## 1. Provider Plan & Quota Safety Gate

- **Appwrite:** Free (actual remaining monthly quota: **`UNVERIFIED`**)
- **Vercel:** Free (no separate Vercel staging deployment; local `next start` used for isolated server testing)
- **Upstash:** Free (no separate staging Redis; `UPSTASH_REDIS_REST_*` omitted in staging server process so production Redis is never touched)

---

## 2. Conservative Test Ceilings (Stage B–G)

| Limit | Prompt Hard Ceiling | Planned Phase 6.5 Budget |
|---|---:|---:|
| Max Concurrent VUs | 20 | **20** (C1=1, C2=5, C3=10, C4=20) |
| Max Total HTTP Requests | 5,000 | **~2,000–3,000** |
| Max Individual Test Duration | 5 min | **10–60 s** |
| Max Sustained Duration | 10 min | **60 s** (within unverified Free-tier budget) |
| Max Database Operations | 1,000 | **< 200** (synthetic staging rows) |
| Max Storage Uploads | 5 files (≤100 KB each) | **2 files** (10 KB each, cleaned up) |

---

## 3. Mandatory Stop Conditions
Test execution aborts immediately if:
- Any production endpoint, project ID, database ID, bucket ID, or Redis URL is detected.
- HTTP `5xx` error rate exceeds 2% for a sustained interval on healthy endpoints.
- `P95` latency exceeds `5,000 ms` for a sustained interval.
- Total HTTP requests approach `5,000` or DB ops approach `1,000`.
- Cleanup fails to remove synthetic records/files.

