# MotherWood Toys — Final Admin Dashboard Reliability & CSP Verification

**Date:** 2026-11-30  
**Production URL:** `https://motherwood-toys.vercel.app`  
**Verified Commit:** `c14c28b` (`fix(csp): allow React Fizz static PPR shell timing script hash on admin routes`)  
**Previous Reference Deployment:** `AGn9zbPHUrFt5Ukh1aoo6NmXmEbz`  

---

## 1. Executive Summary

| Verification Area | Status | Notes |
| --- | --- | --- |
| Inline `<script>` CSP violation (`script-src-elem`) | **PASS** | Root-caused to React Fizz static PPR shell script; fixed via exact SHA-256 hash in `src/proxy.js`; verified `0` `script-src-elem` violations in production across `/admin`, `/admin/products`, `/admin/workshops`, `/admin/login`, `/`, and `/workshops`. |
| Inline event handler CSP violation (`script-src-attr`) | **PASS (External / Non-App)** | Confirmed via Chrome DevTools stack trace (`javascriptExecutorFunc (VM...:19:15)`, `url: ""`) to originate from the browser/automation extension wrapper in the default Chrome profile, not from application HTML/JS (`0` `on*=` attributes in HTML, `0` matches in `src/`, `0` CSP violations in `isolatedContext`). |
| Retry & Error Recovery Suite | **PASS** | Verified via automated unit/integration tests (`tests/admin-dashboard-loading.test.mjs`, 11/11 tests) using controlled `fetchImpl` and Appwrite mocks. |
| Auth, Security & Workshop Regression | **PASS** | 65/65 tests passed across 9 test suites (`node --env-file=.env.local --test`). |
| ESLint (`npm run lint`) | **PASS** | 0 errors (12 pre-existing warnings). |
| Production Build (`npm run build`) | **PASS** | Exited with code 0; 42/42 routes compiled and built. |
| Live Production Authenticated Verification | **PASS** | Verified `/admin`, `/admin/products`, `/admin/workshops` load live data with updated CSP header and 0 page-originated CSP violations. |

---

## 2. CSP Investigation, Root Causes & Fix

### 2.1 Finding 1: Blocked Inline `<script>` (`script-src-elem`) — Fixed

- **Observed Production Error (before fix):**
  `Executing inline script violates the following Content Security Policy directive 'script-src 'self' 'nonce-...'`. Either the 'unsafe-inline' keyword, a hash ('sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='), or a nonce ('nonce-...') is required to enable inline execution. The action has been blocked.`
  - Location: `https://motherwood-toys.vercel.app/admin` (`lineNumber: 0, columnNumber: 13661`) and `/admin/login` (`lineNumber: 0, columnNumber: 13667`).
- **Root Cause:**
  `next.config.mjs` enables `cacheComponents: true` (Partial Prerendering) and `src/app/admin/layout.js` wraps `<AdminAuthGate>` in `<Suspense>`. During build-time prerendering of the static shell (before any request `nonce` exists), React Fizz (`node_modules/next/dist/compiled/react-dom/cjs/react-dom-server.edge.production.js`) emits its static timing script immediately after `<!--$--><!--/$-->`:
  ```html
  <script>requestAnimationFrame(function(){$RT=performance.now()});</script>
  ```
  All subsequent resumed Next.js runtime/Flight `<script>` tags received the per-request `nonce`, but this build-time static shell `<script>` had no `nonce` attribute. Its exact SHA-256 digest is `sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs=`.
- **Minimal Fix (`src/proxy.js`):**
  Updated `buildAdminCspHeader()` to include `'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='` alongside `'self'` and `'nonce-${nonce}'` in `script-src`:
  - Preserves per-request nonce-based CSP.
  - Does **not** add `'unsafe-inline'` or `'strict-dynamic'`.
  - Allows only the exact 56-byte React Fizz static shell timing script.

### 2.2 Finding 2: Inline Event Handler (`script-src-attr`) — External Browser Wrapper

- **Observed Production Error:**
  `Executing inline event handler violates the following Content Security Policy directive 'script-src ...'` (`script-src-attr`, `kInlineViolation`).
- **Root Cause Verification:**
  - Chrome DevTools stack trace points to `scriptId` with `url: ""`, `lineNumber: 18, columnNumber: 14`, `at javascriptExecutorFunc (VM...:19:15)` — an injected VM script from the browser/automation extension environment in the default profile.
  - Inspecting rendered `/admin/login` HTML for `on*=` attributes returned `[]` (0 inline handlers).
  - Searching `src/` for `javascript:`, `setAttribute`, `dangerouslySetInnerHTML`, `onload=`, `onerror=`, `onclick=` returned `0` matches.
  - Navigating `/admin/login` in Chrome `isolatedContext` (without extension injection) produced **0 CSP violations**.
- **Decision:** No CSP weakening (`unsafe-inline` / `unsafe-hashes`) was applied for `script-src-attr`, preserving strict admin XSS protection.

---

## 3. Retry & Error Recovery Verification Results

Verified in `tests/admin-dashboard-loading.test.mjs` (11/11 passing) and code inspection of `src/lib/adminFetch.js`, `src/components/AdminOverviewClient.js`, `src/components/AdminProductsClient.js`, and `src/components/AdminWorkshopsClient.js`:

| Scenario | Result | Evidence |
| --- | --- | --- |
| Overview API failure & recovery | **PASS** | `adminFetchJson` returns `{ ok: false, status: 500 }` then `{ ok: true, status: 200 }` on retry; `AdminOverviewClient` renders Retry button and clears error on success. |
| Products API failure & recovery | **PASS** | `adminFetchJson` returns `{ ok: false, status: 500 }` then `{ ok: true, status: 200 }` on retry; `AdminProductsClient` renders dedicated Retry error state (not `"No products found"`). |
| Workshops API failure & recovery | **PASS** | `adminFetchJson` returns `{ ok: false, status: 500 }` then `{ ok: true, status: 200 }` on retry; `AdminWorkshopsClient` initializes `summary` to `null` (`"—"`) and renders Retry button. |
| Request timeout handling | **PASS** | `adminFetchJson` aborts after `timeoutMs` (`10000ms` default in UI; `30ms` in test) and returns `{ ok: false, timedOut: true, status: 504 }`. |
| Network failure handling | **PASS** | `TypeError("Failed to fetch")` maps to `{ ok: false, networkError: true, status: 0 }`. |
| HTTP 401 & 403 behavior | **PASS** | Both `401` and `403` return `{ ok: false, unauthorized: true, status }`; all three admin clients redirect via `router.replace("/admin/login")`. |
| Navigation away during active request | **PASS** | External `AbortController.abort()` cancels in-flight fetch cleanly with `{ ok: false, aborted: true }` without updating unmounted state. |
| Stale-response protection | **PASS** | Overlapping requests cancel the prior `AbortController` and guard state updates with `seq !== seqRef.current`. |
| Partial failure isolation (no misleading zeros) | **PASS** | `getDashboardOverview()` and `listAdminWorkshops()` use `Promise.allSettled`; failed KPI sections return `null` and render `"—"` instead of `0`. |

*Note: Live production fault injection against Production Appwrite was intentionally not performed to avoid disrupting production data or availability.*

---

## 4. Regression, Lint & Build Results

- **Targeted Test Suites (`node --env-file=.env.local --test`):** **65 / 65 passed** (`0` failed):
  - `tests/admin-dashboard-loading.test.mjs` (11/11)
  - `tests/phase-w3-workshops.test.mjs`
  - `tests/phase-w4-admin-ui.test.mjs`
  - `tests/phase2-access-control.test.mjs`
  - `tests/phase3-api-security.test.mjs`
  - `tests/phase5-5-login-resilience.test.mjs`
  - `tests/phase8-1-batch-a-security.test.mjs`
  - `tests/phase8-1-batch-b-security.test.mjs`
  - `tests/phase8-2-batch-c1-ui-reliability.test.mjs`
- **ESLint (`npm run lint`):** **PASS** — 0 errors, 12 pre-existing warnings (`load-tests/`, `AdminWorkshopsClient.js`, `WorkshopImagesManager.js`).
- **Production Build (`npm run build`):** **PASS** — Exited with code 0; 42/42 routes compiled and built.

---

## 5. Production Verification Evidence (`https://motherwood-toys.vercel.app`)

Verified after deploying commit `c14c28b` via Vercel Git integration:

- **`GET /` and `GET /workshops` (Public):** `0` console errors, `0` CSP violations.
- **`GET /admin` (Authenticated):** Loaded `MotherWood Dashboard` (8 products, 4 workshops). Response CSP header includes per-request `'nonce-...'` and `'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='`. **`0` `script-src-elem` violations.**
- **`GET /admin/products` (Authenticated):** Loaded all 8 products. **`0` `script-src-elem` violations.**
- **`GET /admin/workshops` (Authenticated):** Loaded all 4 workshops. **`0` `script-src-elem` violations.**
- **`GET /admin/login` (Unauthenticated, `isolatedContext`):** **`0` CSP violations** (only expected `401` on initial unauthenticated session check).

---

## 6. Remaining Limitations

1. **Extension-injected `script-src-attr` in Default Browser Profile:** Chrome DevTools in the default profile with the browser automation wrapper still logs `script-src-attr` from `javascriptExecutorFunc (VM...:19:15)` (`url: ""`). This is external to the application and does not occur in clean/isolated browser contexts.
2. **Mocked Fault Injection Scope:** Timeout, 500 recovery, 401/403, network failure, and abort/stale-response behaviors were verified via automated tests with mocks rather than live fault injection in production.
3. **Non-blocking Pre-existing Build/DevTools Notices:** `npm run build` logs two pre-existing `cacheComponents` cache-miss notices on `/` and `/workshops` (`getCachedPublicWorkshops`) without failing the build; Chrome DevTools also notes minor non-CSP advisories (missing `id`/`name` on filter inputs in `/admin/products` and `/admin/workshops`, and 2 lazy-loaded images without explicit dimensions on `/`).

