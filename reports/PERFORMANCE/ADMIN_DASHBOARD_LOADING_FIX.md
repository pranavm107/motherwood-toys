# MotherWood Toys — Admin Dashboard Loading Performance & Reliability Fix

**Date:** 2026-11-30  
**Scope:** `/admin`, `/admin/products`, `/admin/workshops` and their supporting APIs/Appwrite helpers  
**Production Target:** `https://motherwood-toys.vercel.app` (Appwrite Project `6b085df30022d4a6755e`, Database `motherwood_database`, Endpoint `https://sgp.cloud.appwrite.io/v1`)

---

## 1. Confirmed Root Causes

Tracing the full request path across `src/proxy.js`, `src/app/admin/layout.js`, client components (`AdminShell`, `AdminOverviewClient`, `AdminProductsClient`, `AdminWorkshopsClient`), Next.js API routes, and Appwrite server helpers (`products.js`, `workshops.js`) identified the following causes of slow or indefinite loading:

1. **Missing client-side timeouts & `AbortController` cleanup across all three admin pages:**
   - `AdminOverviewClient.js`, `AdminProductsClient.js`, `AdminWorkshopsClient.js` (via `adminApiRequest` in `src/lib/adminWorkshopsClient.js`), and `AdminShell.js` all issued `fetch()` requests with no timeout and no `AbortController`. Any stalled response left the UI indefinitely in `"Loading live Appwrite data..."`, `"Loading products from Appwrite..."`, or skeleton placeholders.
   - `AdminProductsClient.js` also duplicated fetch logic between `fetchProducts` and `useEffect`, fired an un-debounced request on every search keystroke without cancelling prior requests, lacked a Retry button, lacked `401/403` session-expiry redirect, and rendered `"No products found"` even when the API failed.
   - `AdminWorkshopsClient.js` delayed initial mount by `150ms` (`setTimeout(..., 150)`), initialized `summary` with `0`s (causing misleading `0` values on KPI cards when requests failed), and lacked `AbortController` / stale-response sequence protection.

2. **Monolithic timeout & failure propagation in `getDashboardOverview()` (`src/lib/appwrite/products.js`):**
   - `withReadTimeout(..., 8000)` wrapped the entire `Promise.allSettled([...])` of 6 Appwrite calls (`products`, `publishedProducts`, `product_images`, `enquiries`, `workshops`, and `storage.listFiles`). If any single call (such as `storage.listFiles`) stalled past 8 seconds, the entire `getDashboardOverview()` call rejected with `500`, blocking all overview cards and recent products.
   - Failed sections inside `Promise.allSettled` defaulted to `0` instead of `null`, producing misleading `0` values.

3. **Unprotected & over-fetching secondary Appwrite queries (`products.js` & `workshops.js`):**
   - `listImagesForProducts()` in `src/lib/appwrite/products.js` had **no `withReadTimeout`** and fetched full image rows without `Query.select`.
   - `getWorkshopSeatStats()` in `src/lib/appwrite/workshops.js` had **no `withReadTimeout`** and fetched full registration documents (including customer PII fields) instead of selecting only seat-calculation fields (`$id`, `workshopId`, `status`, `seatsConsumed`, `numberOfParticipants`, `totalParticipants`).
   - `listAllWorkshopRowsCursor()` used an unbounded `while (true)` loop without a `maxPages` cap.
   - `listAdminWorkshops()` used `Promise.all` for `workshops`, `workshop_registrations` total count, and `workshop_batches`, so a `workshop_registrations` count failure rejected the entire workshop list.

4. **Cross-region Vercel-to-Appwrite network latency:**
   - Live HTTP header inspection (`x-vercel-id: bom1::iad1::...`) confirmed Vercel serverless functions execute in `iad1` (US East) while Appwrite Cloud is hosted in `sgp` (Singapore), adding ~200–400ms per sequential Appwrite round trip. Minimizing sequential round trips and payload sizes is therefore essential.

---

## 2. Affected API Endpoints

- `GET /api/admin/overview` (`src/app/api/admin/overview/route.js` → `getDashboardOverview`)
- `GET /api/admin/products` (`src/app/api/admin/products/route.js` → `listAdminProducts`, `listImagesForProducts`)
- `GET /api/admin/workshops` (`src/app/api/admin/workshops/route.js` → `listAdminWorkshops`, `getWorkshopSeatStats`)
- `GET /api/admin/auth/session` (`src/app/api/admin/auth/session/route.js`, used by `AdminShell.js` fallback)

---

## 3. Before-and-After Response Timings

### Production Live Unauthenticated Smoke Measurements (`https://motherwood-toys.vercel.app`)

| Endpoint | HTTP Status | Measured Time |
| --- | ---: | ---: |
| `GET /api/health/appwrite` | `200` | `1.589s` |
| `GET /api/admin/overview` (unauthenticated) | `401` | `0.505s` |
| `GET /api/admin/products` (unauthenticated) | `401` | `0.585s` |
| `GET /api/admin/workshops` (unauthenticated) | `401` | `0.482s` |
| `GET /admin` (unauthenticated) | `307` | `0.274s` |
| `GET /api/workshops` (public) | `200` | `1.161s` |

### Appwrite Backend Query Benchmarks (Read-Only against Production Appwrite `6b085df30022d4a6755e`)

| Backend Operation | Before (ms) | After (ms) | Notes |
| --- | ---: | ---: | --- |
| `getDashboardOverview()` | `419ms` | `334ms` | Per-query `4.5s` timeout isolation + `Query.select` |
| `listAdminProducts({ page: 1, limit: 8 })` | `241ms` | `256ms` | Added `5s` timeout + `Query.select` on `product_images` |
| `listAdminWorkshops({ page: 1, limit: 10 })` | `401ms` | `248ms` | `Promise.allSettled` isolation + `5s` timeout + `Query.select` on registrations |

*Note: Production authenticated browser timings on Vercel (`iad1` → `sgp`) were not directly measured because this environment does not deploy or hold a live Vercel admin session cookie.*

---

## 4. Files Modified / Created

- **Created:** `src/lib/adminFetch.js` — Shared `adminFetchJson()` helper with `10s` default `AbortController` timeout, external `AbortSignal` propagation, `401/403` session-expiry detection, `409` conflict flag, timeout vs. abort distinction, and network error normalization.
- **Modified:** `src/lib/adminWorkshopsClient.js` — Delegated `adminApiRequest()` to `adminFetchJson()` while preserving its existing return contract.
- **Modified:** `src/lib/appwrite/products.js` — Isolated per-section `withReadTimeout(4500ms)` in `getDashboardOverview()`, added `Query.select` for recent products and count-only queries, returned `null` + `degraded`/`failedSections` on partial failures, and added `withReadTimeout(5000ms)` + `Query.select` to `listImagesForProducts()`.
- **Modified:** `src/lib/appwrite/workshops.js` — Added `withReadTimeout(5000ms)` and `Query.select` (excluding customer PII) to `getWorkshopSeatStats()`, bounded `listAllWorkshopRowsCursor()` to `maxPages = 20`, and switched `listAdminWorkshops()` to `Promise.allSettled` so secondary registration count / batch failures do not block the primary workshops list.
- **Modified:** `src/components/AdminOverviewClient.js` — Wired `adminFetchJson()`, `AbortController` unmount cleanup, stale-response sequence guard, `401/403` redirect to `/admin/login`, `Retry` button, partial-degradation warning banner, and `"—"` for unavailable metrics.
- **Modified:** `src/components/AdminProductsClient.js` — Unified duplicate fetch paths into a single `fetchProducts()`, added `250ms` search-only debounce, `AbortController` cleanup, stale-response guard, `401/403` redirect, and a `Retry` button + dedicated error state when `products.length === 0`.
- **Modified:** `src/components/AdminWorkshopsClient.js` — Removed initial-mount `150ms` delay, initialized `summary` to `null` (displaying `"—"` instead of misleading `0`s before load or on failure), added `AbortController` cleanup, stale-response guard, and `250ms` search-only debounce.
- **Modified:** `src/components/AdminShell.js` — Updated fallback `/api/admin/auth/session` check to use `adminFetchJson()` with `10s` timeout and `AbortController` cleanup.
- **Created:** `tests/admin-dashboard-loading.test.mjs` — Unit and integration tests covering success, slow timeout, navigation-away abort, `401/403` expiry, network error, partial overview failure, image/registration degradation, and UI source checks.

---

## 5. Optimizations & Reliability Improvements Implemented

- **Bounded Client Wait & Clean Unmount:** All admin dashboard pages enforce a `10s` client-side timeout and cancel in-flight requests on unmount or filter change via `AbortController` + sequence numbers.
- **Partial Failure Resilience:** `/api/admin/overview` and `/api/admin/workshops` use `Promise.allSettled` with per-query timeouts so one slow/failing Appwrite call (e.g., `storage.listFiles` or `workshop_registrations` count) never blocks the rest of the dashboard.
- **No Misleading Zeros:** Failed/unloaded KPI metrics return `null` and render as `"—"` instead of `0`.
- **Security Preserved:** All `requireAdmin` / `requireAdminSessionFromCookies` checks, `HttpOnly` session cookies, CSRF Origin checks, CSP headers (`src/proxy.js`), `Cache-Control: private, no-store`, and server-only `APPWRITE_API_KEY` usage remain completely intact.

---

## 6. Test, Lint, and Build Results

- **Targeted Test Suites (`node --env-file=.env.local --test`):** **63 / 63 passed** (`0` failed) across:
  - `tests/admin-dashboard-loading.test.mjs` (9/9)
  - `tests/phase-w3-workshops.test.mjs`
  - `tests/phase-w4-admin-ui.test.mjs`
  - `tests/phase2-access-control.test.mjs`
  - `tests/phase3-api-security.test.mjs`
  - `tests/phase5-5-login-resilience.test.mjs`
  - `tests/phase8-1-batch-a-security.test.mjs`
  - `tests/phase8-1-batch-b-security.test.mjs`
  - `tests/phase8-2-batch-c1-ui-reliability.test.mjs`
- **ESLint (`npm run lint`):** **0 errors** (12 pre-existing warnings in `load-tests/`, `AdminWorkshopsClient.js`, and `WorkshopImagesManager.js`).
- **Production Build (`npm run build`):** **Exited with code 0** — all 42/42 routes compiled and built cleanly.

---

## 7. Remaining Limitations

- **Vercel-to-Appwrite Region Distance:** Vercel functions currently run in `iad1` while Appwrite runs in `sgp`. Deploying Vercel functions closer to Singapore (e.g., `sin1`) in Vercel project settings would further reduce every Appwrite round trip, but was not modified as it is a hosting/environment configuration outside code scope.
- **Live Vercel Authenticated Verification:** Changes are verified locally (`lint`, `build`, automated tests, and read-only Appwrite benchmarks) and have not yet been deployed to Vercel production per safety instructions.

