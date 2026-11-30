# Phase 7.3 Remediation: Redis-Free Preview Compatibility Audit
## MotherWood Toys | Upstash Redis Dependency & Fail-Closed Analysis

**Audit Date:** 2026-11-29  
**Mode:** Strictly Read-Only (Zero code changes, zero load/connectivity tests, zero Redis connections)  
**Conclusion:** **YES — Public `GET` pages and read-only APIs can safely run on Vercel Preview without `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN`, while all rate-limited write and admin-login routes fail closed with HTTP `503`.**

---

## 1. Files Inspected
- `src/lib/rateLimit.js` (lines 1–257)
- `src/app/api/enquiries/route.js` (lines 1–166)
- `src/app/api/workshops/[id]/registrations/route.js` (lines 1–122)
- `src/lib/appwrite/adminLogin.js` (lines 1–110)
- `src/app/api/settings/route.js`, `src/app/api/instagram/route.js`, `src/app/api/workshops/route.js`, `src/app/api/workshops/[id]/route.js`, `src/app/api/health/appwrite/route.js`
- `tests/phase2-access-control.test.mjs`, `tests/phase3-api-security.test.mjs`, `tests/phase5-5-login-resilience.test.mjs`, `tests/phase5-5-appwrite-resilience.test.mjs`, `tests/phase5-5-structured-logging.test.mjs`

---

## 2. Redis Initialization Behavior
- **Initialization Timing:** **Lazy, on-demand only** when `enforceRateLimit()` or `checkDuplicateSubmission()` is invoked at request time (`src/lib/rateLimit.js:60-88, 139, 217`).
- **Module Import & Startup:** Importing `src/lib/rateLimit.js` does **not** instantiate `Redis` or `Ratelimit` and does **not** throw at module import time or Next.js application startup when `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are absent.

---

## 3. Exact Behavior When Both Redis Variables Are Absent (Vercel Preview / `NODE_ENV=production`)
- `hasUpstashConfig()` (`src/lib/rateLimit.js:54-58`) returns `false`; `getRedisClient()` returns `null`.
- `enforceRateLimit()` (`lines 141-156`) checks `isProductionEnv()` (`NODE_ENV === "production"`, which is true on Vercel Preview), logs `rate_limit.unavailable` (`outcome: "fail_closed"`, `errorCategory: "missing_configuration"`, `httpStatus: 503`), and returns `{ allowed: false, unavailable: true, retryAfterSeconds: 60 }`.
- `checkDuplicateSubmission()` (`lines 219-222`) checks `isProductionEnv()` and returns `{ duplicate: false, unavailable: true }`.
- **Security Control Integrity:** Missing Redis credentials do **not** silently disable rate limiting or deduplication. The in-memory `devRateStore` / `devDedupeStore` fallbacks are strictly gated to `NODE_ENV !== "production"`.

---

## 4. Public `GET` Compatibility (Redis-Free Safe)
- **Zero Redis Dependency:** None of the public pages (`/`, `/products/[slug]`, `/privacy-policy`) or public `GET` APIs (`/api/settings`, `/api/instagram`, `/api/workshops`, `/api/workshops/[id]`, `/api/health/appwrite`) import or invoke `src/lib/rateLimit.js`.
- **Result:** All public `GET` routes and pages operate normally on Vercel Preview without Upstash Redis credentials (using Appwrite staging + Next.js `"use cache"` / Edge caching).

---

## 5. Write & Authentication Routes Behavior (Fail-Closed `503`)

| Route | Redis Calls | Behavior Without Redis Env Vars on Preview |
|---|---|---|
| `POST /api/enquiries` (`src/app/api/enquiries/route.js:13,16-25,52,108-117`) | `enforceRateLimit("enquiries")` (+ `"enquiry_uploads"` if file), `checkDuplicateSubmission()` | **Fails closed with HTTP `503`** (`Retry-After: 60`); zero Appwrite writes. |
| `POST /api/workshops/[id]/registrations` (`src/app/api/workshops/[id]/registrations/route.js:21,24-36,69-78`) | `enforceRateLimit("workshop_registrations")`, `checkDuplicateSubmission()` | **Fails closed with HTTP `503`** (`Retry-After: 60`); zero Appwrite writes. |
| `POST /api/admin/auth/login` (`src/lib/appwrite/adminLogin.js:89-105`) | `enforceRateLimit("admin_login")` | **Fails closed with HTTP `503`** (`Retry-After: 60`); zero Appwrite auth calls. |

---

## 6. Verified Findings vs. Assumptions
- **Verified:** Code inspection confirms zero Redis imports on public `GET` routes, lazy client creation, and fail-closed `503` on all 3 Redis-protected `POST` routes (`NODE_ENV=production`). Also empirically observed in Phase 6.5 Stage H2 (`POST /api/enquiries` with unset Redis env vars -> `503`).
- **Unverified (Not Executed Here):** Live Vercel Preview HTTP responses remain `302`-gated until Vercel Authentication is bypassed or disabled for Preview.

---

## 7. Recommendation for Safe Next Steps
1. Keep `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` **absent** from Vercel Preview (never copy production Upstash credentials to Preview).
2. Confirm Preview Appwrite env vars point exclusively to `motherwood-toys-staging` / `motherwood-database-staging` / `motherwood_media_staging`, and configure Vercel Protection Bypass for Automation (or disable Preview SSO).
3. Proceed **only** with read-only connectivity verification and read-only k6 tests (`smoke-test.js`, `public-read-test.js`, `product-browsing-test.js`) against Preview; keep `enquiry-write-test.js`, `workshop-registration-test.js`, and `admin-authenticated-test.js` disabled.

