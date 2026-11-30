# Phase 6.3: Backend Architecture Audit
## MotherWood Toys | Read-Only Backend Audit (Pre-Optimization)

**Audit Date:** 2026-11-29  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Stack:** Next.js `16.4.6` (App Router, Turbopack), `node-appwrite@32.3.0`, `@upstash/redis@1.41.1`, `@upstash/ratelimit@2.2.3`

---

## 1. Verified API Surface
Filesystem inspection of `src/app/api/` confirms:
- **Total Route Files:** **30** `route.js` files (**30** unique URL patterns, **46** HTTP method handlers)
  - **Public APIs:** 6 files, 6 patterns, 6 methods (`GET` x4, `POST` x2)
  - **Admin Authentication:** 3 files, 3 patterns, 3 methods (`GET` x1, `POST` x2)
  - **Protected Admin APIs:** 20 files, 20 patterns, 36 methods
  - **Health / Monitoring:** 1 file, 1 pattern, 1 method (`/api/health/appwrite`)

---

## 2. Revalidation of Phase 6.1 Observations Against Current Source

| Observation | Verified Status | Evidence |
|---|---|---|
| `30` route files / `46` HTTP methods | **CONFIRMED** | Filesystem scan of `src/app/api/**/route.js` |
| Only `9 of 30` route files emit `requestId` / `logger.*` | **CONFIRMED** | `/api/enquiries` + 8 admin routes; 0 routes log per-request `durationMs` |
| `requireAdmin()` performs Appwrite `account.get()` per request | **CONFIRMED** | `src/lib/appwrite/adminAuth.js:124-224` (`5,000 ms` timeout) |
| `/api/health/appwrite` omits `Query.limit(1)` | **CONFIRMED** | `src/lib/appwrite/health.js:43-48` (`queries: []` fetches up to 25 rows) |
| `/api/workshops/[id]` lacks caching | **CONFIRMED** | `src/app/api/workshops/[id]/route.js` (no `use cache`, no `Cache-Control`) |
| `getPublicSettings()` swallows errors | **CONFIRMED** | `src/lib/appwrite/settings.js:394-396` (causes `use cache` to cache defaults on transient error) |
| `listAdminProducts()` hardcodes `Query.limit(100)` | **CONFIRMED** | `src/lib/appwrite/products.js:299` (JS-only pagination/search) |
| `listAdminEnquiries()` scans up to 1,000 rows on search | **CONFIRMED** | `src/lib/appwrite/enquiries.js:307-309` (server-side offset when `!term`; 5-query summary) |
| `getAppwriteServer()` creates new SDK clients per call | **CONFIRMED** | `src/lib/appwrite/server.js:4-24` |
| Upstash Redis used only for rate limiting & dedupe | **CONFIRMED** | `src/lib/rateLimit.js` (`enforceRateLimit`, `checkDuplicateSubmission`) |
| `withReadTimeout()` uses `Promise.race` without `AbortSignal` | **CONFIRMED** | `src/lib/appwrite/readTimeout.js:6-10` (`node-appwrite@32.3.0` limitation) |

---

## 3. Prioritized Phase 6.3 Optimization Targets

1. **High-Impact / Low-Risk Caching:** Add `"use cache"` (`30s` `cacheLife`, `"workshops"` tag) + `Cache-Control` to `GET /api/workshops/[id]`, and fix `getCachedPublicSettings({ throwOnError: true })` so transient Appwrite errors are never cached as defaults.
2. **Database Query Efficiency:** Add `Query.limit(1)` to `checkAppwriteHealth()`, and refactor `listAdminProducts()` to use true server-side offset pagination when `!term` and bounded cursor scanning when `term` is active (preventing silent 100-row truncation).
3. **Stateless Client Reuse:** Cache `getAppwriteServer()` SDK client instances at module level when configuration is unchanged.
4. **Backend Observability:** Introduce safe, PII-free `durationMs` + `X-Request-ID` telemetry across public and admin API routes.

