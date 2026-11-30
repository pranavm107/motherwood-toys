# Phase 7.4 — Safety Review

## 1. Environment & Target Isolation

- **Production Blocklist:** `load-tests/lib/config.js` explicitly blocks `motherwood-toys.vercel.app`, `www.motherwood-toys.vercel.app`, and `*.motherwood-toys.vercel.app`.
- **Host Allowlist Enforcement:** Execution requires `LOAD_TEST_STAGING_CONFIRMED=true` and `LOAD_TEST_ALLOWED_HOST=motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app` matching the parsed `STAGING_BASE_URL` hostname.
- **HTTPS Enforcement:** Remote hosts must use `https://`.
- **VU Cap:** `load-tests/smoke-test.js` enforces `Math.min(cfg.profile.vus, 10)` so VUs cannot exceed `10` even if misconfigured.

## 2. Redirect & Network Safety

- **No Redirect Following:** Global `maxRedirects: 0` and per-request `redirects: 0` prevent k6 from following redirects to external hosts or unexpected endpoints.
- **Bounded Timeout:** Each GET request has `timeout: "10s"`.
- **Bounded Volume:** `http_reqs` threshold `count<=600` with `abortOnFail: true` (`delayAbortEval: "5s"`) stops execution automatically if total requests approach the cap.
- **Error & Latency Circuit Breakers:** `http_req_failed` (`rate<0.01`, `abortOnFail: true`) and `http_req_duration` (`p(95)<2500`, `abortOnFail: true`) halt the run on degradation.

## 3. Data, Redis & Secret Hygiene

- **Zero Writes:** Only `http.get` is invoked in `load-tests/smoke-test.js`. No `POST`, `PUT`, `PATCH`, or `DELETE` requests exist in the script.
- **Zero Redis Dependency:** Public GET routes were verified in Phase 7.3 to function without `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN`.
- **Bypass Secret Protection:** `getStagingRequestHeaders()` in `load-tests/lib/config.js` reads `__ENV.VERCEL_AUTOMATION_BYPASS_SECRET` into the `x-vercel-protection-bypass` header without printing or logging it. In `.env.local`, the secret remains gitignored and is passed to `k6 run` via shell environment substitution without echoing.
- **Application Code Untouched:** No files under `src/` or production configuration were modified.

