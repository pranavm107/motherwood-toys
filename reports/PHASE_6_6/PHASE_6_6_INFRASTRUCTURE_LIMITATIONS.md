# Phase 6.6: Infrastructure Limitations
## MotherWood Toys | Free-Tier Constraints & Unverified Quotas

**Assessment Date:** 2026-11-29  
*(All three providers are on **Free** plans; actual current usage and remaining monthly quotas remain **`UNVERIFIED`** due to lack of external dashboard access.)*

---

## 1. Appwrite Free
- **Published Limits (`https://appwrite.io/pricing`, accessed 2026-11-29):** `500,000` database reads/month (counted by **returned rows**, not API requests), `250,000` database writes/month, `2 GB` storage, `5 GB/month` API bandwidth.
- **Operational Risks:** Free projects **freeze** when resource limits are reached and **pause after one week of inactivity**. Remote `sgp.cloud.appwrite.io` latency (`~110–225 ms` per uncached op) and `Promise.race` non-cancelling timeouts (`node-appwrite@32.3.0`) constrain uncached DB/storage throughput.
- **Account-Specific Remaining Quota:** **`UNVERIFIED`**.

## 2. Vercel Free (Hobby)
- **Published Limits (`https://vercel.com/docs`, accessed 2026-11-29):** `1,000,000` function invocations/month, `100 GB` Fast Data Transfer, `10 GB` Fast Origin Transfer, `4 hrs` Active CPU, `360 GB-hrs` Provisioned Memory, `300 s` max Fluid Compute duration, up to `30,000` platform concurrency ceiling (not a capacity guarantee).
- **Operational & Testing Limitations:** No separate Vercel staging deployment was available in Phase 6.5; therefore, Vercel serverless cold starts, Fluid Compute scaling, and Edge CDN capacity under concurrency remain **untested**.
- **Account-Specific Remaining Quota:** **`UNVERIFIED`**.

## 3. Upstash Free
- **Published Limits (`https://upstash.com/docs`, accessed 2026-11-29):** `500,000` commands/month, `250 MB` storage, `10 GB/month` bandwidth, up to `10,000 commands/sec` ceiling.
- **Operational Risks:** Every public write (`POST /api/enquiries`, `POST /api/workshops/[id]/registrations`) consumes 2–3+ Redis commands, and `rateLimit.js` **fails closed (`503`)** if Upstash quota is exhausted or unreachable. Production Redis was isolated during Phase 6.5, so live Upstash throughput is **untested**.
- **Account-Specific Remaining Quota:** **`UNVERIFIED`**.

