# Phase 5, Stage 5.7.4: Smoke Benchmark & External Monitoring Recommendation Report

**Project:** MotherWood Toys

**Repository:** `/Users/pranavagneesh/motherwood-toys`

**Branch:** `main`

**Baseline Commit:** `ecd566a54e1a2e87104782a6e38b7d9886ae9b0a`

**Scope:** P5-20 and smoke-testing portion of P5-18

**Production Testing Status:** **NOT EXECUTED**

**External Uptime Monitor Status:** **NOT CONFIGURED**

**Final Verdict:** **PASS**

---

## 1. Files Created or Modified

### Created Files (Stage 5.7.4)
- `scripts/smoke-benchmark.mjs` — Reusable, low-volume, GET-only sequential smoke benchmark script.
- `tests/phase5-7-4-smoke-benchmark.test.mjs` — Unit tests (4 tests) covering argument validation, iteration bounds, production URL protection, GET-only/non-redirect enforcement, cache-control & `X-Request-ID` validation, and timeout handling.
- `reports/smoke-benchmark-2026-11-29T07-27-39-096Z.json` — Timestamped JSON benchmark report from the local production build run (`http://localhost:3000`).
- `reports/PHASE_5_7_4_SMOKE_BENCHMARK_IMPLEMENTATION_REPORT.md` — This implementation report.

No existing application source files, tests, workflows, or prior Stage 5.7.2/5.7.3 work were modified.

---

## 2. Script Arguments and Safety Restrictions

`scripts/smoke-benchmark.mjs` enforces:
- `--base-url=<url>` (default: `http://localhost:3000`; only `http:` and `https:` allowed; refuses non-local/production hostnames unless `--allow-production` is explicitly provided).
- `--iterations=<n>` (default: `5`; integer `1..10` max).
- `--timeout-ms=<ms>` (default: `10000`; bounded per-request `AbortSignal.timeout`).
- `--out-dir=<dir>` (default: `reports`; writes timestamped `smoke-benchmark-<timestamp>.json` without overwriting prior reports).
- `--allow-production` (explicit opt-in required for non-local/production domains).
- `--help` (prints usage).

**Safety guarantees:**
- Uses `GET` requests only (`method: "GET"`, `redirect: "manual"`).
- Executes strictly sequentially (no parallel request bursts or load testing).
- Never authenticates, sends cookies/credentials, reads `.env.local`, or prints response bodies, cookies, or sensitive headers.

---

## 3. Endpoints Tested (Local Production Build: `http://localhost:3000`)

| Endpoint | Kind | Expected Status | Status Check | Cache-Control Check | `X-Request-ID` Check | Outcome |
|---|---|---|---|---|---|---|
| `/` | Public | `200` | `PASS` | `NOT APPLICABLE` | `NOT APPLICABLE` | `PASS` |
| `/products/koala-swing` | Public | `200` | `PASS` | `NOT APPLICABLE` | `NOT APPLICABLE` | `PASS` |
| `/api/health/appwrite` | Public | `200` | `PASS` | `PASS` (`s-maxage=15`) | `NOT APPLICABLE` | `PASS` |
| `/api/workshops` | Public | `200` | `PASS` | `PASS` (`s-maxage=30`) | `NOT APPLICABLE` | `PASS` |
| `/api/instagram` | Public | `200` | `PASS` | `PASS` (`s-maxage=60`) | `NOT APPLICABLE` | `PASS` |
| `/api/settings` | Public | `200` | `PASS` | `PASS` (`s-maxage=60`) | `NOT APPLICABLE` | `PASS` |
| `/api/admin/overview` | Admin (Unauth) | `401` | `PASS` | `PASS` (`private, no-store`) | `PASS` | `PASS` |
| `/api/admin/enquiries` | Admin (Unauth) | `401` | `PASS` | `PASS` (`private, no-store`) | `PASS` | `PASS` |

---

## 4. Exact Test & Local Benchmark Results

### Static Checks & Unit/Integration Test Suites
- **`npm run lint`**: Passed (`eslint`, exit code `0`).
- **`npm run build`**: Passed (`Next.js 16.4.6 (Turbopack)`, `38/38` static pages generated).
- **`git diff --check`**: Passed (exit code `0`).
- **All 11 test suites (`node --env-file=.env.local --test`)**: **71 passed, 0 failed, 0 skipped** (`duration_ms 3180.795166ms`), including all 4 new tests in `tests/phase5-7-4-smoke-benchmark.test.mjs`.

### Local Production Build Smoke Benchmark (`npm run start`, `iterations=5`)
- `/`: `avg=4.98ms`, `min=4.55ms`, `p50=5.01ms`, `p95=5.43ms`, `max=5.43ms`, `size=150682B`
- `/products/koala-swing`: `avg=3.97ms`, `min=3.5ms`, `p50=4.02ms`, `p95=4.39ms`, `max=4.39ms`, `size=76606B`
- `/api/health/appwrite`: `avg=2.77ms`, `min=2.21ms`, `p50=2.73ms`, `p95=3.55ms`, `max=3.55ms`, `size=32B`
- `/api/workshops`: `avg=2.71ms`, `min=2.27ms`, `p50=2.45ms`, `p95=3.39ms`, `max=3.39ms`, `size=26B`
- `/api/instagram`: `avg=1.77ms`, `min=1.52ms`, `p50=1.71ms`, `p95=2.2ms`, `max=2.2ms`, `size=22B`
- `/api/settings`: `avg=1.87ms`, `min=1.24ms`, `p50=1.66ms`, `p95=2.95ms`, `max=2.95ms`, `size=1837B`
- `/api/admin/overview`: `avg=1.28ms`, `min=1.17ms`, `p50=1.26ms`, `p95=1.38ms`, `max=1.38ms`, `size=47B`
- `/api/admin/enquiries`: `avg=1.16ms`, `min=1.12ms`, `p50=1.13ms`, `p95=1.27ms`, `max=1.27ms`, `size=47B`

---

## 5. Performance Measurement Methodology & Cache-Header Observations

- For each endpoint, the script performs **1 initial observation** (explicitly labeled `initial_observation_not_guaranteed_cold_cache`, e.g., `/` took `37.32ms` initially) followed by `5` sequential warm requests.
- Warm responses reflect local Next.js server caching / pre-rendered output (`s-maxage=60, stale-while-revalidate=3540` on `/`, `s-maxage=15` on `/api/health/appwrite`, `s-maxage=30` on `/api/workshops`, `s-maxage=60` on `/api/instagram` and `/api/settings`) and **do not** measure direct uncached Appwrite database latency.
- Local `next start` does not emit Vercel Edge headers (`Age` and `X-Vercel-Cache` were `null` locally, as expected).
- Both protected admin routes (`/api/admin/overview`, `/api/admin/enquiries`) returned `Cache-Control: private, no-store` and valid 12-hex-character `X-Request-ID` headers.

---

## 6. Recommended External Uptime Monitoring Configuration (Not Configured)

> [!NOTE]
> **External Uptime Monitor Status: NOT CONFIGURED** — Requires separate owner approval before creating any external monitor or account.

- **Target Endpoint:** `GET https://motherwood-toys.vercel.app/api/health/appwrite`
- **Expected Healthy Response:** HTTP `200` (`{"ok":true,"status":"connected"}`)
- **Expected Unhealthy Response:** HTTP `503` (`{"ok":false,"status":"error"}`)
- **Recommended Interval:** Every `5` minutes (aligned with `s-maxage=15` healthy cache and `5s` error cache TTL without generating unnecessary Appwrite load).
- **Timeout:** `10` seconds (exceeds the `5000ms` internal `healthCheck` `withReadTimeout` bound).
- **Failure Notification Policy:** Alert after `2` consecutive failed checks (e.g., non-200 status or timeout) to avoid false positives from transient single-probe blips; send recovery alert upon `2` consecutive `200 OK` checks.

---

## 7. Limitations, Git Status, & Confirmations

- **Production Testing Status:** **NOT EXECUTED** (by design in Stage 5.7.4).
- **External Uptime Monitor Status:** **NOT CONFIGURED** (by design in Stage 5.7.4).
- **Baseline Commit:** `ecd566a54e1a2e87104782a6e38b7d9886ae9b0a` (`main`).
- **Stage 5.7.4 Working Tree Additions:** `scripts/smoke-benchmark.mjs`, `tests/phase5-7-4-smoke-benchmark.test.mjs`, `reports/smoke-benchmark-2026-11-29T07-27-39-096Z.json`, `reports/PHASE_5_7_4_SMOKE_BENCHMARK_IMPLEMENTATION_REPORT.md` (with prior Stage 5.7.2 & 5.7.3 local changes preserved).
- **Confirmation:** No commit, push, Vercel deployment, backup/restore, or production mutation occurred.
