# Phase 6.5: Staging Environment Verification
## MotherWood Toys | Target Isolation & Baseline Integrity

**Verification Date:** 2026-11-29

---

## 1. Staging Target Identity

| Component | Verified Value / Mode | Production Isolated? |
|---|---|---|
| Appwrite Endpoint | `https://sgp.cloud.appwrite.io/v1` | Yes |
| Appwrite Project ID | `motherwood-toys-staging` | Yes (distinct from prod) |
| Appwrite Database ID | `motherwood-database-staging` | Yes (distinct from prod) |
| Appwrite Bucket ID | `motherwood_media_staging` (`fileSecurity: true`) | Yes (distinct from prod) |
| Application Server | Local `npx next start -p 3100` launched with staging env vars only | Yes (never hits `motherwood-toys.vercel.app`) |
| Upstash Redis | Unset in staging server process (`UPSTASH_REDIS_REST_*` omitted) | Yes (production Redis untouched; failure tests use local mocks) |
| Load Generator | Native Node.js `fetch()` concurrent worker harness (`k6`/`artillery` not installed) | Yes |

---

## 2. Pre-Test Baseline (`scripts/verify-staging-restore.mjs`)
- **Tables:** `8 / 8`
- **Records:** `3 / 3` (`products: 1`, `product_images: 1`, `enquiries: 1`)
- **Storage Files:** `2 / 2` (`1` public `prd-` with `read("any")`, `1` private `ref-` with `[]`)
- **Production Data Modified:** `NO`

