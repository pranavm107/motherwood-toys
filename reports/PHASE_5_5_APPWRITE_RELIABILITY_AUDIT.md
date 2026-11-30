# MotherWood Toys — Phase 5 Stage 5.5.1: Appwrite Reliability Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit  
**Installed SDKs:** `node-appwrite@32.3.0`, `appwrite@29.4.0`

---

## 1. SDK Timeout & Cancellation Verification

Inspection of [client.js](file:///Users/pranavagneesh/motherwood-toys/node_modules/node-appwrite/dist/client.js#L770-L800) confirms:
- `Client.call()` and `Client.redirect()` invoke `undici.fetch(uri, { ...options, redirect: "manual" })`.
- `node-appwrite@32.3.0` does **not** expose a `setTimeout()` method or pass `AbortSignal` into `undici.fetch()`.
- Consequently, `AbortSignal.timeout()` does **not** cancel `node-appwrite` SDK requests, and a `Promise.race` timeout rejects only the caller while the underlying `undici` request continues in flight.

---

## 2. Findings

### Finding P5-06 — Appwrite SDK Calls Lack Bounded Timeouts
- **Severity:** Medium
- **Affected Files:** [server.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/server.js), [adminAuth.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/adminAuth.js), [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js), [enquiries.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiries.js), [storage.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/storage.js), [health/appwrite/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/health/appwrite/route.js)
- **Evidence:** All `TablesDB`, `Storage`, `Users`, and `Account` calls rely on `undici.fetch()` default timeouts (300s headers/body in undici), which exceed Vercel serverless function limits.
- **Potential Impact:** Hung Appwrite calls stall API routes until Vercel terminates the invocation. However, blindly racing **writes** with timeouts can cause uncertain write states (e.g. a registration or enquiry created in Appwrite after the caller timed out).
- **Recommended Remediation:** Apply a bounded `withReadTimeout(promise, ms)` helper **only to safe read paths** (`requireAdmin()` `account.get()`, `/api/health/appwrite`, cached public reads with `throwOnError: true`, admin list/get reads). Do **not** wrap non-idempotent writes (`createPublicEnquiry`, `createPublicWorkshopRegistration`) in timeout-and-retry wrappers.
- **Implementation Required:** Yes (Stage 5.5.3).
- **Regression Risks:** Low if restricted strictly to read operations; preserves `cachedPublic.js` `throwOnError: true` so timeouts are never cached as empty results.

### Finding P5-07b — Silent Error Swallowing in Read Helpers & Generic Error Mapping in Workshop Transactions
- **Severity:** Low
- **Affected Files:** [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js#L205-L207), [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js#L558-L615), [enquiries.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/enquiries.js#L79-L81)
- **Evidence:** `getWorkshopSeatStats()` and `resolveProductsMap()` catch all errors silently without structured operational logging. Atomic workshop seat reservations (`tablesDB.createTransaction`, `incrementRowColumn`, `createRow`, `updateTransaction`) properly roll back on error (`line 600`) and support `idempotencyKey` (`lines 526-552`).
- **Potential Impact:** Degraded stats/product enrichment goes unnoticed in logs during partial Appwrite degradation.
- **Recommended Remediation:** Emit sanitized structured warning logs (`code`, `type`, `operation`) in `getWorkshopSeatStats()` and `resolveProductsMap()` while preserving graceful degradation; keep atomic transaction rollback and `idempotencyKey` untouched.
- **Implementation Required:** Yes (Stage 5.5.3 / 5.5.5).
- **Regression Risks:** Minimal.

