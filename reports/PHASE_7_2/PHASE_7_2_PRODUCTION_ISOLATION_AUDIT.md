# Phase 7.2: Production Isolation Audit
## MotherWood Toys | Target Guardrails & Host Verification

**Date:** 2026-11-29

1. **Unconditional Production Host Block:** `load-tests/lib/config.js` blocks `motherwood-toys.vercel.app`, `www.motherwood-toys.vercel.app`, and `*.motherwood-toys.vercel.app` even if `LOAD_TEST_STAGING_CONFIRMED=true` is set (verified via `k6 inspect` returning `ABORT: Production host (motherwood-toys.vercel.app) is strictly prohibited.`).
2. **Explicit Host Allowlist Match:** `LOAD_TEST_ALLOWED_HOST` must exactly match the parsed hostname of `STAGING_BASE_URL` (prevents typos or unexpected aliases).
3. **HTTPS Enforcement:** Remote `STAGING_BASE_URL` values must use `https://` (`http://` permitted only for `localhost` / `127.0.0.1`).
4. **Write & Admin Isolation:** `enquiry-write-test.js` and `workshop-registration-test.js` require `LOAD_TEST_ALLOW_WRITES=true`; `admin-authenticated-test.js` requires `LOAD_TEST_ALLOW_ADMIN=true`. Both remain disabled until a dedicated staging Upstash Redis database is provisioned.

