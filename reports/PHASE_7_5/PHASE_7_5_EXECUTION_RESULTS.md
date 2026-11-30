# Phase 7.5 — 25-VU Read-Only Load Test Execution Results

## 1. Execution Summary (Measured)

- **Status:** **PASSED** (`exit code 0`, all thresholds and HTTP `200` checks passed, zero automatic aborts)
- **Target:** `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`
- **Script:** `load-tests/phase-7-5-smoke-test.js`
- **Execution Time:** `2026-11-30T06:35:25Z` – `2026-11-30T06:36:11Z` (`12:05:25` – `12:06:11` IST)
- **Actual Duration:** `45.1s` (`15s` ramp-up, `20s` steady-state hold, `10s` ramp-down + graceful completion)
- **Actual VUs:** `2` min, `25` max (`vus_max: 25`)
- **Completed Iterations:** `309` complete, `0` interrupted (`6.845367/s`)

## 2. Measured Results vs. Pre-Execution Estimates

| Metric | Pre-Execution Estimate | Measured Result |
| --- | --- | --- |
| Total Iterations | `~289` (range `~260–322`) | **`309`** (`0` interrupted) |
| Total HTTP Requests | `~1,734` (range `~1,560–1,932`) | **`1,854`** (`41.072204/s`) |
| Iteration Duration (`avg`) | `~2.81s` (from Phase 7.4) | **`2.74s`** (`min=2.51s`, `med=2.64s`, `p(95)=3.06s`, `p(99)=5.02s`, `max=6.84s`) |
| Vercel Data Transfer | `~69 MB` | **`72 MB`** received (`1.6 MB/s`), **`239 kB`** sent (`5.3 kB/s`) |

## 3. Threshold Results (Measured)

| Metric | Configured Threshold | Measured Result | Status |
| --- | --- | --- | --- |
| `http_req_duration` (p95) | `p(95) < 2000` ms (`abortOnFail: true`) | `262.45ms` | **PASS** |
| `http_req_duration` (p99) | `p(99) < 4000` ms | `544.34ms` | **PASS** |
| `http_req_failed` | `rate == 0` (`abortOnFail: true`, `expectedStatuses(200)`) | `0.00%` (`0 / 1854`) | **PASS** |
| `http_reqs` | `count <= 2200` (`abortOnFail: true`) | `1854` | **PASS** |

## 4. Status Distribution, Checks, & Latency (Measured)

- **Status Distribution:** `1,854 / 1,854` (`100.00%`) returned **HTTP `200`** (`0` `3xx` redirects, `0` `4xx`, `0` `5xx`).
- **Checks Succeeded:** `1,854` out of `1,854` (`100.00%`, `0` failed):
  - `home: status in [200]` — PASS
  - `product_detail: status in [200]` — PASS
  - `api_settings: status in [200]` — PASS
  - `api_instagram: status in [200]` — PASS
  - `api_workshops: status in [200]` — PASS
  - `api_health: status in [200]` — PASS
- **Request Latency (`http_req_duration`):**
  - `avg`: `122.02ms`
  - `min`: `58.05ms`
  - `med`: `85.22ms`
  - `p(95)`: `262.45ms`
  - `p(99)`: `544.34ms`
  - `max`: `2.76s`

## 5. Abort Conditions & Next Steps

- **Abort Conditions Triggered:** None (`0` interrupted iterations, `0` threshold violations).
- **Post-Execution Monitoring (Pending Manual Check):** Review Vercel Preview Logs (`motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`) and Appwrite `motherwood-toys-staging` console for `12:05:25`–`12:06:11` IST (`06:35:25Z`–`06:36:11Z`) to verify server-side cache hit/miss distribution, function durations, and quota usage.

## 6. Complete k6 Summary Output

```text
  █ THRESHOLDS 

    http_req_duration
    ✓ 'p(95)<2000' p(95)=262.45ms
    ✓ 'p(99)<4000' p(99)=544.34ms

    http_req_failed
    ✓ 'rate==0' rate=0.00%

    http_reqs
    ✓ 'count<=2200' count=1854


  █ TOTAL RESULTS 

    checks_total.......: 1854    41.072204/s
    checks_succeeded...: 100.00% 1854 out of 1854
    checks_failed......: 0.00%   0 out of 1854

    ✓ home: status in [200]
    ✓ product_detail: status in [200]
    ✓ api_settings: status in [200]
    ✓ api_instagram: status in [200]
    ✓ api_workshops: status in [200]
    ✓ api_health: status in [200]

    HTTP
    http_req_duration..............: avg=122.02ms min=58.05ms med=85.22ms p(95)=262.45ms p(99)=544.34ms max=2.76s
      { expected_response:true }...: avg=122.02ms min=58.05ms med=85.22ms p(95)=262.45ms p(99)=544.34ms max=2.76s
    http_req_failed................: 0.00%  0 out of 1854
    http_reqs......................: 1854   41.072204/s

    EXECUTION
    iteration_duration.............: avg=2.74s    min=2.51s   med=2.64s   p(95)=3.06s    p(99)=5.02s    max=6.84s
    iterations.....................: 309    6.845367/s
    vus............................: 3      min=2         max=25
    vus_max........................: 25     min=25        max=25

    NETWORK
    data_received..................: 72 MB  1.6 MB/s
    data_sent......................: 239 kB 5.3 kB/s

running (0m45.1s), 00/25 VUs, 309 complete and 0 interrupted iterations
default ✓ [ 100% ] 00/25 VUs  45s
```

