# Phase 6.1: Optimization Backlog
## MotherWood Toys | Phased Scalability Engineering Roadmap (Phases 6.2–6.6)

**Audit Date:** 2026-11-29  
**Note:** This backlog defines recommended engineering tasks for future phases. **No tasks have been implemented in Phase 6.1.**

---

## Phase 6.2: Frontend Performance

| Task ID | Description | Priority | Reason | Expected Benefit | Dependencies | Risk | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **P62-00** | Run Next.js bundle analysis and Core Web Vitals (LCP, INP, CLS, TBT) baseline measurement | HIGH | Quantify actual JS weight across the 27 `"use client"` components (`F-04`) before refactoring | Data-driven targeting of highest-impact bundle reductions | None | Low | Bundle report and CWV baseline recorded for `/` and `/products/[slug]` |
| **P62-01** | Replace full `motion` import in `src/components/MotionPrimitives.js:3` with `LazyMotion` + `domAnimation` + `m` | MEDIUM | `MotionPrimitives.js` wraps `RootLayout` in `MotionConfig` + full `motion` bundle (`F-04`) | Reduces shared client JS bundle size across all public pages | P62-00 | Low | Shared chunk size decreases; all animations respect `reducedMotion="user"` |
| **P62-02** | Convert non-interactive sections (`BrandSections`, `CustomCreationsSection`, `Footer`, static hero markup) from `"use client"` to Server Components | MEDIUM | 27 of 28 files in `src/components/` carry `"use client"` (`F-04`) | Reduces client hydration JS and improves LCP/TBT | P62-00, P62-01 | Low | Non-interactive components omit `"use client"`; `npm run build` and UI tests pass |
| **P62-03** | Eliminate client-side `useEffect` fetch waterfall in `InstagramSection.js:16` (pass cached SSR data or stream via `<Suspense>`) | MEDIUM | `InstagramSection` fetches `/api/instagram` on mount after hydration (`F-04`) | Faster render and fewer client API round-trips | None | Low | Homepage renders Instagram cards via server/cached data without initial client `/api/instagram` fetch |
| **P62-04** | Pass initial cached workshops into `PublicWorkshopsList.js:47` via Server Component + `<Suspense>` | MEDIUM | `PublicWorkshopsList` fetches `/api/workshops` on mount (`F-04`) | Eliminates loading skeleton flash and reduces initial client API round-trips | None | Low | Workshops render immediately on SSR/streaming; client refresh still works after registration |

---

## Phase 6.3: Backend Optimization and Caching

| Task ID | Description | Priority | Reason | Expected Benefit | Dependencies | Risk | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **P63-01** | Add `"use cache"` (`cacheLife` + `cacheTag("workshops")`) and `Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=30` to `GET /api/workshops/[id]` | HIGH | `src/app/api/workshops/[id]/route.js` is currently completely uncached (`F-03`) | Prevents direct Appwrite hits per request on workshop detail API | None | Low | `GET /api/workshops/[id]` returns `s-maxage=30, stale-while-revalidate=30` and revalidates on `workshops` tag |
| **P63-02** | Fix `getCachedPublicSettings()` / `getPublicSettings()` so transient Appwrite errors throw instead of caching default settings | MEDIUM | `src/lib/appwrite/settings.js:394` catches errors, causing `use cache` to cache defaults for `"minutes"` (`F-06`) | Prevents stale default branding/settings from being cached during brief Appwrite hiccups | None | Medium (preserve `RootLayout` fallback outside `"use cache"`) | `getCachedPublicSettings({ throwOnError: true })` never caches fallback defaults; `RootLayout` gracefully falls back if uncached read fails |
| **P63-03** | Add `Query.limit(1)` to `checkAppwriteHealth()` in `src/lib/appwrite/health.js:46` | LOW | Currently passes `queries: []`, fetching up to 25 product rows per miss (`F-07`) | Reduces Appwrite read payload on health checks | None | Low | `checkAppwriteHealth` passes `[Query.limit(1)]`; existing health tests pass |
| **P63-04** | Add structured per-request latency (`durationMs`), `requestId`, and `cacheStatus` logging across all 30 API route files | HIGH | Only 9/30 routes emit `requestId`/`logger`, and 0 log per-request `durationMs` (`F-05`) | Enables latency percentiles, cold-start tracking, and dependency bottleneck diagnosis during load tests | None | Low | All 30 `route.js` files emit sanitized `durationMs` and `requestId` logs without PII |
| **P63-05** | Reuse module-level `getAppwriteServer()` client instances in `src/lib/appwrite/server.js` (when config is unchanged) | LOW | Currently instantiates new `Client`, `TablesDB`, `Storage`, `Users` per call (`F-11`) | Minor CPU/GC reduction on warm serverless invocations | None | Low | Unit tests confirm identical behavior with singleton client |
| **P63-06** | Verify Upstash plan/region and review fail-closed policy (`src/lib/rateLimit.js`) | HIGH | Production returns `503` on missing config or any Redis error/timeout/quota breach (`F-02`) | Prevents unexpected write-path outages during spikes; documents fail-closed vs. degraded mode policy | Manual Upstash check | Medium | Upstash plan/region verified; alerting and quota headroom confirmed |

---

## Phase 6.4: Appwrite Database and Storage

| Task ID | Description | Priority | Reason | Expected Benefit | Dependencies | Risk | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **P64-01** | Refactor `listAdminProducts()` (`src/lib/appwrite/products.js:299`) to use server-side pagination (`offset`/`limit`) instead of hardcoded `Query.limit(100)` + JS filtering | MEDIUM | Current implementation truncates at 100 products (`F-08`) | Accurate admin pagination and bounded memory as catalogue grows | None | Low | `listAdminProducts` supports `>100` products with server-side pagination |
| **P64-02** | Evaluate Appwrite `fulltext` indexes + `Query.search` for `enquiries` if table exceeds 1,000 rows | MEDIUM | `listAdminEnquiries()` currently scans up to 1,000 rows (`10 x 100`) on free-text search (`F-09`) | Eliminates 1,000-row scan cap and reduces Appwrite read ops | Appwrite schema change approval | Medium | Search queries >1,000 rows return complete results in 1–2 Appwrite calls |
| **P64-03** | Verify all 28 indexes in Appwrite Console and confirm Appwrite Cloud subscription tier | HIGH | Account quotas are unverified (`F-01`); Free tier has hard stops and 7-day pause | Prevents hard-stop failures during load testing | Manual Appwrite Console access | Low | Plan tier, monthly read/write quotas, and index statuses documented |

---

## Phase 6.5: Load Testing Preparation

| Task ID | Description | Priority | Reason | Expected Benefit | Dependencies | Risk | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **P65-01** | Complete manual dashboard checks for Vercel, Appwrite Cloud, and Upstash (plans, regions, quotas, spending caps, alerts) | HIGH | Required before large-scale concurrency testing (`F-01`) | Prevents accidental billing spikes or quota exhaustion | Account access | Low | All `UNVERIFIED` rows in Infrastructure Limits Register marked `VERIFIED` |
| **P65-02** | Provision isolated staging environment (Vercel Preview + Staging Appwrite + Staging Upstash) with synthetic seed data | HIGH | Never run high-concurrency load tests against production | Safe, repeatable concurrency testing without affecting live customers | P65-01 | Low | Staging environment handles synthetic reads/writes; zero production impact |
| **P65-03** | Build k6 / Artillery load-test suite explicitly modeling VUs, active sessions, concurrent in-flight requests, RPS, arrival rate, and test duration | HIGH | Existing `smoke-benchmark.mjs` is sequential (`n=5`) only | Measures true `p50`/`p95`/`p99`, throughput, `429`/`5xx` error rates, and saturation knee | P63-04, P65-02 | Low | Automated scripts runnable in staged ramp-up (smoke -> 1k -> 5k -> 10k VUs) against staging |

---

## Phase 6.6: Final Validation

| Task ID | Description | Priority | Reason | Expected Benefit | Dependencies | Risk | Acceptance Criteria |
|---|---|---|---|---|---|---|---|
| **P66-01** | Execute staged ramp-up load tests on staging with observability active and record results using the standardized capacity claim format | HIGH | Validate throughput, concurrency, and latency empirically (**Current Status: `NOT TESTED`**) | Evidence-based capacity validation | P65-03 | Medium | Report states exact VUs, RPS, simultaneous in-flight requests, duration, error rate, and `p95` latency |
| **P66-02** | Run post-optimization security & functional regression suite (`npm run lint`, `npm run build`, all `tests/*.test.mjs`, `smoke-benchmark.mjs`) | HIGH | Ensure optimizations preserve security headers, auth, and `Cache-Control` contracts | Zero regressions before production release | P62–P64 | Low | 100% of unit/integration/smoke tests pass |
