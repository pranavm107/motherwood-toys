# Phase 5: API Resilience, External Services and Scalability Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28

---

## 1. External Service Inventory & Timeout / Retry Findings

| Service | Usage | Timeout Handling | Retry / Fallback | Finding |
|---|---|---|---|---|
| **Appwrite Cloud (`sgp`)** | DB, Auth (`Account.get()`, REST login), Storage | **P5-05 (Medium):** `fetch()` in `POST /api/admin/auth/login` has **no `AbortSignal.timeout()`**; `node-appwrite` SDK calls have no explicit timeout wrapper. | Read helpers (`products.js`, `workshops.js`, `settings.js`, `instagram.js`) degrade gracefully to `[]` / defaults on read failure; write routes return generic `500`/`503`. | Add `AbortSignal.timeout(8000)` to login `fetch()`; keep non-idempotent writes (`createPublicEnquiry`, `createPublicWorkshopRegistration`) **non-retried** automatically. |
| **Upstash Redis** | Rate limiting (`enforceRateLimit`) & 60s dedupe (`checkDuplicateSubmission`) | Relies on `@upstash/redis` default `fetch` timeout. | **Fail-closed (`503`) in production** if unconfigured or unreachable; isolated in-memory fallback in non-production. | Strong failure isolation; preserves security over availability on abuse-prone write endpoints. |
| **Google Drive OAuth2** | Offline/CI encrypted backups (`src/lib/backup/googleDrive.mjs`) | Handled by `googleapis` HTTP client. | `withRetry()` with exponential backoff (3 attempts) on transient `429`/`5xx`/network errors; SHA-256 + MD5 upload verification. | Well-isolated from web runtime; runs only in GitHub Actions / CLI. |

---

## 2. Rate Limiting & Traffic Management (`src/lib/rateLimit.js`, `src/lib/requestIp.js`)

- **Current Policies:** `admin_login` (5/15m), `enquiries` (5/15m), `enquiry_uploads` (5/15m), `workshop_registrations` (5/15m).
- **Assessment:** Appropriate for current traffic. Identifiers are SHA-256 hashed (`hashIdentifier`); `getTrustedClientIp()` prioritizes `x-vercel-forwarded-for`, `cf-connecting-ip`, and `x-real-ip` without trusting spoofable leftmost `x-forwarded-for`.
- **Public Read Protection:** Public read endpoints (`/api/workshops`, `/api/instagram`, `/api/settings`, `/products/[slug]`) currently have no rate limit; adding Next.js caching (`P5-01`) protects Appwrite from read amplification without adding Upstash Redis cost.

---

## 3. Horizontal Scalability & Stateless Architecture

- **Stateless Auth & Rate Limiting:** Session verification (`Account.get()`) and rate limiting (Upstash Redis) are 100% distributed across Vercel serverless instances.
- **Instance-Local State (Harmless Only):** `cachedHealth` (`/api/health/appwrite`) and `cachedRedisClient`/`cachedLimiters` (`rateLimit.js`) are harmless per-instance optimizations. `devRateStore`/`devDedupeStore` are strictly disabled in production (`NODE_ENV === "production"`).
- **Verdict:** Architecture is horizontally scalable across multiple Vercel instances.

