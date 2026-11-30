# Phase 7.1: Load Test Scripts Inventory
## MotherWood Toys | `load-tests/` k6 Suite

**Date:** 2026-11-29

| Script | Purpose | Key Env Controls |
|---|---|---|
| `load-tests/lib/config.js` | Shared staging URL guard, prod host blocker, 9 load profiles, approval gate | `STAGING_BASE_URL`, `LOAD_TEST_STAGING_CONFIRMED`, `LOAD_TEST_STAGE`, `LOAD_TEST_LARGE_SCALE_APPROVED` |
| `load-tests/smoke-test.js` | 10-VU smoke across `/`, `/products/[slug]`, and public read APIs | `LOAD_TEST_STAGE=smoke` |
| `load-tests/public-read-test.js` | Public API read benchmark (`/api/settings`, `/api/instagram`, `/api/workshops`, `/api/health/appwrite`, optional `/api/workshops/[id]`) | `LOAD_TEST_WORKSHOP_SLUG` |
| `load-tests/product-browsing-test.js` | User journey across `/`, all 8 `/products/[slug]` pages, and `/privacy-policy` with think time | `LOAD_TEST_STAGE` |
| `load-tests/enquiry-write-test.js` | Synthetic `POST /api/enquiries` with unique per-VU/iter payloads (accepts `201` & `429`) | `LOAD_TEST_ALLOW_WRITES=true`, `LOAD_TEST_MAX_WRITE_VUS` |
| `load-tests/workshop-registration-test.js` | Synthetic `POST /api/workshops/[id]/registrations` with unique `Idempotency-Key` | `LOAD_TEST_ALLOW_WRITES=true`, `LOAD_TEST_WORKSHOP_ID` |
| `load-tests/admin-authenticated-test.js` | Admin login + authenticated `GET` overview/products/enquiries/workshops | `LOAD_TEST_ADMIN_EMAIL`, `LOAD_TEST_ADMIN_PASSWORD`, `LOAD_TEST_MAX_ADMIN_VUS` |
| `load-tests/ramping-vus-test.js` | Configurable ramp-up/hold/ramp-down across all 9 stages (`smoke`–`stage7`) | `LOAD_TEST_STAGE`, `LOAD_TEST_LARGE_SCALE_APPROVED` |
| `load-tests/endurance-test.js` | Sustained soak test with configurable hold duration | `LOAD_TEST_ENDURANCE_DURATION`, `LOAD_TEST_STAGE` |

