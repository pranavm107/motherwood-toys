# Phase 7.5 — Controlled 25-VU Load Test Execution Plan & Safety Assessment

## 1. Executive Summary

- **Objective:** Evaluate the feasibility, resource impact, quota headroom, and script readiness for scaling the Phase 7.4 read-only smoke test from **10 VUs** to **25 VUs** against the MotherWood Toys Vercel Preview deployment and Appwrite staging backend.
- **Proposed Workload:** `25` max VUs over `45s` (`15s` ramp-up, `20s` steady-state hold, `10s` ramp-down), `sleep(2)` think time, `GET` requests only across the six verified Phase 7.4 endpoints (~`1,734` estimated requests; `count<=2200` abort threshold).
- **Final Recommendation:** **`APPROVED FOR USER REVIEW, EXECUTION PENDING SEPARATE USER INSTRUCTION`**
  - Infrastructure and free-tier quota headroom are sufficient (Appwrite `Free` plan has `>99%` headroom; Vercel Preview handled Phase 7.4 with `0.00%` errors).
  - The dedicated Phase 7.5 script `load-tests/phase-7-5-smoke-test.js` has been created, statically validated, and verified via `k6 inspect` (leaving `load-tests/smoke-test.js` and other existing scripts untouched). It is ready for execution upon a separate user instruction.

---

## 2. Phase 7.4 Baseline

From `reports/PHASE_7_4/PHASE_7_4_EXECUTION_RESULTS.md` and `reports/PHASE_7_4/PHASE_7_4_POST_EXECUTION_MONITORING.md`:

| Metric | Phase 7.4 Observed Value |
| --- | --- |
| Target | `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app` |
| Concurrency | `10` max VUs (`1` min, `10` max) |
| Duration | `30.9s` (`10s` ramp-up, `15s` hold, `5s` ramp-down) |
| Total Requests / Rate | `504` k6 requests (`16.3135/s`), `84` complete iterations (`0` interrupted) |
| Iteration Duration | `avg=2.81s`, `min=2.52s`, `med=2.61s`, `p(95)=3.7s`, `max=6.43s` |
| HTTP Failure Rate | `0.00%` (`0 / 504`) |
| Latency (`http_req_duration`) | `avg=132.28ms`, `p(95)=304.9ms`, `p(99)=1.02s`, `max=1.98s` |
| Vercel Preview Logs | `0` runtime errors/warnings/fatals; `509` k6 log rows (`493` `static` / `482 HIT`, `16` `function` `288–1783ms`, `208–250 MB` RAM) |
| Appwrite Staging Impact | `0` mutations (`Observe -> Activity` clean), `308` total 24h DB reads, `0` executions |

---

## 3. Proposed Phase 7.5 Workload

| Parameter | Proposed Value | Rationale |
| --- | --- | --- |
| Maximum VUs | `25` | `2.5x` Phase 7.4 concurrency; stays well below `50`-VU cap in `config.js` |
| Ramp-up | `15s` (`0 -> 25` VUs) | Gradual ramp (`~1.67` VUs/s) to absorb initial cache misses/cold starts |
| Steady-State Hold | `20s` (`25` VUs) | Sufficient to observe sustained concurrency without excessive request volume |
| Ramp-down | `10s` (`25 -> 0` VUs) | Clean wind-down of active iterations |
| Total Duration | `45s` | Conservative `1.5x` extension of Phase 7.4's `30s` profile |
| Think Time | `sleep(2)` per iteration | Preserves realistic pacing (`~2.81s` iteration duration in Phase 7.4) |
| Request Timeout | `10s` | Bounds hung connections per request |
| Redirect Policy | `maxRedirects: 0`, `redirects: 0` | Prevents following external or unexpected redirects |
| HTTP Methods & Auth | `GET` only + `x-vercel-protection-bypass` | Zero writes, zero admin routes, zero Redis dependency |

---

## 4. Request-Volume Estimate

Using Phase 7.4's observed `iteration_duration` (`avg = 2.81s`, `min = 2.52s`) and `6` GET requests per iteration:

- **Total VU-seconds over `45s`:**
  - Ramp-up (`15s` × `12.5` avg VUs) = `187.5` VU-s
  - Hold (`20s` × `25` VUs) = `500.0` VU-s
  - Ramp-down (`10s` × `12.5` avg VUs) = `125.0` VU-s
  - **Total** = `812.5` VU-s
- **Estimated Iterations:** `812.5 / 2.81 ≈ 289` iterations (range `~260–322` iterations)
- **Estimated Total Requests (`6` GETs/iter):** **`~1,734` requests** (expected range `~1,560–1,932` requests). This is an **estimated volume**, not a strict pre-request cap.
- **Estimated Steady-State Request Rate (at `25` VUs):** `25 / 2.81 × 6 ≈ 53.4 req/s` (`~3.27x` Phase 7.4's average `16.31 req/s`)
- **Request-Count Monitoring Threshold (`http_reqs`):** `count <= 2200` (`abortOnFail: true`, `delayAbortEval: "5s"`). Because k6 evaluates thresholds periodically rather than atomically per request, request count can overshoot `2200` slightly between evaluation ticks before aborting.

---

## 5. Vercel and Appwrite Resource-Impact Estimate

### 5.1 Vercel Preview (`motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`)
- **Data Transfer:** Phase 7.4 transferred `20 MB` over `504` requests (`~39.7 KB/req`). At `~1,734` requests, expected transfer is **`~69 MB`** (`~87 MB` worst-case at `2,200` requests).
- **CDN vs. Serverless Functions:** Do **not** assume Phase 7.4's `94.7%` cache-hit rate will persist at `25` VUs. Under a hypothetical `94.7%` cache-hit scenario (`5.3%` miss rate), `~1,642` of `~1,734` requests would be served from Vercel Edge (`bom1`), while `~92` uncached requests would invoke Serverless Functions (`iad1`, `208–250 MB` RAM, `288ms–1783ms` duration in Phase 7.4). Under an uncached worst-case scenario, all `~1,734–2,200` requests could hit Serverless Functions.
- **Concurrency Risk:** If ISR revalidation or cold starts cluster during ramp-up, up to `25` concurrent function invocations could execute briefly in `iad1`, increasing `p99` latency compared to Phase 7.4.

### 5.2 Appwrite Staging (`motherwood-toys-staging` / `motherwood-database-staging`)
- **Historical Cache Scenario (hypothetical `5.3%` cache-miss rate — not guaranteed at `25` VUs):** Approximately `92` uncached requests out of `~1,734` total requests. Assuming `1–4` database reads per uncached request *(assumption, not a measured result)*, this yields approximately **`92–368` Appwrite database reads** (and `< 2 MB` Appwrite bandwidth).
- **Uncached Safety Scenario (Resource-Safety Baseline, `0%` CDN HIT):** `~1,734–2,200` uncached requests. Assuming `1–4` database reads per uncached request *(assumption, not a measured result)*, this yields approximately **`~1,734–8,800` Appwrite database reads** and **`~10–25 MB` Appwrite bandwidth**. Resource-safety planning uses this uncached scenario rather than assuming cached behavior.
- **Database Writes & Functions:** `0` writes, `0` Appwrite Function executions.

---

## 6. Free-Tier Quota Assessment

From Appwrite Organization Billing / Usage (`Nov 23–Dec 23` cycle, inspected `2026-11-30T11:44:34+05:30`):

| Resource | Current Usage | Free-Plan Limit | Remaining Headroom | Phase 7.5 Worst-Case Impact | Verdict |
| --- | --- | --- | --- | --- | --- |
| Appwrite Bandwidth | `16.55 MB` | `5 GB` | `~99.67%` | `< 25 MB` (< `0.5%` of limit) | **SUFFICIENT** |
| Appwrite Storage | `2.94 MB` | `2 GB` | `~99.85%` | `0 MB` (read-only) | **SUFFICIENT** |
| Appwrite DB Reads | `4.2K` | `500.0K` | `~99.16%` | `< 9K` (< `1.8%` of limit) | **SUFFICIENT** |
| Appwrite DB Writes | `355` | `250.0K` | `~99.86%` | `0` (read-only) | **SUFFICIENT** |
| Appwrite Executions | `0` | `750.0K` | `100%` | `0` | **SUFFICIENT** |
| Vercel Hobby Transfer | `~20 MB` (7.4) | `100 GB/mo` | `>99.9%` | `~69–87 MB` (< `0.1%`) | **SUFFICIENT** |

---

## 7. Endpoint and Method Matrix

All `6` endpoints are `GET`-only, public, and verified `200 OK` in Phases 7.3 and 7.4. **HTTP `200` is the only expected status**; unexpected redirects (`3xx`) and all `4xx`/`5xx` responses must be treated as failures.

| # | Path | Route Tag | Method | Share | Expected Status | Redis Dependency |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/` | `home` | `GET` | 1/6 (~16.67%) | `200` | None |
| 2 | `/products/${slug}` | `product_detail` | `GET` | 1/6 (~16.67%) | `200` | None |
| 3 | `/api/settings` | `api_settings` | `GET` | 1/6 (~16.67%) | `200` | None |
| 4 | `/api/instagram` | `api_instagram` | `GET` | 1/6 (~16.67%) | `200` | None |
| 5 | `/api/workshops` | `api_workshops` | `GET` | 1/6 (~16.67%) | `200` | None |
| 6 | `/api/health/appwrite` | `api_health` | `GET` | 1/6 (~16.67%) | `200` | None |

**Excluded:** All `POST`/`PUT`/`PATCH`/`DELETE` routes, `/api/admin/*`, `/api/enquiries`, `/api/workshops/[id]/register`, and all Redis-dependent routes. `PRODUCT_SLUGS` in `load-tests/lib/config.js` contains `8` valid slugs (`koala-swing`, `montessori-inspired-swing`, `play-gym`, `balance-beam`, `motherwood-cubes-and-planks`, `motherwood-disc-swing`, `hot-wheels-display-case`, `doll-house`).

---

## 8. Safety Validation Results (Technical Inspection)

### 8.1 Original Scripts (`smoke-test.js`, `public-read-test.js`, `product-browsing-test.js`, `ramping-vus-test.js` — Unmodified)

*Historical findings below apply only to the pre-existing scripts, which were intentionally left unmodified:*

| # | Check | State in Pre-Existing Scripts | Finding (Pre-Existing Scripts Only) |
| --- | --- | --- | --- |
| 1 | Target-host & prod blocking | `config.js` blocks `motherwood-toys.vercel.app`, `www.motherwood-toys.vercel.app`, `*.motherwood-toys.vercel.app`; requires `LOAD_TEST_STAGING_CONFIRMED=true` + `LOAD_TEST_ALLOWED_HOST` match + `https://`. | **PASS** |
| 2 | Bypass secret handling | `getStagingRequestHeaders()` is used in `smoke-test.js`; omitted in `public-read-test.js`, `product-browsing-test.js`, `ramping-vus-test.js`. | **GAP** in non-smoke scripts |
| 3 | Read-only HTTP enforcement | All four read scripts use `http.get` only. | **PASS** |
| 4 | Endpoint & slug validity | `smoke-test.js` covers all 6 endpoints + 8 `PRODUCT_SLUGS`; other 3 read scripts have partial/different route sets. | **GAP** in non-smoke scripts |
| 5 | Timeout & redirect behavior | `smoke-test.js` sets `maxRedirects: 0`, `redirects: 0`, `timeout: "10s"`; other 3 read scripts omit all three. | **GAP** in non-smoke scripts |
| 6 | Thresholds & abort behavior | `smoke-test.js` has `abortOnFail: true` thresholds; other 3 scripts lack `abortOnFail`. | **GAP** in non-smoke scripts |
| 7 | Max request-volume safeguards | `smoke-test.js` caps VUs at `10` (`Math.min(cfg.profile.vus, 10)`) and `http_reqs` at `count<=600`. | **GAP** for 25-VU reuse |
| 8 | Threshold vs. strict pre-request cap | k6 `http_reqs` `count<=N` is a periodic **monitoring threshold**, not a strict pre-request atomic cap. | **KNOWN LIMITATION** |
| 9 | Redis dependency | None of the 6 GET endpoints use Upstash Redis. | **PASS** |
| 10 | Appwrite staging headroom | `>99%` Free-plan headroom confirmed (`4.2K / 500K` reads, `16.55 MB / 5 GB` bandwidth). | **PASS** |

### 8.2 Dedicated Phase 7.5 Script (`load-tests/phase-7-5-smoke-test.js`)

| # | Check | Verified State in `load-tests/phase-7-5-smoke-test.js` | Result |
| --- | --- | --- | --- |
| 1 | Target-host & prod blocking | Uses `getValidatedStagingConfig({ defaultStage: "baseline" })` from `config.js`. | **PASS** |
| 2 | Bypass secret handling | Uses `getStagingRequestHeaders()` (`x-vercel-protection-bypass`) with zero logging. | **PASS** |
| 3 | Read-only HTTP enforcement | Exclusively `http.get`; zero `POST`/`PUT`/`PATCH`/`DELETE`. | **PASS** |
| 4 | Endpoint & slug validity | Exact 6 Phase 7.4 endpoints + 8 `PRODUCT_SLUGS` rotation. | **PASS** |
| 5 | Timeout & redirect behavior | `maxRedirects: 0`, per-request `redirects: 0`, `timeout: "10s"`. | **PASS** |
| 6 | HTTP `200`-only & zero-failure abort | `http.setResponseCallback(http.expectedStatuses(200))`, `assertStatus(res, 200, r.name)`, `rate==0` (`abortOnFail: true`), `p(95)<2000` (`abortOnFail: true`), `p(99)<4000`. | **PASS** |
| 7 | Maximum VU & volume safeguards | `Math.min(cfg.profile.vus, 25)` (`25` max VUs), `45s` stages (`15s` / `20s` / `10s`), `http_reqs count<=2200` (`abortOnFail: true`). | **PASS** (periodic overshoot caveat documented) |
| 8 | Static & `k6 inspect` validation | Both static safety checks and `k6 inspect` exited `0` (zero HTTP requests sent). | **PASS** |

---

## 9. Thresholds and Abort Conditions

### 9.1 Recommended Phase 7.5 Thresholds

| Metric | Recommended Threshold | Phase 7.4 Value | Reason for Adjustment / Retention |
| --- | --- | --- | --- |
| `http_req_failed` | `rate == 0` (`abortOnFail: true`, `delayAbortEval: "5s"`, with `http.expectedStatuses(200)`) | `rate < 0.01` | Zero-failure tolerance; treats any non-`200` response (including `3xx` redirects, `4xx`, and `5xx`) as a failure and aborts immediately. |
| `http_req_duration` (p95) | `p(95) < 2000` ms (`abortOnFail: true`, `delayAbortEval: "10s"`) | `p(95) < 2500` ms | Tightened slightly from `2500ms` given Phase 7.4 achieved `304.9ms`, while leaving room for 25-VU concurrency/cold starts. |
| `http_req_duration` (p99) | `p(99) < 4000` ms | `p(99) < 4000` ms | Retained (`1.02s` observed in 7.4); absorbs occasional `1.78s` SSR function cold starts. |
| `http_reqs` | `count <= 2200` (`abortOnFail: true`, `delayAbortEval: "5s"`) | `count <= 600` | Scaled for `~1,734` expected requests across `45s` at `25` VUs (`+25%` buffer). |
| Max Request Duration (Vercel/k6) | `timeout: "10s"` (client); target server function `< 5000ms` | `timeout: "10s"` | Prevents hung sockets; Phase 7.4 max function duration was `1783ms`. |
| Appwrite Usage Guardrail | `< 15K` DB reads & `< 50 MB` bandwidth delta | `< 100` reads | Ensures Free-plan quota stays `< 5%` used post-test. |

### 9.2 Explicit Abort & Stop Conditions

Execution must be **aborted immediately** (automatically via k6 `abortOnFail` or manually via `Ctrl+C` / `kill`) if any of the following occur:
1. **Production Hostname Detection:** `STAGING_BASE_URL` or `LOAD_TEST_ALLOWED_HOST` resolves to any `motherwood-toys.vercel.app` host (blocked pre-flight in `config.js`).
2. **Unexpected Non-GET Request:** Any `POST`, `PUT`, `PATCH`, or `DELETE` call is observed in script or logs.
3. **Zero HTTP Failures Permitted (`3xx`, `4xx`, `429`, `5xx`):** `http_req_failed` is set to `rate == 0` with `abortOnFail: true` (`delayAbortEval: "5s"`) and `http.setResponseCallback(http.expectedStatuses(200))`. Zero HTTP failures are permitted: any HTTP `3xx` redirect, `4xx`, `429`, or `5xx` response, or any failed HTTP `200` status check, is unexpected and must be treated as a failure that aborts the test.
4. **Excessive Latency:** `p(95)` exceeds `2000ms` after `10s` (`abortOnFail`), or requests hit `10s` timeout.
5. **Deployment Protection Failure:** `VERCEL_AUTOMATION_BYPASS_SECRET` missing or rejected (`401`/`403` on Preview) must stop the test immediately.
6. **Unexpected Redis Dependency:** Any `500` or error log referencing `UPSTASH_REDIS_*`.
7. **Appwrite Quota or Mutation Anomaly:** Post-test monitoring shows unexpected writes (`Observe -> Activity`) or unexpected quota spike.

---

## 10. Pre-Execution Checklist

- [x] Dedicated script exists at `load-tests/phase-7-5-smoke-test.js` (`load-tests/smoke-test.js` preserved unchanged).
- [x] Static safety checks completed (`GET`-only, zero writes/admin/Redis/production/logging calls).
- [x] `k6 inspect` completed successfully on `load-tests/phase-7-5-smoke-test.js` (`exit code 0`, zero HTTP requests sent).
- [x] HTTP `200`-only checks are configured (`http.setResponseCallback(http.expectedStatuses(200))` and `assertStatus(res, 200, r.name)`).
- [x] Zero-failure threshold is configured (`http_req_failed: [{ threshold: "rate==0", abortOnFail: true, delayAbortEval: "5s" }]`).
- [x] Preview protection header handling is configured (`getStagingRequestHeaders()` attaching `x-vercel-protection-bypass` without logging secrets).
- [x] Production hostname blocking is retained (`motherwood-toys.vercel.app`, `www.motherwood-toys.vercel.app`, `*.motherwood-toys.vercel.app` blocked in `load-tests/lib/config.js`).
- [x] Request-count threshold limitation is documented (`http_reqs count<=2200` is a periodic monitoring threshold and can overshoot slightly between ticks).
- [x] User authorization for the exact `25`-VU, `45`-second workload (`15s` ramp-up, `20s` hold, `10s` ramp-down, `GET`-only across the `6` verified endpoints on Vercel Preview + Appwrite staging) has been received; awaiting separate execution instruction after review of these documentation corrections.

---

## 11. Risks and Unresolved Questions

- **Periodic Threshold Overshoot:** Because `http_reqs` `count<=2200` is evaluated periodically rather than atomically per request, high request rates (`~53 req/s`) could slightly overshoot `2200` before `abortOnFail` triggers.
- **ISR / Cache Miss Clustering:** If Vercel's `1m` ISR cache expires mid-test, simultaneous `MISS` / `STALE` refreshes could briefly spike `iad1` function concurrency up to `25`.
- **Single-Origin Load Generator:** Running k6 from a single local machine tests `bom1`/`iad1` from one client network path rather than geographically distributed users.

---

## 12. Final Recommendation

**`APPROVED FOR USER REVIEW, EXECUTION PENDING SEPARATE USER INSTRUCTION`** *(the dedicated `load-tests/phase-7-5-smoke-test.js` script has been created and statically validated via `k6 inspect`)*

The target Vercel Preview deployment and Appwrite staging `Free` plan have ample capacity and `>99%` quota headroom for a `25`-VU, `45`-second read-only test (`~1,734` estimated requests; uncached worst-case `~1,734–8,800` Appwrite reads and `< 25 MB` Appwrite bandwidth). The dedicated script `load-tests/phase-7-5-smoke-test.js` implements:
1. `25`-VU max cap and `45s` stages (`15s` / `20s` / `10s`),
2. `getStagingRequestHeaders()` (`x-vercel-protection-bypass`),
3. `maxRedirects: 0`, `redirects: 0`, `timeout: "10s"`,
4. `http.setResponseCallback(http.expectedStatuses(200))` so any `3xx`/`4xx`/`5xx` is counted as failed,
5. `abortOnFail: true` on `http_req_failed` (`rate==0`), `http_req_duration` (`p(95)<2000`), and `http_reqs` (`count<=2200`),
6. Strict `GET`-only scope across the `6` verified Phase 7.4 endpoints without modifying `load-tests/smoke-test.js`.

