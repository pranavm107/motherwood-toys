# Phase 6.1: Performance Baseline Report
## MotherWood Toys | Scalability & Performance Audit

**Audit Date:** 2026-11-29  
**Repository:** `pranavm107/motherwood-toys` (`/Users/pranavagneesh/motherwood-toys`)  
**Production Target:** `https://motherwood-toys.vercel.app`  
**Audit Mode:** Read-Only Investigation (Zero source/schema/production changes)  
**Target Engineering Goal:** Eventual validation under realistic load-test conditions (**Current Status: `NOT TESTED`**)

---

## 1. Executive Summary

MotherWood Toys is a Next.js `16.4.6` (React `19.3.0`, Turbopack) application hosted on Vercel, backed by Appwrite Cloud (`sgp.cloud.appwrite.io`, `node-appwrite@32.3.0`) for database/storage/authentication and Upstash Redis (`@upstash/redis@1.41.1`, `@upstash/ratelimit@2.2.3`) for distributed rate limiting and submission deduplication.

### Key Baseline Takeaways
1. **Reconciled API Surface:** The repository contains **30** `route.js` files (**30** unique URL patterns, **46** HTTP method handlers): **6** public APIs, **3** admin authentication APIs, **20** protected admin management APIs, and **1** health endpoint.
2. **Public Read Path Caching:** `next.config.mjs` enables `cacheComponents: true` and `partialPrefetching: true`. Public read helpers (`cachedPublic.js`, `cachedSettings.js`) use Next.js `"use cache"` (`cacheLife` / `cacheTag`), and public `GET` routes (`/api/settings`, `/api/instagram`, `/api/workshops`, `/api/health/appwrite`) emit `Cache-Control` `s-maxage` / `stale-while-revalidate` headers for Vercel Edge CDN caching, yielding **67–82 ms warm P50** in sequential production smoke probes (`smoke-benchmark-2026-11-29T08-55-27-016Z.json`).
3. **Smoke Benchmarks ≠ Concurrency Load Tests:** Existing measurements are 5-iteration sequential `GET` probes against a near-empty dataset (1 product, 1 product image, 0 enquiries/registrations noted in `PHASE_5_3_DATABASE_PERFORMANCE_COMPARISON.md:25`). They provide zero evidence of concurrent capacity.
4. **Key Scalability & Readiness Gaps:**
   - **Account-level quotas are `UNVERIFIED`:** Vercel, Appwrite Cloud, and Upstash plan tiers and monthly quotas require manual dashboard verification before large-scale load testing.
   - **Upstash Redis fail-closed write path (`src/lib/rateLimit.js`):** An intentional architectural design decision prioritizing abuse/spam protection over availability; introduces an availability risk where missing config or Redis errors/timeouts/quota exhaustion in production return HTTP `503` on `POST /api/enquiries`, `POST /api/workshops/[id]/registrations`, and `POST /api/admin/auth/login`.
   - **Uncached `GET /api/workshops/[id]`:** An optimization gap bypassing `use cache` and emitting no `Cache-Control` header; actual impact depends on measured workshop-detail traffic and backend load.
   - **Observability gaps:** Only **9 of 30** API route files emit `requestId` / `logger.*` logs, and **0** routes log per-request `durationMs`.

---

## 2. Application Architecture Overview

| Layer | Verified Technology / Version | Source Reference |
|---|---|---|
| Framework | Next.js `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`) | `package.json:18`, `next.config.mjs:74-76` |
| UI Library | React `19.3.0`, React DOM `19.3.0` | `package.json:20-21` |
| Styling & Icons | Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `lucide-react@1.81.0` | `package.json:17,24,27` |
| Animations | `framer-motion@14.14.0` (`MotionConfig` + `motion`) | `package.json:15`, `src/components/MotionPrimitives.js:3` |
| Hosting / CDN | Vercel (Edge CDN + Serverless Functions; no `vercel.json`, no `middleware.js`) | `reports/PHASE_5_2_PERFORMANCE_COMPARISON.md:6` |
| Database & Storage | Appwrite Cloud (`https://sgp.cloud.appwrite.io/v1`), `node-appwrite@32.3.0`, `appwrite@29.4.0` | `package.json:14,19`, `.env.example:2` |
| Rate Limiting & Dedupe | Upstash Redis (`@upstash/redis@1.41.1`, `@upstash/ratelimit@2.2.3`) | `package.json:12-13`, `src/lib/rateLimit.js:2-3` |
| Backup (Offline/CI) | `googleapis@178.0.0`, AES-256-GCM encrypted Google Drive backup | `package.json:16`, `src/lib/backup/crypto.mjs` |

### Initial & Current Working Tree State (Preserved)
Recorded via `git status`:
- **Modified:** `.gitignore`, `scripts/restore-appwrite.mjs`
- **Untracked:** Historical `reports/PHASE_*.md`, `reports/production-schema-export.json`, `reports/smoke-benchmark-*.json`, `scripts/recreate-staging-schema.mjs`, `scripts/verify-drive-backup.mjs`, `scripts/verify-staging-restore.mjs`, `tests/phase5-7-1-*.test.mjs`, and `reports/PHASE_6_1/`.

---

## 3. Existing Performance Measurements

### 3.1 Historical Production Baseline (Phase 5.1, 2026-11-28)
Source: `reports/PHASE_5_PERFORMANCE_TEST_RESULTS.md:18-27` (5 sequential `GET` probes against `https://motherwood-toys.vercel.app` before Stage 5.2 caching):

| Endpoint | Status | Payload | Avg | P50 | P95 |
|---|---:|---:|---:|---:|---:|
| `/` | 200 | 151,136 B | 204 ms | 100 ms | 613 ms |
| `/products/koala-swing` | 200 | 86,799 B | 1,954 ms | 1,251 ms | 4,975 ms |
| `/api/workshops` | 200 | 26 B | 1,008 ms | 685 ms | 1,957 ms |
| `/api/instagram` | 200 | 22 B | 696 ms | 553 ms | 1,263 ms |
| `/api/settings` | 200 | 1,837 B | 566 ms | 568 ms | 588 ms |
| `/api/health/appwrite` | 200 | 32 B | 334 ms | 101 ms | 1,257 ms |

### 3.2 Latest Production Smoke Benchmark (2026-11-29T08:55:27Z)
Source: `reports/smoke-benchmark-2026-11-29T08-55-27-016Z.json` (1 initial observation + 5 sequential warm `GET` runs against `https://motherwood-toys.vercel.app`):

| Endpoint | Initial Obs (ms) | Initial `x-vercel-cache` | Warm Runs (ms) | Warm P50 | Warm P95 | Payload |
|---|---:|---|---|---:|---:|---:|
| `/` | 1,154.88 | `PRERENDER` | `[87.51, 91.47, 291.96, 342.41, 349.12]` | 291.96 ms | 349.12 ms | 151,127 B |
| `/products/koala-swing` | 527.55 | `PRERENDER` | `[70.53, 71.16, 73.62, 85.57, 86.10]` | 73.62 ms | 86.10 ms | 76,952 B |
| `/api/health/appwrite` | 788.95 | `MISS` | `[65.18, 68.48, 68.87, 72.31, 79.32]` | 68.87 ms | 79.32 ms | 32 B |
| `/api/workshops` | 667.30 | `MISS` | `[64.71, 66.12, 67.06, 82.26, 87.23]` | 67.06 ms | 87.23 ms | 26 B |
| `/api/instagram` | 503.52 | `PRERENDER` | `[64.00, 64.62, 82.18, 82.94, 222.96]` | 82.18 ms | 222.96 ms | 22 B |
| `/api/settings` | 491.13 | `PRERENDER` | `[63.72, 66.39, 71.29, 71.61, 74.75]` | 71.29 ms | 74.75 ms | 1,837 B |
| `/api/admin/overview` (unauth `401`) | 429.30 | `MISS` | `[300.97, 306.54, 306.67, 308.31, 416.36]` | 306.67 ms | 416.36 ms | 47 B |
| `/api/admin/enquiries` (unauth `401`) | 310.00 | `MISS` | `[275.84, 301.35, 306.60, 331.03, 340.02]` | 306.60 ms | 340.02 ms | 47 B |

### 3.3 Unmeasured Metrics (Explicit Gaps)
- **Write-path latency & concurrency:** `POST /api/enquiries` (JSON & multipart upload), `POST /api/workshops/[id]/registrations` (TablesDB transaction), and `POST /api/admin/auth/login` have no production latency or concurrency baseline.
- **Authenticated admin latency:** Admin routes only have unauthenticated `401` measurements (~307 ms warm P50).
- **Cache-miss origin latency under realistic dataset size:** Production Appwrite currently holds minimal test data (`PHASE_5_3_DATABASE_PERFORMANCE_COMPARISON.md:25`); behavior with 1,000+ enquiries or 100+ products is unmeasured.
- **P99 latency, error rate under load, and saturation thresholds:** Not measured.

---

## 4. API Performance Findings

- **Public Read APIs (4 routes):** `/api/settings`, `/api/instagram`, `/api/workshops` use Next.js `"use cache"` data helpers (`cachedSettings.js`, `cachedPublic.js`) and emit `Cache-Control` `s-maxage` / `stale-while-revalidate` headers. **Gap:** `GET /api/workshops/[id]` (`src/app/api/workshops/[id]/route.js`) bypasses `use cache` and emits no `Cache-Control` header.
- **Public Write APIs (2 routes):** `POST /api/enquiries` and `POST /api/workshops/[id]/registrations` execute Upstash Redis rate-limit + `SET NX EX` dedupe checks (failing closed with `503` on Redis unavailability/error) before Appwrite writes.
- **Health API (1 route):** `GET /api/health/appwrite` caches status in-memory (15s/5s) and at Edge (`s-maxage=15`), but `checkAppwriteHealth()` omits `Query.limit(1)`.
- **Admin Auth (3 routes) & Protected Admin APIs (20 routes):** Enforce `Cache-Control: private, no-store` (`next.config.mjs:64-71`). `requireAdmin()` runs a live Appwrite `account.get()` (`5,000 ms` timeout) per request. `/api/admin/overview` runs 6 parallel Appwrite calls; `/api/admin/enquiries` runs 5 parallel summary queries when `includeSummary=true`.

---

## 5. Frontend & Next.js Rendering Findings

- **Static / Partial Prerendering:** `next.config.mjs:74-75` enables `cacheComponents: true` and `partialPrefetching: true`. `/products/[slug]` defines `generateStaticParams()` for 8 slugs with `<Suspense>`. All 6 admin pages set `export const instant = false;`.
- **Client Component Footprint:** **27 of 28** `.js` files in `src/components/` have `"use client"` (only `InstagramIcon.js` does not). Not all 27 carry equal bundle weight, but static sections (`BrandSections`, `CustomCreationsSection`, `Footer`, static hero markup) unnecessarily ship client JS, and `MotionPrimitives.js:3` imports full `motion` from `framer-motion@14.14.0` inside `RootLayout`.
- **Client Fetch Waterfalls:** `InstagramSection.js:14-30` fetches `/api/instagram` on mount; `PublicWorkshopsList.js:60-62` fetches `/api/workshops` on mount.
- **Settings Cache Resilience:** `getPublicSettings()` (`src/lib/appwrite/settings.js:394`) catches Appwrite errors and returns defaults, allowing `getCachedPublicSettings()` to cache fallback defaults for `"minutes"`.

---

## 6. Database & Storage Performance Findings

Verified from `reports/production-schema-export.json`: **8 tables, 61 columns, 28 indexes**.
- **Public media** (`prd-`, `wrk-`, `igg-`) is served directly from Appwrite Storage or via `next/image`, bypassing Next.js API routes.
- **Private attachments** (`ref-`) are served only through authenticated admin routes, buffering up to `5 MB` via `storage.getFileDownload()`.
- **Timeout limitation:** `withReadTimeout()` (`src/lib/appwrite/readTimeout.js:6-10`) bounds caller wait (`5,000 ms` / `8,000 ms`) via `Promise.race`, but cannot cancel underlying `node-appwrite@32.3.0` `undici.fetch()` sockets.

---

## 7. Monitoring & Observability Findings

- **Structured Logger (`src/lib/logger.js`):** Dependency-free JSON logger with strict `ALLOWED_LOG_FIELDS` allowlist and PII/secret redaction.
- **Coverage Gap:** Only **9 of 30** API route files call `getOrCreateRequestId()` / `logger.*` (`/api/enquiries`, `/api/admin/overview`, `/api/admin/enquiries`, `/api/admin/products`, `/api/admin/products/[id]`, `/api/admin/products/[id]/images`, `/api/admin/workshops`, `/api/admin/instagram`, `/api/admin/settings`). **0** routes log per-request `durationMs`.

---

## 8. Concurrent-User & Capacity Terminology

Future load-test plans and capacity claims must separate these metrics precisely:

| Metric | Definition | Future Test Requirement |
|---|---|---|
| **Virtual Users (VUs)** | Simulated active users executing a defined test journey | Specify VU count and think time |
| **Active Sessions** | Simultaneous user sessions (may be idle between requests) | Specify session behavior |
| **Concurrent Requests** | HTTP requests simultaneously in-flight at app/backend | Measure actual peak overlap |
| **Requests Per Second (RPS)** | Rate of incoming HTTP requests per second | Record achieved arrival/request rate |
| **Throughput** | Successfully completed requests per second | Record achieved success rate |
| **Arrival Rate** | Rate at which new user iterations/requests start | Specify open vs. closed workload model |
| **Test Duration** | Length of sustained steady-state traffic | Specify ramp-up + steady-state duration |
| **Error Rate** | Failed requests divided by total requests | Record percentage (distinguishing `429` vs `5xx`) |
| **Latency** | `p50`, `p95`, `p99` response times | Record milliseconds |

> **Clarification:** 10,000 virtual users or 10,000 active sessions does **not** equal 10,000 simultaneous HTTP requests or 10,000 RPS.  
> **Future Capacity Claim Template (Unfilled — Current Status: `NOT TESTED`):**  
> *"MotherWood Toys sustained [X] virtual users, [Y] requests per second, and [Z] simultaneous in-flight HTTP requests for [duration], with [error rate] and [p95 latency], under the documented staging configuration."*

---

## 9. Phase 6.1 Correction and Verification Summary

1. **Inconsistencies Identified:**
   - Earlier drafts reported **29** API route files (`6` public + `3` auth + `19` admin + `1` health = 29), whereas filesystem inspection found **30** `route.js` files (**20** protected admin APIs, **46** total HTTP methods).
   - Earlier drafts conflated Next.js `"use cache"` data caching with Next.js route response caching and Vercel Edge CDN caching.
   - Earlier `BOTTLENECK_AND_RISK_ASSESSMENT.md` grouped `F-01` (unverified quotas) and `F-02` (fail-closed Redis) as blanket load-test blockers without distinguishing bounded staging smoke tests from large-scale load tests, and did not separate Finding Classification (`CONFIRMED ISSUE` / `POTENTIAL ISSUE` / `UNVERIFIED RISK` / `OPTIMIZATION OPPORTUNITY` / `INFORMATIONAL`) from Severity.
   - Earlier `INFRASTRUCTURE_LIMITS_REGISTER.md` needed explicit distinction between documented tier limits and `UNVERIFIED` account-specific plans/quotas, plus full metadata (unit, plan, hard limit vs. quota, verification requirement).
   - Component count was corrected from "all 27 components" to **27 of 28** files in `src/components/` (`InstagramIcon.js` is not `"use client"`), and `requestId`/`logger` coverage was verified at **9 of 30** route files.
2. **Corrections Made:**
   - Reconciled all 5 documents to **30** route files (**30** patterns, **46** HTTP methods).
   - Added a 5-layer caching architecture breakdown and 9-row Cache Classification Matrix.
   - Standardized the Infrastructure Limits Register with explicit evidence classifications and manual verification steps.
   - Added precise VU / Active Session / Concurrent Requests / RPS / Throughput / Arrival Rate definitions and the unfilled capacity claim template.
   - Reclassified all findings (`F-01`–`F-13`) with separate Classification and Severity, and split Load-Testing Readiness into 7 dimensions (separating bounded staging smoke tests from large-scale load tests).
3. **What Remains Unverified:**
   - Vercel plan, current function region, and monthly bandwidth/invocation usage.
   - Appwrite Cloud plan, monthly DB read/write quotas, and storage usage.
   - Upstash Redis plan, region, monthly command quota, and spending cap configuration.
4. **Conclusions That Changed:**
   - **Load-Testing Readiness:** Refined from a blanket `NOT READY FOR LOAD TESTING` to: **Conditionally ready for bounded, isolated staging smoke tests** (once staging env + cost caps are provisioned), while **NOT READY for large-scale (1,000–10,000+ VU) load testing** until quotas, observability, and Upstash/endpoint gaps are resolved.
5. **Phase 6.1 Recommendation Changed?**
   - **No change in direction:** Still recommend proceeding to **Phase 6.2 (Frontend Performance)** and **Phase 6.3 (Backend Optimization & Caching)** while completing manual dashboard quota checks in parallel prior to Phase 6.5 staging load tests.
