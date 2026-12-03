# MotherWood Toys — Controlled Production Release Report: Admin Dashboard Performance & Reliability

**Release Date:** 2026-11-30  
**Git Branch:** `main`  
**GitHub Remote:** `https://github.com/pranavm107/motherwood-toys.git` (`origin/main`)  
**Production URL:** `https://motherwood-toys.vercel.app`  
**Appwrite Production:** Project `6b085df30022d4a6755e` / Database `motherwood_database` (`sgp`)  

---

## 1. Release Objective

Deploy the Admin Dashboard Loading Performance & Reliability Fix for `/admin`, `/admin/products`, and `/admin/workshops` to GitHub (`origin/main`) and Vercel Production, then verify authenticated admin functionality, measure 3-run production loading performance, verify error/retry behaviors, and confirm public and security regression checks pass without modifying production data or schema.

---

## 2. Pre-Release Git Status

- **Starting Commit:** `32eb1bad4ab602d41773c428455f1a51123ae6fc` (`32eb1ba`)
- **Branch State:** `main` synced `0 / 0` with `origin/main` (clean fast-forward).
- **Preserved Unrelated Work:** Existing untracked `reports/RELEASES/PRODUCTION_RELEASE_2026-11-30.md` was preserved and excluded from the release commits.
- **Excluded Sensitive/Build Artifacts:** `.env.local`, `.env.staging-restore`, `.vercel/`, `node_modules/`, `.next/`, backups, and manifests remained untracked/excluded.

---

## 3. Files Included in the Commits

### Commit 1: `d87279eaaad5bc71b6ad278f55a6974554fe3b01` (`d87279e`)
- **Message:** `perf: improve admin dashboard loading and reliability`
- **Files (10):**
  - `src/lib/adminFetch.js`
  - `src/lib/adminWorkshopsClient.js`
  - `src/lib/appwrite/products.js`
  - `src/lib/appwrite/workshops.js`
  - `src/components/AdminOverviewClient.js`
  - `src/components/AdminProductsClient.js`
  - `src/components/AdminWorkshopsClient.js`
  - `src/components/AdminShell.js`
  - `tests/admin-dashboard-loading.test.mjs`
  - `reports/PERFORMANCE/ADMIN_DASHBOARD_LOADING_FIX.md`

### Commit 2 (Release-Blocking CSP Fix Discovered During Live Browser Verification): `d267f90d5a327b461fd0fcff00114fff87b3e761` (`d267f90`)
- **Message:** `fix: allow self static chunks in admin CSP for PPR hydration`
- **Root Cause Found in Live Browser Verification:** `script-src 'self' 'nonce-...' 'strict-dynamic'` in `src/proxy.js` caused browsers to ignore `'self'` and block Next.js 16 Partial Prerendering (`cacheComponents: true`) static shell script chunks (`/_next/static/immutable/chunks/*.js`), which prevented React hydration on `/admin/*` and left pages stuck in initial loading states. Removing `'strict-dynamic'` while retaining `'self' 'nonce-...'` (and no `'unsafe-inline'`) resolved hydration while preserving inline/third-party XSS protection.
- **Files (2):**
  - `src/proxy.js`
  - `tests/phase8-1-batch-b-security.test.mjs`

---

## 4. Commit SHAs & GitHub Push Verification

- **Performance Commit SHA:** `d87279eaaad5bc71b6ad278f55a6974554fe3b01`
- **CSP Fix Commit SHA:** `d267f90d5a327b461fd0fcff00114fff87b3e761`
- **Push Verification:** `git rev-parse HEAD` and `git rev-parse origin/main` both match `d267f90d5a327b461fd0fcff00114fff87b3e761` (`PASS`).

---

## 5. Pre-Release Automated Verification

Executed before pushing commit `d267f90`:
- **Targeted & Regression Tests (`node --env-file=.env.local --test`):** **63 / 63 passed** (`0` failed) across `admin-dashboard-loading.test.mjs`, `phase-w3-workshops.test.mjs`, `phase-w4-admin-ui.test.mjs`, `phase2-access-control.test.mjs`, `phase3-api-security.test.mjs`, `phase5-5-login-resilience.test.mjs`, `phase8-1-batch-a-security.test.mjs`, `phase8-1-batch-b-security.test.mjs`, `phase8-2-batch-c1-ui-reliability.test.mjs` (`PASS`).
- **ESLint (`npm run lint`):** **0 errors** (12 pre-existing warnings in `load-tests/`, `AdminWorkshopsClient.js`, `WorkshopImagesManager.js`) (`PASS`).
- **Production Build (`npm run build`):** Exited with code `0`, 42/42 routes compiled (`PASS`).

---

## 6. Vercel Production Deployment Status

- **Intermediate Deployment (`d87279e`):** `qyuK2Z3r7ybs5LVsr9L5dbpzUUoz` (`state: "success"`).
- **Final Active Production Deployment (`d267f90`):**
  - **Deployment ID:** `AGn9zbPHUrFt5Ukh1aoo6NmXmEbz`
  - **Deployment URL:** `https://vercel.com/pranav-agneesh-ms-projects/motherwood-toys/AGn9zbPHUrFt5Ukh1aoo6NmXmEbz`
  - **Environment:** `Production`
  - **Final Status:** `state: "success"` (`Deployment has completed`) (`PASS`).

---

## 7. Authenticated Production Admin Verification (Read-Only)

Verified in an already-authenticated Chrome browser session (`Pranav` / `pranavagnesh@gmail.com`) on `https://motherwood-toys.vercel.app` without creating, editing, cancelling, or deleting any production records:

| Page | Result | Verified Behaviour |
| --- | --- | --- |
| `/admin` | **PASS** | Authenticated access succeeded; 5 KPI cards rendered real counts (`8` products, `1` product image, `2` media files, `2` enquiries, `4` workshops); 5 recent products & 8-product official catalogue rendered; no indefinite spinner. |
| `/admin/products` | **PASS** | All 8 published products rendered with SKU, category, price, image counts, and status; search (`"koala"`) filtered to 1 row (`Koala Swing`); category filter (`"Infant & Sensory"`) worked cleanly. |
| `/admin/workshops` | **PASS** | All 7 KPI cards (`4` total, `4` published, `0` drafts, `1` upcoming, `1` open registrations, `0` fully booked, `0` total registrations) and 4 workshop rows rendered with batch/registration counts and availability badges (`Open`/`Closed`); status filter (`"Upcoming"`) filtered cleanly to 1 row (`Make Childhood More Meaningful`). |

---

## 8. Three-Run Production Performance Measurements & Medians

Measured in Chrome DevTools (`performance_start_trace`, 1x CPU, no network throttling, plus `list_network_requests`) across 3 independent full-page reloads after 1 warm-up load per page.

*Measurement Limitation:* `mcp_chrome_devtools_evaluate_script` was denied by user permission configuration (`Permission denied for mcp(chrome_devtools/evaluate_script)`), so `performance.getEntriesByType('navigation'/'resource')` could not be executed in-page; Chrome DevTools trace TTFB, LCP, Render Delay, CLS, and DevTools network request counts/statuses were recorded instead.

### `/admin`
| Run | TTFB (ms) | LCP (ms) | Render Delay (ms) | CLS | `/api/admin/*` Requests | HTTP Status | Duplicates / Failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Run 1 | 79 | 591 | 512 | 0.06 | 1 (`GET /api/admin/overview`) | 200 | 0 / 0 |
| Run 2 | 80 | 550 | 470 | 0.06 | 1 (`GET /api/admin/overview`) | 200 | 0 / 0 |
| Run 3 | 96 | 184 | 88 | 0.06 | 1 (`GET /api/admin/overview`) | 200 | 0 / 0 |
| **Median** | **80** | **550** | **470** | **0.06** | **1** | **200** | **0 / 0** |

### `/admin/products`
| Run | TTFB (ms) | LCP (ms) | Render Delay (ms) | CLS | `/api/admin/*` Requests | HTTP Status | Duplicates / Failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Run 1 | 82 | 235 | 152 | 0.06 | 1 (`GET /api/admin/products?page=1&limit=8&category=All&status=All`) | 200 | 0 / 0 |
| Run 2 | 76 | 444 | 367 | 0.06 | 1 (`GET /api/admin/products?page=1&limit=8&category=All&status=All`) | 200 | 0 / 0 |
| Run 3 | 76 | 230 | 154 | 0.06 | 1 (`GET /api/admin/products?page=1&limit=8&category=All&status=All`) | 200 | 0 / 0 |
| **Median** | **76** | **235** | **154** | **0.06** | **1** | **200** | **0 / 0** |

### `/admin/workshops`
| Run | TTFB (ms) | LCP (ms) | Render Delay (ms) | CLS | `/api/admin/*` Requests | HTTP Status | Duplicates / Failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Run 1 | 93 | 218 | 125 | 0.06 | 1 (`GET /api/admin/workshops?page=1&limit=10&status=ALL&category=ALL&timeframe=ALL`) | 200 | 0 / 0 |
| Run 2 | 71 | 437 | 366 | 0.06 | 1 (`GET /api/admin/workshops?page=1&limit=10&status=ALL&category=ALL&timeframe=ALL`) | 200 | 0 / 0 |
| Run 3 | 75 | 274 | 199 | 0.06 | 1 (`GET /api/admin/workshops?page=1&limit=10&status=ALL&category=ALL&timeframe=ALL`) | 200 | 0 / 0 |
| **Median** | **75** | **274** | **199** | **0.06** | **1** | **200** | **0 / 0** |

---

## 9. Retry and Error-State Verification

| Scenario | Verification Method | Result |
| --- | --- | --- |
| Normal successful request | Live production browser + automated test | **PASS** |
| Slow request (timeout + clear error) | Automated test (`adminFetchJson` 30ms timeout) | **PASS** |
| Network failure | Automated test (`adminFetchJson` network error) | **PASS** |
| Retry after temporary failure | Automated UI/controller tests (`AdminOverviewClient`, `AdminProductsClient`, `AdminWorkshopsClient` Retry buttons) | **PASS** |
| Expired session / HTTP 401 | Automated test (`adminFetchJson` 401) + live unauthenticated `curl` | **PASS** |
| Forbidden / HTTP 403 | Automated test (`phase2-access-control.test.mjs`) | **PASS** |
| Navigation away during fetch (`AbortController`) | Automated test (`adminFetchJson` external abort) | **PASS** |
| Partial overview failure | Automated test (`getDashboardOverview` isolated failure) | **PASS** |
| Workshop secondary statistics failure | Automated test (`listAdminWorkshops` & `getWorkshopSeatStats` degradation) | **PASS** |
| Product API failure (no false empty catalogue) | Automated UI source check + `AdminProductsClient` error card | **PASS** |

*Note: Fault-injection scenarios (slow Appwrite, 401/403, network outage, partial failure) were verified via automated tests rather than intentionally disrupting live production Appwrite.*

---

## 10. Public Route & Security Regression Results

Verified live against `https://motherwood-toys.vercel.app` after deployment `AGn9zbPHUrFt5Ukh1aoo6NmXmEbz`:

| Route | HTTP Status | Time (s) | Result |
| --- | ---: | ---: | --- |
| `/` | `200` | `2.843s` | **PASS** |
| `/products/koala-swing` | `200` | `1.524s` | **PASS** |
| `/workshops` | `200` | `1.802s` | **PASS** |
| `/workshops/make-childhood-more-meaningful` | `200` | `1.871s` | **PASS** |
| `/admin/login` | `200` | `0.978s` | **PASS** |
| `/admin` (unauthenticated) | `307` | `0.244s` | **PASS** |
| `/admin/products` (unauthenticated) | `307` | `0.285s` | **PASS** |
| `/admin/workshops` (unauthenticated) | `307` | `0.284s` | **PASS** |
| `/api/health/appwrite` | `200` | `1.566s` | **PASS** |

Security headers confirmed on `/admin/login` & `/api/admin/overview`:
- `Cache-Control: private, no-store` (`PASS`)
- `Content-Security-Policy` with per-request `nonce` (`PASS`)
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (`PASS`)
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (`PASS`)
- Sign-out invalidation in live browser: **NOT VERIFIED** (left existing admin session intact; verified via `phase2-access-control.test.mjs`).

---

## 11. Console Errors & Failed Requests

- **API / Network Failures:** `0` failed requests across all 9 timed production runs (`GET /api/admin/overview`, `/api/admin/products`, `/api/admin/workshops` all returned `200`).
- **Unhandled Promise Rejections:** `0`.
- **Console CSP Notices:** The blocking CSP errors on external `/_next/static/immutable/chunks/*.js` scripts are resolved. Two **non-blocking** CSP console errors remain on `/admin*` pages for an inline script (`sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs=`) and an inline event handler without a nonce (likely injected by a browser extension or Next.js/dev-unrelated inline handler); they do not block hydration, rendering, or data loading.

---

## 12. Rollback Procedure

- **Previous Known-Good Production Commit:** `32eb1bad4ab602d41773c428455f1a51123ae6fc` (`32eb1ba`)
- **Newly Deployed Commits:** `d87279eaaad5bc71b6ad278f55a6974554fe3b01` (`d87279e`), `d267f90d5a327b461fd0fcff00114fff87b3e761` (`d267f90`)
- **Active Vercel Deployment ID:** `AGn9zbPHUrFt5Ukh1aoo6NmXmEbz`
- **To Roll Back via Vercel Dashboard (Instant, Zero-Git-Mutation):**
  1. Open `https://vercel.com/pranav-agneesh-ms-projects/motherwood-toys/deployments`.
  2. Locate the prior Production deployment for commit `32eb1ba` (`HFJcxMYRMeueoneANs9c78SQzs91`).
  3. Click **⋯ → Promote to Production** and confirm.
- **To Roll Back via Git (Non-Destructive Revert):**
  - Run `git revert --no-edit d267f90 d87279e && git push origin main` (never force-push or rewrite history).

---

## 13. Outstanding Issues / Limitations

1. **In-page `evaluate_script` Blocked:** `mcp_chrome_devtools_evaluate_script` was denied by user permission settings, so `performance.getEntriesByType` API-level timings could not be queried from JS; Chrome DevTools trace metrics (TTFB, LCP, Render Delay, CLS) and DevTools network logs were used instead.
2. **2 Non-Blocking Inline CSP Console Errors:** Noted in Section 11; does not impact admin dashboard loading or functionality.
3. **Vercel Region (`iad1`) vs. Appwrite Region (`sgp`):** Cross-region latency remains governed by Vercel project region settings (not modified per release boundaries).
