# Phase 5: Performance & Verification Test Results

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28

---

## 1. Local Code & Security Suite Baseline

| Check | Command | Result |
|---|---|---|
| ESLint | `npm run lint` | **PASS** (0 errors, 0 warnings) |
| Phase 2 Access Control Suite | `node --env-file=.env.local --test tests/phase2-access-control.test.mjs` | **PASS** (`6/6`) |
| Phase 3 API Security Suite | `node --env-file=.env.local --test tests/phase3-api-security.test.mjs` | **PASS** (`7/7`, `13/13` total) |

---

## 2. Read-Only Production Latency Measurements (`https://motherwood-toys.vercel.app`)

5 sequential `GET` probes per endpoint (measured 2026-11-28):

- `/`: `200`, `151,136 B`, avg `204 ms`, P50 `100 ms`, P95 `613 ms` (samples: `[613, 113, 100, 97, 95]`)
- `/products/koala-swing`: `200`, `86,799 B`, avg `1,954 ms`, P50 `1,251 ms`, P95 `4,975 ms` (samples: `[4975, 1802, 1251, 901, 841]`)
- `/api/workshops`: `200`, `26 B`, avg `1,008 ms`, P50 `685 ms`, P95 `1,957 ms` (samples: `[1957, 1249, 685, 613, 537]`)
- `/api/instagram`: `200`, `22 B`, avg `696 ms`, P50 `553 ms`, P95 `1,263 ms` (samples: `[1263, 553, 564, 547, 552]`)
- `/api/settings`: `200`, `1,837 B`, avg `566 ms`, P50 `568 ms`, P95 `588 ms` (samples: `[588, 537, 568, 581, 556]`)
- `/api/health/appwrite`: `200`, `32 B`, avg `334 ms`, P50 `101 ms`, P95 `1,257 ms` (samples: `[1257, 84, 154, 101, 75]`)

---

## 3. Testing Limitations & Unverified Assumptions

- **Authenticated Admin Latencies:** **NOT AVAILABLE** (no production admin credentials used in automated probes).
- **Appwrite Index Definitions (`P4-05`):** **NOT AVAILABLE** (`APPWRITE_API_KEY` lacks `tables.read` scope; requires manual Appwrite Console check).
- **Load / Concurrency Testing:** **NOT PERFORMED** against production per strict safety rules; controlled staging load tests should be proposed separately if needed.

