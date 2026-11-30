# Phase 8.2: Backend Reliability Remediation Batch A Results

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Date:** 2026-11-30  
**Scope:** Batch A (`R-01`, `R-02`) — No other findings (`R-03`+) implemented.

---

## 1. Part A (`R-01`): `withReadTimeout()` Verification & Reclassification

### Empirical Reproduction Attempt
- **File Inspected:** [src/lib/appwrite/readTimeout.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/readTimeout.js) (`withReadTimeout`)
- **Test Executed:** Created a deferred promise, raced it with `withReadTimeout(deferred, { timeoutMs: 15 })`, allowed the timeout to reject with `AppwriteReadTimeoutError`, then rejected the underlying deferred promise 30ms later while listening for `process.on("unhandledRejection")`.
- **Result:** **0 `unhandledRejection` events occurred.** Per the ECMAScript `Promise.race` specification, `Promise.race` attaches `.then(resolve, reject)` handlers to every promise in the iterable, so the losing promise's late rejection is already handled.
- **Final Classification:** **False Positive** for the alleged unhandled promise rejection. Per instructions, `src/lib/appwrite/readTimeout.js` was **not modified** and no unnecessary rejection suppression was added.
- **Separate SDK Limitation (Retained):** `node-appwrite@32.3.0` uses internal `undici.fetch()` without accepting a timeout option or `AbortSignal`. `withReadTimeout()` bounds the caller's wait time, **but does not cancel the underlying in-flight network request**, which continues running until the OS/undici socket timeout.

---

## 2. Part B (`R-02`): Workshop Deletion Reliability (`deleteAdminWorkshop`)

### Implementation Details
- **File Modified:** [src/lib/appwrite/workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js) (`deleteAdminWorkshop`, `listAllRegistrationIdsForWorkshop`)
- **Caller Preserved:** `DELETE /api/admin/workshops/[id]` (`src/app/api/admin/workshops/[id]/route.js`) continues to enforce `requireAdmin(request)` and `revalidateTag("workshops", "max")`.

### Deletion Ordering & Retry Strategy
1. **Workshop Row First:**
   - `deleteAdminWorkshop()` fetches the workshop row via `getRow`. If `deleteRow(workshopsTableId, id)` fails, the operation aborts immediately — **zero registration rows and zero storage files are touched**.
2. **Safe Idempotent Retry for Partial Registration Cleanup:**
   - If `getRow(workshopsTableId, id)` returns `404` (e.g., a retry after the workshop row was deleted but registration cleanup failed), `listAllRegistrationIdsForWorkshop(tablesDB, id)` checks whether any orphaned registrations remain for `workshopId = id`.
   - If `0` registrations remain, `deleteAdminWorkshop` throws `404` (preserving standard `404 Workshop not found` semantics).
   - If orphaned registrations remain, `deleteAdminWorkshop` proceeds to clean them up.
3. **Cursor-Paginated Registration Cleanup (No 200-Row Cap):**
   - `listAllRegistrationIdsForWorkshop` collects all registration IDs using `Query.limit(100)` + `Query.cursorAfter(cursor)` *before* deleting rows (avoiding `cursorAfter` failures on just-deleted row IDs).
   - Each registration row is deleted; `404` (already deleted) is treated as idempotent, while any other error increments `failedRegistrations` and logs sanitized metadata via `logger.warn("workshop.delete.registrations_incomplete", ...)` (no customer PII, no secrets).
   - If any registration cleanup fails, `deleteAdminWorkshop` throws `WORKSHOP_CLEANUP_INCOMPLETE` instead of silently swallowing errors.
4. **Storage Image Deleted Last:**
   - Only after the workshop row and all registration rows are deleted does `deleteAdminWorkshop` call `deleteMediaFile(existing.imageFileId)`.
   - `404` (already deleted) is treated as idempotent; any other error logs `logger.warn("workshop.delete.storage_incomplete", ...)` and throws `WORKSHOP_STORAGE_CLEANUP_INCOMPLETE` rather than silently swallowing the failure.

### Remaining Limitations (No Schema Change)
- Because no database schema change or persistent deletion ledger was introduced, if `deleteAdminWorkshop` deletes the workshop row and all registrations, and the process crashes *before* `deleteMediaFile(imageFileId)` completes, a subsequent retry of `deleteAdminWorkshop(id)` will see `0` remaining registrations and `404` on the workshop row, so it will not know the old `imageFileId`. Full recovery of that orphaned image would require a persistent deletion ledger or a scheduled DB-to-Storage orphan reconciliation job.

---

## 3. Files Modified & Created

### Modified
- [src/lib/appwrite/workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js) — Replaced `Query.limit(200)` registration cleanup and unsafe pre-DB image deletion with `listAllRegistrationIdsForWorkshop` + safe ordered `deleteAdminWorkshop` with sanitized error logging and retry support.

### Created
- [tests/phase8-2-batch-a-reliability.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase8-2-batch-a-reliability.test.mjs) — 7 focused unit tests covering `withReadTimeout` (success, failure, late rejection with 0 `unhandledRejection`s) and `deleteAdminWorkshop` (0 regs, 250 regs across 3 pages, workshop DB failure, registration cleanup failure + idempotent retry, storage cleanup failure).
- [reports/PHASE_8/PHASE_8_2_BATCH_A_RESULTS.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_8/PHASE_8_2_BATCH_A_RESULTS.md) — This report.

### Unmodified
- [src/lib/appwrite/readTimeout.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/readTimeout.js) (R-01 false positive; untouched).
- All Phase 8.1 Batch A & Batch B files and all pre-existing uncommitted work.

---

## 4. Test, Lint, and Build Results

- **Focused & Regression Test Suite:**
  ```bash
  node --env-file=.env.local --test \
    tests/phase8-2-batch-a-reliability.test.mjs \
    tests/phase5-5-appwrite-resilience.test.mjs \
    tests/phase5-3-database.test.mjs \
    tests/phase8-1-batch-a-security.test.mjs \
    tests/phase8-1-batch-b-security.test.mjs
  ```
  **Result:** **37 / 37 passed**, **0 failed**, **0 skipped**.
- **ESLint (`npm run lint`):** Passed with **0 errors** (9 pre-existing warnings in `load-tests/*.js`).
- **Production Build (`npm run build`):** Passed (`✓ Compiled successfully`, 38/38 static/PPR pages generated).

---

## 5. Git Diff Summary

- **Batch A (Phase 8.2) Modified Tracked File (1):** `src/lib/appwrite/workshops.js` (`+141/-31` lines vs HEAD, preserving existing uncommitted Phase 5/6 changes in `workshops.js`).
- **Batch A (Phase 8.2) Added Files (2):** `tests/phase8-2-batch-a-reliability.test.mjs`, `reports/PHASE_8/PHASE_8_2_BATCH_A_RESULTS.md`.

---

## 6. Confirmation

- **No production or staging data was deleted or modified.**
- **No backup, restore, deployment, git push, or load test was executed.**

Stopping after Phase 8.2 Batch A. Awaiting your review and approval before proceeding.

