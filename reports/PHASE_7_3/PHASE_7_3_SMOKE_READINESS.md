# Phase 7.3: Smoke Readiness
## MotherWood Toys | 10-VU Read-Only Smoke Test Gate

**Date:** 2026-11-29  
**10-VU Read-Only Smoke Test Status:** **NOT READY — BLOCKED BY VERCEL DEPLOYMENT PROTECTION (`302`) & UNVERIFIED PREVIEW ENV VARS**

### Blockers to Resolve Before Requesting Smoke-Test Approval
1. **Confirm Preview Environment Variables:** Verify in Vercel Dashboard that Preview uses `motherwood-toys-staging`, `motherwood-database-staging`, `motherwood_media_staging`, and does **not** use production Appwrite or production Upstash Redis.
2. **Enable Automated Access to Preview:** Either configure **Vercel Protection Bypass for Automation** (`x-vercel-protection-bypass` header passed via env var to k6) or disable Vercel Authentication on the Preview deployment.
3. **Re-run Phase 7.3 Single-Request `GET` Checks:** Confirm all 6 endpoints return `200 OK` from the Next.js app (including `/api/health/appwrite` `{"ok":true,"status":"connected"}`) before launching the 10-VU k6 smoke test.

