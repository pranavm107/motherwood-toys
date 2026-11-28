# Phase 5 Stage 5.2: Performance Comparison

**Project:** MotherWood Toys
**Date:** 2026-11-28

> **Measurement Note:** The "Before" baseline was measured against live production (`https://motherwood-toys.vercel.app`, 5 sequential `GET` probes) during the Phase 5 audit. Because Stage 5.2 is local-only and not yet deployed to Vercel, the "After" measurements were collected against a local production build (`npx next start -p 3097`, 5 sequential `GET` probes). Localhost eliminates network RTT to Vercel (`bom1`), so production improvement will be verified after deployment.

---

## Before vs. After Latency Comparison (5-Sample Probes)

| Endpoint | Before (Prod Avg / P50 / P95) | After (Local `next start` Avg / P50 / P95) | Cache Behavior Observed |
|---|---:|---:|---|
| `/products/koala-swing` | `1,954 ms` / `1,251 ms` / `4,975 ms` | `5 ms` / `4 ms` / `11 ms` (`[11,4,4,4,4]`) | Static/cached (`s-maxage=60, stale-while-revalidate=3540`) |
| `/api/settings` | `566 ms` / `568 ms` / `588 ms` | `5 ms` / `3 ms` / `12 ms` (`[12,3,3,3,3]`) | Prerendered + `use cache` (`s-maxage=60, stale-while-revalidate=300`) |
| `/api/workshops` | `1,008 ms` / `685 ms` / `1,957 ms` | `66 ms` / `3 ms` / `316 ms` (`[316,4,3,3,3]`) | Cold cache miss `316 ms` -> warm cache hits `3–4 ms` (`s-maxage=30, stale-while-revalidate=30`) |
| `/api/instagram` | `696 ms` / `553 ms` / `1,263 ms` | `3 ms` / `2 ms` / `6 ms` (`[6,2,2,2,2]`) | Prerendered + `use cache` (`s-maxage=60, stale-while-revalidate=300`) |

---

## Regression & Security Verification

- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (38/38 pages generated)
- `tests/phase2-access-control.test.mjs`: **6/6 PASS**
- `tests/phase3-api-security.test.mjs`: **7/7 PASS** (`13/13` total)
- Backup script syntax checks (`backup-appwrite.mjs`, `restore-appwrite.mjs`, `google-drive-auth.mjs`): **PASS**
- `/api/admin/overview` (unauthenticated on local `next start`): `401` with `Cache-Control: private, no-store` (**PASS**)

