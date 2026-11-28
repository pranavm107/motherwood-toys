# MotherWood Toys — Phase 5 Stage 5.4.2 Test Isolation Verification Report

**Project:** MotherWood Toys  
**Phase:** 5 – Backend Performance, Database Optimization and API Resilience  
**Stage:** 5.4.2 – Phase 3 Regression Test Isolation Verification  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**Verification Date:** 29 November 2026

---

## 1. Root Cause

In [phase3-api-security.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase3-api-security.test.mjs), `Local production server enforces Phase 3 API contracts, CORS, private data, and headers` spawns `npx next start -p 3098` with `.env.local` loaded (so Upstash Redis rate limiting is active) and sends `POST /api/enquiries` requests without proxy headers:

1. `getTrustedClientIp(request)` in [requestIp.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/requestIp.js) fell back to `FALLBACK_IP_BUCKET` (`"fallback-untrusted-ip"`) for every local test run.
2. `RATE_LIMIT_POLICIES.enquiries` in [rateLimit.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/rateLimit.js) allows `5` requests per `15 m` sliding window in Upstash Redis (`prefix: "mw:rl:enquiries"`).
3. Each test execution consumed `2` slots from that shared Upstash Redis bucket (`oversizedEnq` and `arrayEnq`), so running the suite 3 times within 15 minutes exhausted the `5`-request allowance and caused the `POST /api/enquiries` validation test (`arrayEnq`) to receive HTTP `429` instead of HTTP `400`.

---

## 2. Test Isolation Change

Updated **only** [phase3-api-security.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase3-api-security.test.mjs):

- Spawned the test-local `next start` process with `env: { ...process.env, TRUST_PROXY_FORWARDED_FOR: "true" }` (using the existing documented mechanism in [requestIp.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/requestIp.js)).
- Generated a unique private IPv4 address (`10.x.y.z`) per test execution and sent `"x-forwarded-for": testIp` on the `POST /api/enquiries` requests in that test.
- Kept `oversizedEnq` (`413`) and `arrayEnq` (`400`) on the fresh test IP, then consumed the remaining `3` slots of the `5`-request allowance (`400`) and verified the 6th request returns **HTTP `429`** with a `Retry-After` header.

---

## 3. Production Security Behavior Preserved

Zero production source files were modified (`src/lib/rateLimit.js`, `src/lib/requestIp.js`, and `src/app/api/enquiries/route.js` remain untouched):

- Production does not trust arbitrary `x-forwarded-for` headers (requires explicit `TRUST_PROXY_FORWARDED_FOR=true`).
- No production bypass or test-only header/environment backdoor was introduced.
- Production rate-limit thresholds (`5` requests / `15 m` sliding window) and fail-closed Redis behavior remain unchanged.

---

## 4. Rate-Limit Enforcement & Validation Results

### 4.1 Lint & Production Build

- **`npm run lint`:** Passed (`eslint`, 0 errors, 0 warnings).
- **`npm run build`:** Passed (`Next.js 16.4.6 (Turbopack)`, 38/38 static/partial-prerendered pages generated).

### 4.2 First Consecutive Full-Suite Execution

Command:
```bash
node --env-file=.env.local --test tests/phase2-access-control.test.mjs tests/phase3-api-security.test.mjs tests/phase5-3-database.test.mjs tests/phase5-4-enquiries.test.mjs
```

- **Total:** **30 passed, 0 failed, 0 skipped** (`duration_ms: 3291.03ms`)
  - `tests/phase2-access-control.test.mjs`: **6 / 6 passed**
  - `tests/phase3-api-security.test.mjs`: **7 / 7 passed** (including `400`, `413`, `429` + `Retry-After` on live server, and `Public API rate limiter blocks abuse on enquiries policy`)
  - `tests/phase5-3-database.test.mjs`: **6 / 6 passed**
  - `tests/phase5-4-enquiries.test.mjs`: **11 / 11 passed**

### 4.3 Second Consecutive Full-Suite Execution

- **Total:** **30 passed, 0 failed, 0 skipped** (`duration_ms: 2973.49ms`)
  - `tests/phase2-access-control.test.mjs`: **6 / 6 passed**
  - `tests/phase3-api-security.test.mjs`: **7 / 7 passed**
  - `tests/phase5-3-database.test.mjs`: **6 / 6 passed**
  - `tests/phase5-4-enquiries.test.mjs`: **11 / 11 passed**

---

## 5. Remaining Limitations

- Each isolated run creates short-lived sliding-window keys in Upstash Redis under `mw:rl:enquiries` that expire automatically after the 15-minute TTL.
- Test isolation relies on `TRUST_PROXY_FORWARDED_FOR=true` scoped strictly to the spawned test-server child process in `tests/phase3-api-security.test.mjs`.

