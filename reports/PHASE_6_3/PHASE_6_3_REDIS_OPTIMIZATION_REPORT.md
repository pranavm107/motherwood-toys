# Phase 6.3: Redis Optimization Report
## MotherWood Toys | Upstash Rate Limiting & Duplicate-Submission Audit

**Date:** 2026-11-29  
**Source Inspected:** `src/lib/rateLimit.js`, `src/lib/requestIp.js`

---

## 1. Architecture & Client Reuse Verification

- **Module-Level Singleton Reuse:** `getRedisClient()` (`src/lib/rateLimit.js:60-69`) and `getRatelimiter()` (`lines 71-88`) already reuse a single `Redis` REST client (`cachedRedisClient`) and `Map` of `Ratelimit` instances (`cachedLimiters`) across warm serverless invocations.
- **Analytics Disabled:** `analytics: false` avoids extra analytics command overhead.
- **Zero PII in Redis:** All identifiers are SHA-256 hashed (`hashIdentifier()`, 32-char hex prefix) before key construction.

---

## 2. Rate-Limiting & Deduplication Analysis

| Policy / Guard | Routes | Limit / TTL | Redis Ops/Req | Failure Behavior (Prod) |
|---|---|---|---|---|
| `enquiries` | `POST /api/enquiries` | 5 req / 15 min per IP | Sliding window + `SET NX EX 60s` (~2+ cmds) | Fail-closed (`503`) |
| `enquiry_uploads` | `POST /api/enquiries` (with file) | 5 req / 15 min per IP | +1 sliding window (~3+ cmds total) | Fail-closed (`503`) |
| `workshop_registrations` | `POST /api/workshops/[id]/registrations` | 5 req / 15 min per IP | Sliding window + `SET NX EX 60s` (~2+ cmds) | Fail-closed (`503`) |
| `admin_login` | `POST /api/admin/auth/login` | 5 req / 15 min per `IP:email` | Sliding window (~1+ cmd) | Fail-closed (`503`) |

- **IP Extraction (`src/lib/requestIp.js`):** Prioritizes `x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`, `request.ip`, and only consults rightmost `x-forwarded-for` if `TRUST_PROXY_FORWARDED_FOR=true`.
- **Decision:** No code changes made to `rateLimit.js`. Existing singleton reuse, atomic `SET NX EX`, and fail-closed security posture are already well-tuned; weakening fail-closed behavior or rate limits is rejected on security grounds.

