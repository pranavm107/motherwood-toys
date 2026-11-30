# Phase 7.4 — 10-VU Read-Only Smoke Test Execution Results

## 1. Execution Summary

- **Status:** **PASSED** (`exit code 0`, all thresholds and checks passed, zero aborted thresholds)
- **Target:** `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`
- **Script:** `load-tests/smoke-test.js`
- **Execution Mode:** Local k6 (`k6 run`) against Staging Vercel Preview with `x-vercel-protection-bypass` loaded from gitignored `.env.local`
- **Actual Duration:** `30.9s` (`10s` ramp-up, `15s` steady-state, `5s` ramp-down + graceful completion)
- **Actual VUs:** `1` min, `10` max (`vus_max: 10`)
- **Completed Iterations:** `84` complete, `0` interrupted (`2.718917/s`)

## 2. Threshold Results

| Metric | Configured Threshold | Observed Result | Status |
| --- | --- | --- | --- |
| `http_req_duration` (p95) | `p(95) < 2500` ms (`abortOnFail: true`) | `304.9ms` | PASS |
| `http_req_duration` (p99) | `p(99) < 4000` ms | `1.02s` | PASS |
| `http_req_failed` | `rate < 0.01` (`abortOnFail: true`) | `0.00%` (`0 / 504`) | PASS |
| `http_reqs` | `count <= 600` (`abortOnFail: true`) | `504` | PASS |

## 3. HTTP, Check, & Network Metrics

- **Total HTTP Requests:** `504` (`16.3135/s`)
- **HTTP Failures:** `0` out of `504` (`0.00%`)
- **Checks Succeeded:** `504` out of `504` (`100.00%`)
  - `home: status in [200]` — PASS
  - `product_detail: status in [200]` — PASS
  - `api_settings: status in [200]` — PASS
  - `api_instagram: status in [200]` — PASS
  - `api_workshops: status in [200]` — PASS
  - `api_health: status in [200]` — PASS
- **Request Latency (`http_req_duration`):**
  - `avg`: `132.28ms`
  - `min`: `56.36ms`
  - `med`: `81.6ms`
  - `p(95)`: `304.9ms`
  - `p(99)`: `1.02s`
  - `max`: `1.98s`
- **Iteration Duration (`iteration_duration`):**
  - `avg`: `2.81s`, `min`: `2.52s`, `med`: `2.61s`, `p(95)`: `3.7s`, `p(99)`: `5.77s`, `max`: `6.43s`
- **Network Transfer:** `20 MB` received (`637 kB/s`), `72 kB` sent (`2.3 kB/s`)

## 4. Abort & Anomaly Review

- **Automatic Aborts:** None triggered (`0` interrupted iterations).
- **Unexpected Behavior:** None observed in k6 output.
- **Vercel Preview & Appwrite Staging Monitoring:** All `504` requests—including `/api/health/appwrite` (`api_health`) and dynamic Appwrite-backed routes—returned HTTP `200` with `0.00%` error rate. Review the Vercel Preview Deployment Logs and Appwrite `motherwood-toys-staging` console directly to confirm zero server-side warnings or quota anomalies before authorizing Phase 7.5.

## 5. Complete k6 Summary Output

```text
  █ THRESHOLDS 

    http_req_duration
    ✓ 'p(95)<2500' p(95)=304.9ms
    ✓ 'p(99)<4000' p(99)=1.02s

    http_req_failed
    ✓ 'rate<0.01' rate=0.00%

    http_reqs
    ✓ 'count<=600' count=504


  █ TOTAL RESULTS 

    checks_total.......: 504     16.3135/s
    checks_succeeded...: 100.00% 504 out of 504
    checks_failed......: 0.00%   0 out of 504

    ✓ home: status in [200]
    ✓ product_detail: status in [200]
    ✓ api_settings: status in [200]
    ✓ api_instagram: status in [200]
    ✓ api_workshops: status in [200]
    ✓ api_health: status in [200]

    HTTP
    http_req_duration..............: avg=132.28ms min=56.36ms med=81.6ms p(95)=304.9ms p(99)=1.02s max=1.98s
      { expected_response:true }...: avg=132.28ms min=56.36ms med=81.6ms p(95)=304.9ms p(99)=1.02s max=1.98s
    http_req_failed................: 0.00% 0 out of 504
    http_reqs......................: 504   16.3135/s

    EXECUTION
    iteration_duration.............: avg=2.81s    min=2.52s   med=2.61s  p(95)=3.7s    p(99)=5.77s max=6.43s
    iterations.....................: 84    2.718917/s
    vus............................: 3     min=1        max=10
    vus_max........................: 10    min=10       max=10

    NETWORK
    data_received..................: 20 MB 637 kB/s
    data_sent......................: 72 kB 2.3 kB/s

running (0m30.9s), 00/10 VUs, 84 complete and 0 interrupted iterations
default ✓ [ 100% ] 00/10 VUs  30s
```

