# MotherWood Toys — Phase 5 Stage 5.5.1: Upstash Rate-Limiter Reliability Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit  
**Files Audited:** [rateLimit.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/rateLimit.js), [requestIp.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/requestIp.js), [enquiries/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/enquiries/route.js), [workshops/[id]/registrations/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/workshops/[id]/registrations/route.js), [admin/auth/login/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/auth/login/route.js)

---

## 1. Verification Results

- **Missing Config in Production (`rateLimit.js:140-148, 205-208`):** Fails **closed** (`allowed: false, unavailable: true` / `duplicate: false, unavailable: true`). Callers return HTTP `503`.
- **Redis Outage / Error in Production (`rateLimit.js:173-185, 231-237`):** Fails **closed** (`503`). Never permits protected operations when Redis is unreachable.
- **Consistent `Retry-After`:** Returned on both `429` and `503` responses (`retryAfterSeconds || 60`).
- **PII & Secret Protection:** All identifiers are SHA-256 hashed (`hashIdentifier`, 32 hex chars) before touching Redis. No credentials or raw Redis errors are exposed to callers.
- **No Unbounded Retry Loops:** Single Redis call per request; errors immediately fail closed in production.

---

## 2. Findings

### Finding P5-11 — Upstash Redis Client Uses Default `fetch` Timeout
- **Severity:** Informational
- **Affected File:** [rateLimit.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/rateLimit.js#L59-L68)
- **Evidence:** `new Redis({ url, token })` uses `@upstash/redis@1.41.1` default `fetch` behavior without an explicit short request timeout.
- **Potential Impact:** If Upstash REST stalls transiently, `enforceRateLimit` / `checkDuplicateSubmission` waits for the runtime default before failing closed (`503`).
- **Recommended Remediation:** Optional bounded `signal: AbortSignal.timeout(4000)` / retry-disabled Redis option only if supported cleanly by `@upstash/redis@1.41.1`, preserving immediate fail-closed `503` in production.
- **Implementation Required:** Optional (Low priority; current fail-closed behavior is strong).
- **Regression Risks:** Must not weaken fail-closed `503` behavior or alter `RATE_LIMIT_POLICIES` thresholds.

