# MotherWood Toys — Phase 5 Stage 5.5.3 Appwrite Resilience Report

**Project:** MotherWood Toys  
**Stage:** 5.5.3 – Appwrite Safe-Read Timeouts and Failure Handling (`P5-06` & `P5-07b`)  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**Baseline Commit:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b`  
**Status:** Local implementation & verification complete (Stage 5.5.2 + Stage 5.5.3; not committed, pushed, or deployed)x

---

## 1. Files Changed

- **Created:**
  - [src/lib/appwrite/readTimeout.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/readTimeout.js) — `APPWRITE_READ_TIMEOUTS`, `AppwriteReadTimeoutError`, `isAppwriteReadTimeoutError()`, `withReadTimeout()`, and `logAppwriteReadEvent()`.
  - [src/lib/appwrite/health.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/health.js) — `checkAppwriteHealth()` and `resetHealthCacheForTests()`.
  - [tests/phase5-5-appwrite-resilience.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase5-5-appwrite-resilience.test.mjs) — 9 mocked tests covering all 15 Stage 5.5.3 scenarios.
- **Modified:**
  - [src/lib/appwrite/adminAuth.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/adminAuth.js) — `requireAdmin()` wraps `account.get()` in `withReadTimeout` (`5000ms`), returning `503` on timeout.
  - [src/lib/appwrite/adminLogin.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/adminLogin.js) — Post-session `account.get()` wrapped in `withReadTimeout` (`5000ms`) with best-effort `deleteSession` cleanup on failure and `504`/`503` safe response (no cookie).
  - [src/app/api/health/appwrite/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/health/appwrite/route.js) — Delegates to `checkAppwriteHealth()`.
  - [src/lib/appwrite/cachedPublic.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/cachedPublic.js) — Wraps cached public reads in `withReadTimeout` (`8000ms`), preserving `throwOnError: true`.
  - [src/lib/appwrite/enquiries.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiries.js) — Adds `logAppwriteReadEvent()` in `resolveProductsMap()`, wraps non-search `listAdminEnquiries` `listRows` in `withReadTimeout` (`8000ms`), and adds optional `tablesDBOverride` on `createPublicEnquiry` for testing.
  - [src/lib/appwrite/workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js) — Adds `logAppwriteReadEvent()` in `getWorkshopSeatStats()`, wraps `listAdminWorkshops` `Promise.all` in `withReadTimeout` (`8000ms`), and adds optional `tablesDBOverride` on `createPublicWorkshopRegistration` for testing.

---

## 2. SDK Transport & Genuine Cancellation Assessment

- **Installed SDK:** `node-appwrite@32.3.0`.
- **Transport Inspection (`node_modules/node-appwrite/dist/client.js:777,795`):** `Client.call()` invokes `undici.fetch(uri, { ...options, redirect: "manual" })`. The SDK does **not** expose `setTimeout()`, a custom `fetch` hook, or an `AbortSignal` parameter.
- **Cancellation Limitation:** `withReadTimeout()` bounds the **caller's wait** via `Promise.race` + `setTimeout` (with `clearTimeout` in `finally`), rejecting with `AppwriteReadTimeoutError` after `timeoutMs`. It is **not** actual network cancellation: the underlying `undici` request may continue in flight until its socket completes or closes. Because `withReadTimeout()` is applied **strictly to safe, non-mutating reads**, an in-flight read completing in the background cannot duplicate writes or corrupt state.

---

## 3. Timeout Implementation & Scope

| Operation | Timeout | Wrapper |
|---|---:|---|
| `requireAdmin()` (`account.get()`) | `5000ms` | `withReadTimeout` |
| `handleAdminLogin()` (`account.get()`) | `5000ms` | `withReadTimeout` |
| `checkAppwriteHealth()` (`listRows`) | `5000ms` | `withReadTimeout` |
| `cachedPublic.js` (product, Instagram, workshops) | `8000ms` | `withReadTimeout` |
| `listAdminEnquiries()` (non-search `listRows`) & `listAdminWorkshops()` | `8000ms` | `withReadTimeout` |

### Intentionally Excluded Operations (No Timeout Wrapper / No Auto-Retry)

- `createPublicEnquiry()`
- `createPublicWorkshopRegistration()` (including `createTransaction`, `incrementRowColumn`, `createRow`, `updateTransaction`, `idempotencyKey`, and rollback)
- All admin create/update/delete operations, storage uploads/deletes, admin session creation (`POST /account/sessions/email` uses `AbortSignal.timeout(8000)` with no retry), and backup/restore scripts.

---

## 4. Behavior Verification

- **Admin Auth (`requireAdmin`):** On `AppwriteReadTimeoutError`, returns `{ ok: false, status: 503, error: "Authentication service is temporarily unavailable." }` and never authorizes or creates a fallback session.
- **Admin Login (`handleAdminLogin`):** If `account.get()` times out after session creation, attempts best-effort `userAccount.deleteSession({ sessionId: "current" })`, never issues a session cookie, and returns `504`. If `deleteSession` also fails due to Appwrite unavailability, the Appwrite session may remain orphaned until Appwrite expiry (no application cookie is issued).
- **Health Endpoint (`checkAppwriteHealth`):** Returns HTTP `503` with `Cache-Control: no-store` on timeout (`ERROR_CACHE_TTL_MS = 5000`), never caches timeouts as healthy, and preserves `15000ms` healthy caching.
- **Cached Public Reads:** Preserve `published: true` filters, cache tags/lifetimes, and `throwOnError: true` so timeouts throw and are never cached as empty results.
- **P5-07b Operational Logging:** `getWorkshopSeatStats()` and `resolveProductsMap()` preserve graceful degradation (`Map`) while calling `logAppwriteReadEvent()` (`service`, `operation`, `outcome`, `errorCategory`, `code`, `type` — zero PII/tokens).

---

## 5. Validation & Regression Results

- **`npm run lint`:** Passed (`eslint`, 0 errors, 0 warnings).
- **`npm run build`:** Passed (`Next.js 16.4.6 (Turbopack)`, 38/38 static/partial-prerendered pages generated).
- **Test Suites (`node --env-file=.env.local --test`):** **47 passed, 0 failed, 0 skipped** (`3353.29ms`):
  - `tests/phase2-access-control.test.mjs`: **6 / 6 passed**
  - `tests/phase3-api-security.test.mjs`: **7 / 7 passed**
  - `tests/phase5-3-database.test.mjs`: **6 / 6 passed**
  - `tests/phase5-4-enquiries.test.mjs`: **11 / 11 passed**
  - `tests/phase5-5-login-resilience.test.mjs`: **8 / 8 passed**
  - `tests/phase5-5-appwrite-resilience.test.mjs`: **9 / 9 passed**

---

## 6. Known Limitations & Unresolved Risks

- Caller-wait `withReadTimeout()` cannot abort `node-appwrite@32.3.0`'s underlying `undici` socket; under a prolonged Appwrite hang, background sockets remain open until TCP/undici timeout.
- Post-session `account.get()` timeout in `handleAdminLogin()` may leave an orphaned Appwrite session if `deleteSession()` cannot reach Appwrite, though no application session cookie is ever issued.

