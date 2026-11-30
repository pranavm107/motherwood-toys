# Phase 7.2: Staging Connectivity Report
## MotherWood Toys | Pre-Smoke Connectivity Check Plan

**Date:** 2026-11-29

- **Appwrite Staging (`motherwood-toys-staging`):** Previously verified in Phase 6.4/6.5 (`8/8` tables, `3/3` records, `2/2` files, `fileSecurity: true`).
- **Upstash Staging:** **Not provisioned** (Free-tier 1-DB limit). Write/login tests remain disabled.
- **Vercel Preview Connectivity Checks (Prepared, NOT Executed — Pending Approval & Preview URL):**
  Once the Preview URL is deployed, run single-request `GET` checks against `/`, `/products/koala-swing`, `/api/settings`, `/api/instagram`, `/api/workshops`, and `/api/health/appwrite` (`200 OK`, verifying zero production data leakage).

