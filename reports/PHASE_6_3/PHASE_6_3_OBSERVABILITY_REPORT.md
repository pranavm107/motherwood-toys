# Phase 6.3: Observability Report
## MotherWood Toys | Request IDs, Duration Telemetry & Error Classification

**Date:** 2026-11-29  
**Source:** `src/lib/logger.js`, `src/lib/requestId.js`, `src/app/api/**`

---

## 1. Improvements Implemented

- **`GET /api/workshops/[id]` (`src/app/api/workshops/[id]/route.js`):** Added `getOrCreateRequestId(request)`, `withRequestIdHeader()`, `durationMs` timing, and sanitized `logger.info` / `logger.error` events (`200`, `404`, `503`).
- **`GET /api/health/appwrite` (`src/app/api/health/appwrite/route.js`):** Added `getOrCreateRequestId(request)`, `withRequestIdHeader()`, `durationMs` timing, and `health.appwrite.checked` structured log (`200` / `503`).
- **`GET /api/admin/overview` & `GET /api/admin/enquiries`:** Added `durationMs` to `auth_rejected` warnings and `read_failed` / `list_failed` error logs while preserving existing zero-stdout-on-200 regression contracts (`tests/phase5-7-2-request-id-logging.test.mjs`).

---

## 2. Sensitive-Data & Prerender Protections

- **Zero PII / Secrets:** `logger.js` enforces `ALLOWED_LOG_FIELDS` allowlisting and `SENSITIVE_PATTERN` regex redaction.
- **Static Prerender Preservation:** Parameterless `GET` routes (`/api/settings`, `/api/instagram`) were intentionally left without `request` header parsing so they remain `○ (Static)` prerendered at build time.
- **Gap Remaining:** Dependency sub-operation durations (Appwrite vs. Redis) are not separately logged on every route; total route `durationMs` is recorded on instrumented routes.

