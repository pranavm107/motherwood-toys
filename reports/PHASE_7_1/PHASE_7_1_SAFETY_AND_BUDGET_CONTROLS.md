# Phase 7.1: Safety and Budget Controls
## MotherWood Toys | Guardrails, Stop Conditions & Manual Actions

**Date:** 2026-11-29

---

## 1. Automated Controls Implemented in `load-tests/lib/config.js`
- **Production URL Rejection:** Blocks `motherwood-toys.vercel.app` and `www.motherwood-toys.vercel.app`.
- **Explicit Staging Confirmation:** Requires `STAGING_BASE_URL` and `LOAD_TEST_STAGING_CONFIRMED=true`.
- **50-VU Large-Scale Gate:** Any stage or `LOAD_TEST_MAX_VUS > 50` aborts unless `LOAD_TEST_LARGE_SCALE_APPROVED=true`.
- **Write-Path Gate:** `enquiry-write-test.js` and `workshop-registration-test.js` abort unless `LOAD_TEST_ALLOW_WRITES=true`.
- **No Hardcoded Credentials:** Admin credentials and workshop IDs are read strictly from env vars.
- **Duplicate Prevention:** Write scripts use unique per-VU/iteration synthetic phone numbers, emails, and `Idempotency-Key` headers.

## 2. Controls Requiring Manual Action / External Dashboards
- **Provider Quota & Billing Caps:** Confirm Vercel, Appwrite, and Upstash plans/quotas and configure spending caps in each dashboard before running >50 VUs.
- **Dedicated Staging Upstash DB:** Required before executing live Redis write/login tests.
- **Test Data Cleanup:** Delete synthetic `loadtest-*` / `k6-load-test` records in `motherwood-database-staging` after write tests and re-run `scripts/verify-staging-restore.mjs`.

