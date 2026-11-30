# Phase 7.1: Execution Runbook
## MotherWood Toys | Safe Staged Load-Test Execution Procedure

**Date:** 2026-11-29  
*(Do NOT execute without explicit approval and verified staging isolation.)*

1. **Pre-Flight:** Verify `STAGING_BASE_URL` points to Vercel Preview/Staging (never production), verify `motherwood-toys-staging` + staging Upstash DB, and run `node --env-file=.env.staging-restore scripts/verify-staging-restore.mjs`.
2. **Smoke (10 VUs):**
   ```bash
   STAGING_BASE_URL="https://<staging-preview>" LOAD_TEST_STAGING_CONFIRMED=true k6 run load-tests/smoke-test.js
   ```
3. **Baseline (50 VUs):**
   ```bash
   STAGING_BASE_URL="https://<staging-preview>" LOAD_TEST_STAGING_CONFIRMED=true k6 run load-tests/public-read-test.js
   ```
4. **Progressive Stages (100–10,000 VUs, only after paid tier & quota approval):** Set `LOAD_TEST_STAGE=stage1`..`stage7` and `LOAD_TEST_LARGE_SCALE_APPROVED=true` with `load-tests/ramping-vus-test.js`.
5. **Emergency Stop:** Abort k6 (`Ctrl+C` or Grafana Cloud k6 Stop) immediately if `5xx > 2%`, `P95 > 5,000 ms`, or provider quotas approach limits.
6. **Post-Test Cleanup:** Delete synthetic staging test records and re-run `scripts/verify-staging-restore.mjs`.

