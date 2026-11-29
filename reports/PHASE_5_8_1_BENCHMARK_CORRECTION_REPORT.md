# Phase 5.8.1: Vercel-Aware Smoke Benchmark Cache Validation Report

**Project:** MotherWood Toys
**Repository:** `/Users/pranavagneesh/motherwood-toys`
**Branch:** `main` (`HEAD` `39d3cea feat: complete Phase 5 reliability and observability`)
**Target Script:** `scripts/smoke-benchmark.mjs`
**Test Suite:** `tests/phase5-7-4-smoke-benchmark.test.mjs`
**Final Verdict:** **PASS**

## 1. Root Cause & Objective

During Phase 5.7 diagnostics, local `next start` responses returned `s-maxage=15` (`/api/health/appwrite`) and `s-maxage=30, stale-while-revalidate=30` (`/api/workshops`), whereas Vercel production responses returned client-facing `Cache-Control: public, max-age=0` because Vercel's Edge CDN consumes `s-maxage` and `stale-while-revalidate` on dynamic endpoints.

The previous `validateCacheControl()` logic in `scripts/smoke-benchmark.mjs` required `s-maxage=15` and `s-maxage=30` in client-facing headers even on Vercel production targets, causing false failures.

## 2. Final Implementation Summary (Preserving All Unrelated Functionality)

### Modified Files
1. `scripts/smoke-benchmark.mjs`
   - Replaced substring-based `Cache-Control` validation with `parseCacheControl()` and strict policy-allowlist matching (`matchesDirectives()`):
     - Parses comma-separated directives, normalizes directive names to lowercase, and compares directive values exactly (e.g., `s-maxage=15` does not match `s-maxage=150`).
     - Handles quoted directive values safely and rejects malformed quotation marks (unclosed quotes, stray internal quotes, empty `""`).
     - Rejects missing, malformed (empty directive, non-numeric `max-age`/`s-maxage`), duplicate-conflicting, unexpected/unlisted directives (including unexpected `s-maxage`, `must-revalidate`, etc.), `private`, `no-cache`, or `no-store` on public `200` API endpoints.
     - Enforces `private` and `no-store` (and rejects `public` or unexpected directives) on administrative endpoints.
   - Refined Vercel target detection:
     - Retains exact `vercel.app` and `*.vercel.app` hostname detection (`isVercelHostname()`).
     - On custom domains, treats validated `x-vercel-cache` (`HIT|MISS|STALE|PRERENDER|BYPASS|REVALIDATED`) and `x-vercel-id` (`<region>::<id>`) headers as practical indicators (not cryptographic proof) of Vercel Edge fronting.
     - Rejects absent, empty/whitespace, or unexpected Vercel metadata so arbitrary remote hosts and localhost strictly enforce the origin `s-maxage` policy.
   - Separated `applicationCachePolicy`, client-facing `cacheHeaders` (`cacheControl`, `age`), and `cdnObservation` (`headerPresent`, `observedValues`, `initialValue`, `warmValues`, `note`).
2. `tests/phase5-7-4-smoke-benchmark.test.mjs`
   - Preserved all 4 existing tests and added 5 regression tests (`9` tests total in this file) covering:
     - Verified Vercel dynamic `public, max-age=0` and static prerender `s-maxage=60` + `PRERENDER`.
     - Missing/unexpected public headers and missing admin `private, no-store`.
     - Target-host separation between `*.vercel.app`, custom domain with `x-vercel-id`, non-Vercel remote host, and `localhost`.
     - `parseCacheControl()` and `validateCacheControl()` rejection of malformed, duplicate-conflicting, substring-matched (`s-maxage=150`), and absent/empty/unexpected Vercel metadata.
     - Rejection of unexpected `s-maxage`/extra directives, conflicting directives, and malformed quoted values (while accepting valid quoted numeric values).

No API route handlers, Appwrite caching helpers, `next.config.mjs`, security headers, or production environment settings were modified.

## 3. Final Validation Results

- **`npm run lint` (`eslint`):** **PASSED** (exit code `0`).
- **`npm run build` (`Next.js 16.4.6 (Turbopack)`):** **PASSED** (compiled in `1455ms`, `38/38` static/partial-prerendered pages generated).
- **`git diff --check`:** **PASSED** (exit code `0`, zero whitespace warnings).
- **All 11 test suites (`node --env-file=.env.local --test`):** **76 passed, 0 failed, 0 skipped** (`duration_ms 3275.913292ms`), including all `9` tests in `tests/phase5-7-4-smoke-benchmark.test.mjs` (informational Node `[MODULE_TYPELESS_PACKAGE_JSON]` warnings on `.js` ESM files unchanged).

## 4. Restrictions Compliance

- Production was **not** modified.
- No `git commit`, `git push`, or deployment occurred.
- Local benchmark JSON and unrelated historical reports remain excluded.
