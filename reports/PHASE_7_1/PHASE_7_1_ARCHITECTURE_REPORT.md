# Phase 7.1: Distributed Load Testing Architecture Report
## MotherWood Toys | Cloud Staging Topology

**Date:** 2026-11-29  
**Scope:** Infrastructure design only (zero load tests executed in Phase 7.1).

---

## 1. Target Distributed Load-Testing Topology

```text
Grafana Cloud k6 (or k6 CLI)
   │  HTTPS (STAGING_BASE_URL only; production URLs blocked)
   ▼
Vercel Preview / Staging Deployment
   ├──► Appwrite Cloud Staging (`motherwood-toys-staging`, `motherwood-database-staging`, `motherwood_media_staging`)
   └──► Upstash Redis Staging (Dedicated staging Redis DB; required before write/login load tests)
```

---

## 2. Isolation & Plan Limitations
- **Production Isolation:** Production `https://motherwood-toys.vercel.app`, production Appwrite, and production Upstash Redis must **never** be targeted.
- **Upstash Staging Limitation:** Current Free-tier Upstash account allows **1 database** on the Free plan (`https://upstash.com/docs`). If a separate staging Upstash database cannot be provisioned under the existing Free account without touching production Redis or upgrading, **live Redis write/login load tests (`enquiry-write-test.js`, `workshop-registration-test.js`, `admin-authenticated-test.js`) must remain stopped** until a dedicated staging Redis instance is available.

