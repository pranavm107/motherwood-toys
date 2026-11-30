# Phase 7.4 — Endpoint Inventory

## 1. Included Read-Only Endpoints

Each VU iteration executes `1` GET request against each of the `6` endpoints below in sequence, followed by `sleep(2)`.

| # | Route | k6 `route` Tag | Method | Share | Expected Status | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/` | `home` | `GET` | 1/6 (~16.67%) | `200` | Public homepage SSR/static response |
| 2 | `/products/${slug}` | `product_detail` | `GET` | 1/6 (~16.67%) | `200` | Rotated across 8 `PRODUCT_SLUGS` (`__VU % PRODUCT_SLUGS.length`) |
| 3 | `/api/settings` | `api_settings` | `GET` | 1/6 (~16.67%) | `200` | Public site settings API |
| 4 | `/api/instagram` | `api_instagram` | `GET` | 1/6 (~16.67%) | `200` | Public Instagram feed API |
| 5 | `/api/workshops` | `api_workshops` | `GET` | 1/6 (~16.67%) | `200` | Public workshops listing API |
| 6 | `/api/health/appwrite` | `api_health` | `GET` | 1/6 (~16.67%) | `200` | Staging Appwrite connectivity health check |

All `6` endpoints were individually verified with `200 OK` in Phase 7.3 against `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`.

## 2. Explicitly Excluded Endpoints & Scripts

- **Write / Mutation Routes (`POST`, `PUT`, `PATCH`, `DELETE`):** Excluded completely (e.g., enquiry submission, workshop registration). These routes fail closed without Upstash Redis on Preview and would mutate Appwrite staging state.
- **Admin & Authentication Routes:** Excluded (`load-tests/admin-authenticated-test.js` is NOT used).
- **Other Load Test Scripts Not Used in Phase 7.4:**
  - `load-tests/public-read-test.js`
  - `load-tests/product-browsing-test.js`
  - `load-tests/ramping-vus-test.js`
  - `load-tests/endurance-test.js`
  - `load-tests/enquiry-write-test.js`
  - `load-tests/workshop-registration-test.js`
  - `load-tests/admin-authenticated-test.js`

