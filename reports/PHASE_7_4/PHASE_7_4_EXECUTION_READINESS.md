# Phase 7.4 — Execution Readiness

## 1. Readiness Status

**STATUS: READY FOR USER APPROVAL (NOT EXECUTED)**

- `load-tests/lib/config.js` and `load-tests/smoke-test.js` updated (including tightened `http_req_failed` threshold `rate<0.01` with `abortOnFail: true`) and validated via `k6 inspect` (`k6 v2.4.0`) with zero HTTP requests sent.
- All Phase 7.4 documentation reports created under `reports/PHASE_7_4/`.
- Existing uncommitted Git modifications preserved.

## 2. Configuration Verification Summary

- **Failure Threshold:** `http_req_failed` set to `rate<0.01` with `abortOnFail: true` and `delayAbortEval: "5s"`.
- **Request Cap:** `http_reqs` set to `count<=600` with `abortOnFail: true` and `delayAbortEval: "5s"`.
- **Bypass Header:** `getStagingRequestHeaders()` attaches `x-vercel-protection-bypass` from `VERCEL_AUTOMATION_BYPASS_SECRET` to all `6` `http.get` requests in the loop without printing or logging the secret.
- **Redirect Protection:** Global `maxRedirects: 0` and per-request `redirects: 0` prevent following any redirects (including external hosts).
- **Endpoint Scope:** Exclusively `GET` requests to `/`, `/products/${slug}`, `/api/settings`, `/api/instagram`, `/api/workshops`, and `/api/health/appwrite`. Zero write, admin, production, or Redis-dependent endpoints are included.

## 2. Pre-Flight Checklist

- [x] Target host confirmed as `motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app` (Staging Preview).
- [x] Phase 7.3 6/6 GET connectivity verified (`200 OK`, Appwrite `connected`).
- [x] `VERCEL_AUTOMATION_BYPASS_SECRET` present in local gitignored `.env.local`.
- [x] `k6 inspect` passed on `load-tests/smoke-test.js`.
- [ ] **Pending:** Explicit user approval to execute the 10-VU 30-second smoke test.

## 3. Exact Execution Command (Awaiting Approval)

Run only after explicit user authorization:

```bash
set -a && source .env.local && set +a && k6 run \
  -e STAGING_BASE_URL=https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app \
  -e LOAD_TEST_STAGING_CONFIRMED=true \
  -e LOAD_TEST_ALLOWED_HOST=motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app \
  -e VERCEL_AUTOMATION_BYPASS_SECRET="$VERCEL_AUTOMATION_BYPASS_SECRET" \
  load-tests/smoke-test.js
```

*(Note: `source .env.local` loads `VERCEL_AUTOMATION_BYPASS_SECRET` into the command environment without printing its value.)*

