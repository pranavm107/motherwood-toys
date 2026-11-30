# Phase 6.6: Scalability Roadmap
## MotherWood Toys | Staged Path to High-Concurrency Validation

**Assessment Date:** 2026-11-29

---

### Stage 1: Before Increasing Public Traffic
- Manually verify `fileSecurity: true` and bucket permissions on production `motherwood_media` in Appwrite Cloud Console.
- Manually verify current usage, quotas, and spending caps on Appwrite, Vercel, and Upstash dashboards.
- Confirm encrypted Google Drive backup schedule and run `verify-drive-backup.mjs`.
- Establish monitoring/alerting thresholds (`5xx`, `429`, `503` spikes) and confirm production env configuration.

### Stage 2: Before Moderate Growth
- Provision a dedicated cloud staging deployment (Vercel Preview/Staging + staging Upstash Redis).
- Verify resource budgets across Appwrite, Vercel, and Upstash staging/production projects.
- Benchmark authenticated admin `200` operations and expand `X-Request-ID` + `durationMs` + dependency timing observability.
- Validate cache invalidation and database pagination at 1,000–10,000 synthetic rows.

### Stage 3: Before Large-Scale Growth
- Upgrade Appwrite, Vercel, and Upstash plans based on measured usage.
- Run progressive cloud-hosted concurrency tests (`100 -> 250 -> 500 -> 1,000` VUs) and multi-hour endurance tests.
- Measure deployed Vercel Serverless / Fluid Compute, Edge CDN hit ratios, live Upstash Redis throughput, and Appwrite DB/Storage consumption.

### Stage 4: Before Claiming 10,000+ Users
- Define an explicit user traffic model (separating concurrent sessions, active users, think time, and request concurrency / RPS).
- Include both cache-hit and cache-miss ratios, read-heavy and write-heavy journeys, and live Appwrite/Redis failure scenarios.
- Execute controlled `10,000+` VU simulation on upgraded cloud staging after budget approval, recording actual `P50`, `P95`, `P99`, RPS, throughput, error rate, and resource consumption.

