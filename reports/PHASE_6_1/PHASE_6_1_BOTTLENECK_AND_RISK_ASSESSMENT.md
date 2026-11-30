# Phase 6.1: Bottleneck and Risk Assessment
## MotherWood Toys | Reconciled API Inventory, Database Audit, Statelessness & Findings

**Audit Date:** 2026-11-29  
**Scope:** All **30** `route.js` files (**30** unique patterns, **46** HTTP methods) under `src/app/api/`, 8 Appwrite tables (`reports/production-schema-export.json`), `src/lib/**`, `src/components/**`

---

## 1. Reconciled API Endpoint Inventory

### 1.1 Route Count Summary (Verified from Filesystem `src/app/api/`)

| Route Category | Route Files | Unique Route Patterns | HTTP Methods |
|---|---:|---:|---:|
| Public APIs | 6 | 6 | 6 |
| Admin Authentication | 3 | 3 | 3 |
| Protected Admin APIs | 20 | 20 | 36 |
| Health / Monitoring | 1 | 1 | 1 |
| **Total** | **30** | **30** | **46** |

> *Reconciliation Note:* Earlier Phase 6.1 drafts reported 29 route files (counting 19 protected admin routes due to an off-by-one tally). Filesystem verification confirms **20** protected admin `route.js` files (**30** total `route.js` files, **46** HTTP method handlers).

### 1.2 Public & Health APIs (7 Route Files, 7 Methods)

| Path | Methods | Auth | Appwrite Ops | Redis Ops | Rate Limit | Cache Behavior |
|---|---|---|---|---|---|---|
| `/api/settings` | `GET` | Public | `site_settings` `listRows(100)` | None | None | `use cache` (`minutes`) + `s-maxage=60, swr=300` |
| `/api/instagram` | `GET` | Public | `instagram_posts` `listRows(24)` | None | None | `use cache` (`minutes`) + `s-maxage=60, swr=300` |
| `/api/workshops` | `GET` | Public | `workshops` `listRows(50)` + `getWorkshopSeatStats` | None | None | `use cache` (`30s`) + `s-maxage=30, swr=30` |
| `/api/workshops/[id]` | `GET` | Public | `workshops` `listRows(1)` + `getWorkshopSeatStats` | None | None | **Uncached** (no `use cache`, no `Cache-Control`) |
| `/api/workshops/[id]/registrations` | `POST` | Public | `getRow` + optional idem `getRow` + TablesDB txn + `revalidateTag` | `enforceRateLimit` + `SET NX EX` | `5 / 15m` per IP | Dynamic (`POST`) |
| `/api/enquiries` | `POST` | Public | Optional `storage.createFile` (≤5 MB) + `enquiries` `createRow` | `enforceRateLimit` (1–2x) + `SET NX EX` | `5 / 15m` per IP (+ upload limit) | Dynamic (`POST`) |
| `/api/health/appwrite` | `GET` | Public | `products` `listRows(queries: [])` | None | None | 15s/5s memory cache + `s-maxage=15` |

### 1.3 Admin Authentication APIs (3 Route Files, 3 Methods)

| Path | Methods | Auth | Appwrite Ops | Redis Ops | Cache Behavior |
|---|---|---|---|---|---|
| `/api/admin/auth/login` | `POST` | Public (Rate-limited) | `fetch` `/account/sessions/email` (8s) + `account.get()` | `enforceRateLimit("admin_login")` (`5 / 15m`) | Dynamic (`POST`) |
| `/api/admin/auth/logout` | `POST` | Admin Cookie + CSRF | `account.deleteSession("current")` | None | Dynamic (`POST`) |
| `/api/admin/auth/session` | `GET` | `requireAdmin()` | `account.get()` (5s timeout) | None | `private, no-store` |

### 1.4 Protected Admin Management APIs (20 Route Files, 36 Methods — All `requireAdmin()` + `private, no-store`)

| Group | Path | Methods | Key Appwrite Ops & Notes |
|---|---|---|---|
| **Overview** | `/api/admin/overview` | `GET` | **6 parallel calls** (`products` x2, `product_images`, `enquiries`, `workshops`, `storage.listFiles`) |
| **Products** | `/api/admin/products` | `GET`, `POST` | `GET`: `listRows(limit(100))` + JS filter + `listImagesForProducts`. `POST`: `createRow` + `revalidateTag` |
| **Products** | `/api/admin/products/[id]` | `GET`, `PATCH`, `DELETE` | `getRow`/`updateRow`/`deleteRow` + cascade image delete + `revalidateTag` |
| **Products** | `/api/admin/products/[id]/images` | `POST`, `DELETE` | `storage.createFile`/`deleteFile` + `product_images` + `revalidateTag` |
| **Enquiries** | `/api/admin/enquiries` | `GET` | **5 parallel summary queries** (`includeSummary=true`) + paginated `listRows` (or 1,000-row scan on search) + `resolveProductsMap` |
| **Enquiries** | `/api/admin/enquiries/[id]` | `GET`, `PATCH` | `getRow` / `updateRow` + `resolveProductsMap` |
| **Enquiries** | `/api/admin/enquiries/[id]/notes` | `GET`, `POST` | `enquiry_notes` `listRows` / `createRow` |
| **Enquiries** | `/api/admin/enquiries/[id]/notes/[noteId]` | `PATCH`, `DELETE` | `enquiry_notes` `updateRow` / `deleteRow` |
| **Enquiries** | `/api/admin/enquiries/[id]/attachments/[fileId]` | `GET` | `getRow` + `storage.getFile` + `storage.getFileDownload` (≤5 MB buffered) |
| **Workshops** | `/api/admin/workshops` | `GET`, `POST` | `GET`: `listRows` + `getWorkshopSeatStats`. `POST`: `createRow` + `revalidateTag` |
| **Workshops** | `/api/admin/workshops/[id]` | `GET`, `PATCH`, `DELETE` | `getRow`/`updateRow`/`deleteRow` + `revalidateTag` |
| **Workshops** | `/api/admin/workshops/[id]/image` | `POST` | `storage.createFile` + `updateRow` + `revalidateTag` |
| **Workshops** | `/api/admin/workshops/[id]/registrations` | `GET` | `getRow` + `listAdminWorkshopRegistrations` (supports `format=csv`) |
| **Workshops** | `/api/admin/workshops/[id]/registrations/[registrationId]` | `PATCH` | TablesDB transaction + `revalidateTag("workshops")` |
| **Instagram** | `/api/admin/instagram` | `GET`, `POST` | `listRows` / `createRow` + `revalidateTag("instagram")` |
| **Instagram** | `/api/admin/instagram/[id]` | `GET`, `PATCH`, `DELETE` | `getRow`/`updateRow`/`deleteRow` + `revalidateTag("instagram")` |
| **Instagram** | `/api/admin/instagram/[id]/image` | `POST` | `storage.createFile` + `updateRow` + `revalidateTag("instagram")` |
| **Media** | `/api/admin/media` | `GET`, `POST` | `storage.listFiles` / `storage.createFile` (≤5 MB) |
| **Media** | `/api/admin/media/[fileId]` | `GET`, `DELETE` | `GET`: `getFileDownload` (≤5 MB buffered). `DELETE`: `storage.deleteFile` |
| **Settings** | `/api/admin/settings` | `GET`, `PATCH` | `site_settings` `listRows(100)` / sequential row upserts + `revalidateTag("site-settings")` |

---

## 2. Database Schema & Statelessness Summary

- **Schema (`reports/production-schema-export.json`):** 8 tables, 61 columns, 28 indexes (`products`: 5, `product_images`: 3, `enquiries`: 5, `workshops`: 3, `workshop_registrations`: 5, `instagram_posts`: 3, `site_settings`: 1, `enquiry_notes`: 3).
- **Statelessness:** **MOSTLY STATELESS.** Auth, DB, Storage, and Rate Limiting/Dedupe are externalized. Only `cachedHealth` (`health.js:14`, 15s/5s TTL) and singleton Redis client handles (`rateLimit.js:39-40`) are in-process.

---

## 3. Upstash Redis Failure-Mode Analysis (`src/lib/rateLimit.js`)

Exact code-path verification of `enforceRateLimit()` (`lines 129-203`) and `checkDuplicateSubmission()` (`lines 210-257`):

| Condition | Code Path | Production Behavior | HTTP Response |
|---|---|---|---|
| **Missing env config** (`UPSTASH_REDIS_REST_URL` / `TOKEN`) | `rateLimit.js:141-156, 219-222` | Logs `rate_limit.unavailable` (`outcome: "fail_closed"`), returns `unavailable: true` | **503** |
| **Redis error / timeout / auth error / quota exhaustion** | `try { ... } catch` (`rateLimit.js:184-202, 245-256`) | All thrown SDK/HTTP errors are caught uniformly; logs `rate_limit.redis_error` / `dedupe.redis_error` (`outcome: "fail_closed"`), returns `unavailable: true` | **503** |
| **Rate limit exceeded** (`!result.success`) | `rateLimit.js:174-183` | Returns `allowed: false, unavailable: false, retryAfterSeconds` | **429** |
| **Duplicate submission** (`SET NX EX` returns `null`) | `rateLimit.js:239-244` | Returns `duplicate: true, unavailable: false` | **409** |

---

## 4. Reassessed Findings Register

> **Classification Key:** `CONFIRMED ISSUE` | `POTENTIAL ISSUE` | `UNVERIFIED RISK` | `OPTIMIZATION OPPORTUNITY` | `INFORMATIONAL`  
> **Severity Key:** `CRITICAL` | `HIGH` | `MEDIUM` | `LOW` | `INFORMATIONAL`

| ID | File Path & Evidence | Classification | Severity | Impact | Blocks Staging Smoke? | Blocks Large-Scale Load Test? | Target Phase |
|---|---|---|---|---|---|---|---|
| **F-01** | External dashboards inaccessible (`PHASE_6_1_INFRASTRUCTURE_LIMITS_REGISTER.md`) | **UNVERIFIED RISK** | **HIGH** | Unknown Vercel/Appwrite/Upstash plans could hit Free/Hobby hard stops or unexpected overage bills | No (if isolated staging caps set) | **YES** | Phase 6.5 (Pre-test) |
| **F-02** | `src/lib/rateLimit.js:141-256` (fail-closed `503` on missing config or any Redis error) | **CONFIRMED ISSUE** (Intentional architectural design decision with availability risk) | **HIGH** | Prioritizes abuse/spam protection over availability: any Redis outage, timeout, or quota exhaustion causes HTTP `503` across all public writes & admin login | No (bounded volume) | **YES** (for write-path tests) | Phase 6.3 |
| **F-03** | `src/app/api/workshops/[id]/route.js` (no `use cache`, no `Cache-Control`) | **CONFIRMED ISSUE** (Optimization gap) | **HIGH** | Every request queries Appwrite `workshops` + `workshop_registrations`; actual impact depends on measured workshop-detail traffic and backend load | No | **YES** (if route in scope) | Phase 6.3 |
| **F-04** | `src/components/*` (27/28 `"use client"`), `MotionPrimitives.js:3` (full `motion`), `InstagramSection.js:16` & `PublicWorkshopsList.js:47` (`useEffect` fetch) | **OPTIMIZATION OPPORTUNITY** | **MEDIUM** | Unnecessary client hydration JS & client-side API waterfalls (bundle impact varies by component; needs CWV/bundle measurement) | No | No | Phase 6.2 |
| **F-05** | `src/app/api/**` (9/30 routes emit `requestId`/`logger`, 0 routes log per-request `durationMs`) | **CONFIRMED ISSUE** | **MEDIUM** | Insufficient telemetry to diagnose Appwrite vs. Upstash vs. cold-start latency during load tests | No | **YES** | Phase 6.3 |
| **F-06** | `src/lib/appwrite/settings.js:394-396` (swallows errors in `getAllSettings()`) | **POTENTIAL ISSUE** | **MEDIUM** | Transient Appwrite error during cache miss caches default settings for `"minutes"` | No | No | Phase 6.3 |
| **F-07** | `src/lib/appwrite/health.js:43-48` (`queries: []` without `Query.limit(1)`) | **OPTIMIZATION OPPORTUNITY** | **LOW** | Fetches up to 25 product rows on health cache misses | No | No | Phase 6.3 |
| **F-08** | `src/lib/appwrite/products.js:299` (`Query.limit(100)` + JS search filter) | **CONFIRMED ISSUE** | **MEDIUM** | Admin product pagination/search breaks past 100 products | No | No | Phase 6.4 |
| **F-09** | `src/lib/appwrite/enquiries.js:190-272, 307-309` (5-query summary + 1,000-row search scan cap) | **POTENTIAL ISSUE** | **MEDIUM** | Search misses records >1,000 rows; admin page generates 5–6 Appwrite reads | No | No | Phase 6.4 |
| **F-10** | `src/lib/appwrite/readTimeout.js:6-10` (`Promise.race` without `AbortSignal`) | **POTENTIAL ISSUE** | **MEDIUM** | Lingering sockets remain in-flight on Appwrite saturation | No | No | Phase 6.3 / Monitor |
| **F-11** | `src/lib/appwrite/server.js:4-24` (new SDK clients per call) | **OPTIMIZATION OPPORTUNITY** | **LOW** | Minor per-call object allocation overhead | No | No | Phase 6.3 |
| **F-12** | `src/lib/appwrite/adminAuth.js:124-224` (`account.get()` per admin request) | **INFORMATIONAL** | **LOW** | Extra Appwrite Auth call per admin API request (low-volume admin traffic) | No | No | Backlog |
| **F-13** | `src/app/page.js:1,12` (homepage uses static `PRODUCTS`) | **INFORMATIONAL** | **INFORMATIONAL** | Insulates `/` from Appwrite `products` table reads | No | No | N/A |

---

## 5. Load-Testing Readiness Assessment (7 Dimensions)

| Readiness Dimension | Status | Assessment |
|---|---|---|
| 1. Repository & Application Readiness | **READY FOR STAGING SMOKE** | Build passes (`next build`), unit/security tests exist, stateless architecture. |
| 2. Security & Data-Integrity Readiness | **READY** | PII-safe logging, fail-closed rate limiting, CSRF/auth guards, private attachment isolation. |
| 3. Staging Environment Readiness | **NOT VERIFIED / PENDING** | Staging Appwrite restore scripts exist (`scripts/recreate-staging-schema.mjs`), but dedicated staging Vercel/Upstash/Appwrite quotas & seed data must be confirmed. |
| 4. Infrastructure Quota Readiness | **UNVERIFIED** | Production & staging plan tiers, spending caps, and monthly quotas require manual dashboard verification (`F-01`). |
| 5. Observability Readiness | **NOT READY FOR LARGE-SCALE** | Missing per-request `durationMs` logging (`F-05`) and external APM/log drain verification. |
| 6. Load-Generator Readiness | **NOT READY** | Only sequential `smoke-benchmark.mjs` (`n=5`) exists; no k6/Artillery concurrency scripts yet. |
| 7. Production Isolation Readiness | **REQUIRED BEFORE TESTING** | Must ensure staging load tests target isolated staging URL/DB/Redis, never production. |

### Overall Load-Testing Classification
- **Bounded, Isolated Staging Smoke Tests:** **CONDITIONALLY READY** (once isolated staging env + cost caps are confirmed).
- **Large-Scale Load Testing (1,000–10,000+ VUs):** **NOT READY** until `F-01`, `F-02`, `F-03`, `F-05`, and Phase 6.5 staging/load-generator setup are completed.
- **10,000+ Concurrent User Status:** **`NOT TESTED`**.
