# Phase 7.4 — 10-VU Read-Only Smoke Test Plan

## 1. Objective

Validate end-to-end stability, latency, and error-free behavior of the verified staging-only Vercel Preview deployment under a conservative 10-virtual-user (VU) read-only load before any higher-concurrency testing.

## 2. Target Environment

- **Target Base URL:** `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`
- **Allowed Host:** `motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`
- **Staging Backend:** Appwrite Cloud (`motherwood-toys-staging`, database `motherwood-database-staging`, storage `motherwood_media_staging`)
- **Redis State:** Intentionally absent on Preview (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` unset)
- **Authentication Bypass:** `x-vercel-protection-bypass` header loaded from `VERCEL_AUTOMATION_BYPASS_SECRET` (never logged or committed)
- **k6 Script:** `load-tests/smoke-test.js` (with `load-tests/lib/config.js`)

## 3. Load Profile

| Parameter | Value |
| --- | --- |
| Maximum VUs | `10` (`Math.min(cfg.profile.vus, 10)`) |
| Ramp-up Stage | `10s` (0 -> 10 VUs) |
| Steady-State Hold | `15s` (10 VUs) |
| Ramp-down Stage | `5s` (10 -> 0 VUs) |
| Total Duration | `30s` |
| Think Time | `sleep(2)` per iteration (after 6 GET requests) |
| Redirect Policy | `maxRedirects: 0`, per-request `redirects: 0` |
| Request Timeout | `10s` per request |

## 4. Automatic Abort & Pass/Fail Thresholds

| Metric | Threshold | Abort Behavior | Evaluation Delay |
| --- | --- | --- | --- |
| `http_req_failed` | `rate < 0.01` (< 1% failure rate) | `abortOnFail: true` | `5s` |
| `http_req_duration` (p95) | `p(95) < 2500` ms | `abortOnFail: true` | `10s` |
| `http_req_duration` (p99) | `p(99) < 4000` ms | Threshold check (non-aborting) | — |
| `http_reqs` | `count <= 600` total requests | `abortOnFail: true` | `5s` |

## 5. Monitoring Checklist (During & After Execution)

- **k6 Console Output:** Confirm zero aborted thresholds, `http_req_failed` rate `< 0.01`, `p(95) < 2500ms`, and `http_reqs <= 600`.
- **Vercel Preview Logs:** Check Deployment Logs on `motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app` for unexpected `5xx` responses, unhandled exceptions, or timeout warnings.
- **Appwrite Staging Console:** Verify `motherwood-toys-staging` / `motherwood-database-staging` request volume, latency, and absence of write mutations or quota spikes.

