# MotherWood Toys — Phase 5 Stage 5.7: Production Observability Audit

**Project:** MotherWood Toys  
**Stage:** 5.7 – Assessment (Read-Only)  
**Baseline Commit:** `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`  
**Audit Date:** 29 November 2026

---

## 1. Current State Summary

Stage 5.5.5 introduced `src/lib/logger.js` (JSON logging with `ALLOWED_LOG_FIELDS`, `sanitizeError()`, circular/crash isolation, and production `debug` suppression) integrated into `adminAuth.js`, `adminLogin.js`, `readTimeout.js`, `health.js`, `storage.js`, `rateLimit.js`, `googleDrive.mjs`, and backup/restore scripts.

---

## 2. Findings

### Finding P5-18 — No Automated Health/Uptime Alerting & Unmigrated Secondary API Route Logs
- **Severity:** Medium
- **Evidence:** [health/appwrite/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/health/appwrite/route.js), [overview/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/overview/route.js#L15-L18), and 10 other `src/app/api/**/route.js` catch blocks.
- **Existing Control:** `/api/health/appwrite` returns `503` on Appwrite outage/timeout; secondary route catch blocks log sanitized `{ code, type }`.
- **Identified Gap:** No external uptime check polls `/api/health/appwrite`; secondary routes omit `timestamp`, `event`, and `service` JSON fields.
- **Recommended Remediation:** Configure external uptime monitoring on `GET /api/health/appwrite` (and `/`), and migrate remaining API route catch blocks to `logger.error()`.
- **Implementation Risk:** Low.
- **Validation Method:** Automated logger tests (`stdout`/`stderr` capture) + uptime monitor dry check.
- **Production Changes Necessary:** Yes (external uptime monitor configuration; low-risk code update).

### Finding P5-21 — Missing Request Correlation ID Across API Logs
- **Severity:** Low
- **Evidence:** [logger.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/logger.js) supports `requestId` in `ALLOWED_LOG_FIELDS`, but handlers do not populate it.
- **Existing Control:** `ALLOWED_LOG_FIELDS` includes `requestId` with `SAFE_IDENTIFIER_REGEX` validation.
- **Identified Gap:** Multiple logs emitted during a single request cannot be correlated by `requestId`.
- **Recommended Remediation:** Generate a per-request `requestId` (`crypto.randomUUID().slice(0, 12)`) in key API handlers and pass to `logger`.
- **Implementation Risk:** Minimal.
- **Validation Method:** Unit tests asserting valid `requestId` format and zero PII.
- **Production Changes Necessary:** Code-only (via normal release).

