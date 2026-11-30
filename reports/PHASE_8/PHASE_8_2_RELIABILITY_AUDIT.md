# Phase 8.2: Backend Reliability and Recovery Audit

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Stack:** Next.js 16.4.6, React 19.3.0, Appwrite Cloud (`node-appwrite@32.3.0`), Upstash Redis, Vercel  
**Audit Date:** 2026-11-30  
**Audit Mode:** Read-Only Reliability, Consistency, and Recovery Audit (No code, schema, dependency, or infrastructure changes made)

---

## 1. Executive Summary

A comprehensive, read-only reliability and recovery audit of the MotherWood Toys backend, database operations, storage lifecycle, admin session handling, backup/restore pipelines, test coverage, and cloud architecture was completed.

Overall, the platform has **mature baseline resilience controls** from Phases 5.5–5.7:
- **Zero Critical** reliability defects were identified.
- Server-side Appwrite clients are safely cached (`getAppwriteServer()`), read timeouts are bounded via `withReadTimeout()`, and non-idempotent writes are never wrapped in blind automatic retries.
- Rate limiting (`src/lib/rateLimit.js`) fails closed in production on Upstash Redis unavailability.
- Backup archives are AES-256-GCM encrypted with per-table and per-file SHA-256 integrity verification, and `restore-appwrite.mjs` unconditionally refuses production project IDs and performs idempotent staging restores.

The audit identified **2 High**, **6 Medium**, **5 Low**, and **3 Informational** findings—centered on:
1. Unhandled promise rejections and uncancellable background sockets in `withReadTimeout()`.
2. Partial failure / orphaned storage & child records in multi-step delete/update flows (`deleteAdminWorkshop`, `deleteAdminProduct`, `Query.limit` caps).
3. Fallback workshop registration capacity race condition when `seatsBooked` is unavailable.
4. Memory scaling, stale lockfile, and partial-upload risks in `scripts/backup-appwrite.mjs`.
5. Missing `try/finally` and timeout handling in `AdminShell` sign-out and `/api/admin/auth/logout`.

---

## 2. Existing Architecture & Reliability Mechanisms

- **Appwrite SDK Reuse (`src/lib/appwrite/server.js`):** `getAppwriteServer()` caches a singleton `{ client, tablesDB, storage, users }` bundle keyed by `${endpoint}|${projectId}|${apiKey}`.
- **Timeout Guard (`src/lib/appwrite/readTimeout.js`):** `withReadTimeout()` bounds caller wait times (`sessionVerify: 5000ms`, `healthCheck: 5000ms`, `cachedPublicRead: 8000ms`, `adminRead: 8000ms`) and emits `AppwriteReadTimeoutError`.
- **Rate Limiting & Deduplication (`src/lib/rateLimit.js`):** Uses `@upstash/ratelimit` sliding windows and `SET NX EX` duplicate submission guards; fails closed (`503`) in production when Redis is unconfigured or unreachable.
- **Public Caching (`src/lib/appwrite/cachedPublic.js`, `cachedSettings.js`):** Uses Next.js `use cache` with fallback/degraded logging (`logAppwriteReadEvent`).
- **Encrypted Backup & Staging Restore (`scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `src/lib/backup/`):** Cursor-paginated export of 8 tables + `motherwood_media`, AES-256-GCM encryption (`crypto.mjs`), Google Drive upload with retry/backoff (`googleDrive.mjs`), and staging-only idempotent restore (`upsertRow` + `getFile`).

---

## 3. Audit Findings

| ID | Severity | Area | Affected File & Function | Classification |
| --- | --- | --- | --- | --- |
| **R-01** | **High** | Appwrite Timeouts | `src/lib/appwrite/readTimeout.js` (`withReadTimeout`) | Verified Defect |
| **R-02** | **High** | DB/Storage Consistency | `src/lib/appwrite/workshops.js` (`deleteAdminWorkshop`) | Verified Defect |
| **R-03** | **Medium** | DB/Storage Consistency | `src/lib/appwrite/products.js` (`deleteAdminProduct`) | Verified Defect |
| **R-04** | **Medium** | Concurrency & Limits | `src/lib/appwrite/workshops.js` (`createPublicWorkshopRegistration`, `listAdminWorkshops`, `listAdminWorkshopRegistrations`) | Potential Risk / Verified Limit |
| **R-05** | **Medium** | Backup & Recovery | `scripts/backup-appwrite.mjs` (`exportBucketPaginated`, `uploadBackupToGoogleDrive`, `acquireProcessLock`) | Potential Risk |
| **R-06** | **Medium** | Backup & Recovery | `scripts/backup-appwrite.mjs` (`exportBucketPaginated`) | Potential Risk (Memory Scaling) |
| **R-07** | **Medium** | Admin Session Reliability | `src/components/AdminShell.js` (`handleSignOut`), `src/app/api/admin/auth/logout/route.js` (`POST`) | Verified Defect |
| **R-08** | **Medium** | Pagination Caps | `src/lib/appwrite/instagram.js` (`listAdminInstagramPosts`), `src/lib/appwrite/storage.js` (`listMediaFiles`) | Verified Limit |
| **R-09** | **Low** | Backup Schema Drift | `scripts/backup-appwrite.mjs` (`TABLES`) | Potential Risk |
| **R-10** | **Low** | Restore Resilience | `scripts/restore-appwrite.mjs` (`runRestore`) | Potential Risk |
| **R-11** | **Low** | Auth Timeout UX | `src/app/admin/layout.js` (`AdminAuthGate`) | Potential Risk |
| **R-12** | **Low** | Client Fetch Reliability | `src/lib/enquiryFetchController.js` / admin pages | Potential Risk |
| **R-13** | **Low** | Consistency Tooling | Codebase-wide | Missing Operational Tool |
| **R-14** | **Informational** | Provider Limits | Vercel + Appwrite Cloud + Upstash Free/Pro tiers | Unverified Assumption |
| **R-15** | **Informational** | Test Coverage | `tests/` | Gap Analysis |
| **R-16** | **Informational** | Infrastructure SPOF | Appwrite Cloud (`sgp.cloud.appwrite.io`) & Google Drive OAuth | Architectural Note |

---

## 4. Detailed Findings, Evidence, and Remediation

### High Severity

#### R-01: `withReadTimeout()` Can Leak Unhandled Rejections and Cannot Cancel In-Flight `node-appwrite` Sockets
- **Affected:** `src/lib/appwrite/readTimeout.js` (`withReadTimeout`)
- **Evidence:** `withReadTimeout()` uses `Promise.race([promise, timeoutPromise])`. When `timeoutPromise` rejects first, `promise` remains unawaited without a `.catch(() => {})` handler. If the underlying `node-appwrite@32.3.0` `undici.fetch()` rejects *after* `timeoutMs`, Node.js emits an unhandled promise rejection. Additionally, because `node-appwrite` does not accept an `AbortSignal`, timed-out reads continue running in the background until OS/undici socket timeout.
- **Recommended Remediation:** Attach `Promise.resolve(promise).catch(() => {})` inside `withReadTimeout` whenever `timerId` fires (or unconditionally attach a no-op `.catch(() => {})` on the raced promise branch) so late rejections never crash or pollute Node.js stderr. Document the `undici` socket limitation as a known SDK constraint unless/until `node-appwrite` supports `AbortSignal`.

#### R-02: `deleteAdminWorkshop` Deletes Storage File Before DB Row and Caps Registration Cleanup at 200
- **Affected:** `src/lib/appwrite/workshops.js` (`deleteAdminWorkshop`, lines 404–444)
- **Evidence:**
  1. `deleteAdminWorkshop` lists registrations with `Query.limit(200)` (no cursor pagination). Any workshop with >200 registrations leaves orphaned rows in `workshop_registrations`.
  2. `deleteMediaFile(existing.imageFileId)` is called at line 434 *before* `tablesDB.deleteRow(workshopsTableId)` at line 437. If `deleteRow` fails, the workshop row remains in the database pointing to a **deleted/missing** `imageFileId`.
- **Recommended Remediation:** Delete the workshop row (and cursor-paginated registrations) *first*, then delete `existing.imageFileId` last (matching the safer order used in `deleteAdminInstagramPost` and `removeAdminProductImage`).

---

### Medium Severity

#### R-03: `deleteAdminProduct` Can Leave Orphaned Storage Files or Partial Deletions
- **Affected:** `src/lib/appwrite/products.js` (`deleteAdminProduct`, lines 515–547)
- **Evidence:** Loops over `linkedImages`, deletes each `product_images` row, and then calls `deleteMediaFile(img.fileId)` inside swallowed `try/catch` blocks. If `deleteMediaFile` fails transiently, the DB row is already gone, leaving an orphaned file in `motherwood_media` with no DB reference. If `tablesDB.deleteRow(productsTableId)` fails afterward, the product remains with zero images.
- **Recommended Remediation:** Log failed storage/row cleanups via `logger.warn` (sanitized) for reconciliation, and delete the parent `products` row or mark it unpublished before/atomically with child cleanup where feasible.

#### R-04: Fallback Workshop Registration Concurrency & Unpaginated `Query.limit` Caps
- **Affected:** `src/lib/appwrite/workshops.js` (`createPublicWorkshopRegistration` lines 645–718; `listAdminWorkshops` line 240; `listAdminWorkshopRegistrations` line 730)
- **Evidence:**
  1. In fallback Path 2B (when `seatsBooked` column is absent), two concurrent last-seat requests can both insert rows, both observe `postBooked > capacity` in `verifyRegs`, and **both delete their own row**, falsely rejecting a valid registration.
  2. `listAdminWorkshops` is capped at `Query.limit(100)` and `listAdminWorkshopRegistrations` / Path 2B are capped at `Query.limit(500)` without cursor pagination.
- **Recommended Remediation:** Ensure `seatsBooked` column is provisioned in Appwrite (so Path 2A atomic `incrementRowColumn` is always used), and add cursor pagination to `listAdminWorkshops` and `listAdminWorkshopRegistrations` (or explicit pagination controls).

#### R-05: Backup Script Lockfile & Partial Google Drive Upload Risks
- **Affected:** `scripts/backup-appwrite.mjs` (`acquireProcessLock` lines 57–72, `uploadBackupToGoogleDrive` lines 156–217)
- **Evidence:**
  1. If `backup-appwrite.mjs` terminates via `SIGKILL`/OOM, `/tmp/motherwood-appwrite-backup.lock` is not removed, blocking future runs on persistent hosts.
  2. In `uploadBackupToGoogleDrive`, `.enc` is uploaded first and `.manifest.json` second. If `.manifest.json` fails, `.enc` remains on Drive without a companion manifest.
- **Recommended Remediation:** Check PID liveness (or lock age) in `acquireProcessLock` before failing on `EEXIST`, and add per-file retry/error handling in `exportBucketPaginated`.

#### R-06: In-Memory Buffering of Entire Storage Bucket During Backup
- **Affected:** `scripts/backup-appwrite.mjs` (`exportBucketPaginated`, `runBackup` lines 98–140, 266–292)
- **Evidence:** All files in `motherwood_media` are downloaded and base64-encoded into `files[]` in memory simultaneously, then serialized with `JSON.stringify(bundle)` and encrypted in memory. Peak RAM is ~3–4x raw bucket size.
- **Recommended Remediation:** Acceptable for small catalogs (<100 MB), but monitor `envelopeBytes` and plan a streaming archive format (e.g., tar + AES-256-GCM stream) if media storage grows beyond ~250 MB.

#### R-07: `AdminShell` Sign-Out Lacks `try/finally` and `/api/admin/auth/logout` Lacks Timeout Guard
- **Affected:** `src/components/AdminShell.js` (`handleSignOut` lines 71–77), `src/app/api/admin/auth/logout/route.js` (line 31)
- **Evidence:**
  1. If `fetch("/api/admin/auth/logout")` fails with a network error, `router.replace("/admin/login")` is skipped.
  2. `new Account(userClient).deleteSession({ sessionId: "current" })` in `logout/route.js` is not wrapped in `withReadTimeout()`, so an Appwrite hang delays cookie clearing.
- **Recommended Remediation:** Wrap `handleSignOut` in `try { await fetch(...); } finally { router.replace("/admin/login"); }` and wrap `deleteSession` in `withReadTimeout(..., { timeoutMs: 3000 })` (clearing cookies regardless of upstream failure).

#### R-08: Unpaginated `Query.limit(100)` in Admin Instagram & Media Lists
- **Affected:** `src/lib/appwrite/instagram.js` (`listAdminInstagramPosts` line 155), `src/lib/appwrite/storage.js` (`listMediaFiles` line 258)
- **Evidence:** Both functions cap results at `100` items without cursor pagination, silently truncating older records once count > 100.
- **Recommended Remediation:** Support optional `cursor` / `offset` pagination or cursor-based iteration.

---

### Low & Informational Findings

- **R-09 (`scripts/backup-appwrite.mjs`):** `TABLES` array is hardcoded instead of reading `appwriteConfig` table IDs from env.
- **R-10 (`scripts/restore-appwrite.mjs`):** `upsertRow` loop has no per-row transient retry/backoff for Appwrite `429`/`503` (though re-running the script is safe due to idempotency).
- **R-11 (`src/app/admin/layout.js`):** When Appwrite returns `503` (timeout) during `requireAdminSessionFromCookies`, `AdminAuthGate` redirects to `/admin/login` without a query indicator (e.g., `?reason=unavailable`), which is safe (fail-closed) but could confuse an admin during an outage.
- **R-12 (`src/lib/appwrite/`):** Enquiry deletion / note orphan cleanup should be verified if admin enquiry deletion is added in the future (currently enquiries are status-updated, not deleted).
- **R-13 (Consistency Reconciliation):** No read-only/dry-run script currently cross-checks `product_images.fileId`, `workshops.imageFileId`, `instagram_posts.imageFileId`, and `enquiries.referenceFileId` against `motherwood_media` files to detect orphaned files or broken references.

---

## 5. Backup & Recovery Assessment

- **Completeness:** `backup-appwrite.mjs` exports all 8 tables using cursor pagination (`Query.limit(100)` + `Query.cursorAfter`) and all files in `motherwood_media` using cursor pagination.
- **Integrity & Encryption:** Computes per-table SHA-256, per-file SHA-256, plaintext SHA-256, and envelope SHA-256; encrypts with AES-256-GCM (`src/lib/backup/crypto.mjs`). Enforces empty permissions (`[]`) on `ref-*` private files.
- **Restore Safety:** `restore-appwrite.mjs` refuses production `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, prohibits override flags, verifies staging DB/bucket existence before writes, restores storage files before DB rows, strips `$*` system fields, and uses `upsertRow` for idempotent re-runs.
- **Google Drive Resilience:** `src/lib/backup/googleDrive.mjs` implements retry with exponential backoff + jitter for `429`/`5xx`/timeouts, verifies `md5Checksum`/size, and enforces retention (30 daily, 12 monthly) only after upload succeeds.

---

## 6. Reliability & Recovery Test Coverage Gaps

Existing tests (`tests/phase5-5-*.test.mjs`, `tests/phase5-7-1-*.test.mjs`, `tests/phase8-1-*.test.mjs`) thoroughly cover login timeouts, Drive retries, backup encryption/decryption, staging restore dry-run/idempotency, and auth/CSRF. **Missing test scenarios:**
1. `withReadTimeout()` late-rejection handling (ensuring no `UnhandledPromiseRejection` when the underlying promise rejects *after* timeout).
2. `deleteAdminWorkshop` failure mid-way (ensuring storage file is not deleted before DB row).
3. `AdminShell` `handleSignOut` network failure and `/api/admin/auth/logout` Appwrite timeout (ensuring cookies are still cleared and user is redirected).
4. `backup-appwrite.mjs` interrupted bucket download / partial Drive upload recovery.
5. Read-only DB-to-Storage consistency verification test.

---

## 7. Infrastructure & Cost Risks (Unverified Cloud Assumptions)

- **Appwrite Cloud (`sgp.cloud.appwrite.io`):** Single-region external dependency for both public reads (mitigated by Next.js `use cache` + static/PPR) and all admin/write/auth operations. Free/Pro tier connection, bandwidth, and storage quotas are unverified from local repo.
- **Upstash Redis:** Required in production for rate limiting and duplicate-submission protection; fails closed (`503`) on enquiries, workshop registrations, and admin login if unavailable or quota-exhausted.
- **Vercel Serverless:** Function execution duration and memory limits bound `backup-appwrite.mjs` (runs in GitHub Actions, not Vercel) and `withReadTimeout` background sockets.
- **Google Drive OAuth:** Single OAuth refresh token in GitHub Secrets; token revocation or Testing-mode 7-day expiry (if OAuth consent screen is not in Production mode) would silently break scheduled backups until noticed in workflow failure summaries.

---

## 8. Prioritized Phase 8.2 Implementation Plan

| Priority | Target | Change |
| --- | --- | --- |
| **P1 (High)** | `src/lib/appwrite/readTimeout.js` | Attach `.catch(() => {})` to raced promise on timeout to prevent unhandled rejections; add unit test for late rejection. |
| **P1 (High)** | `src/lib/appwrite/workshops.js` | Fix `deleteAdminWorkshop` ordering (delete DB row before `imageFileId`) and cursor-paginate registration deletion. |
| **P2 (Medium)** | `src/components/AdminShell.js` & `src/app/api/admin/auth/logout/route.js` | Add `try/finally` in `handleSignOut` and `withReadTimeout` around `deleteSession` in logout route. |
| **P2 (Medium)** | `src/lib/appwrite/products.js` | Log sanitized warnings on `deleteAdminProduct` cleanup failures and delete parent row safely. |
| **P2 (Medium)** | `scripts/backup-appwrite.mjs` | Add stale-lock PID/age check in `acquireProcessLock` and per-file retry/timeout in `exportBucketPaginated`. |
| **P3 (Low)** | `scripts/verify-consistency.mjs` (new read-only script) | Optional read-only DB-to-Storage orphan/broken-reference diagnostic script + unit tests for new reliability fixes. |

---

## Confirmation

- **Read-only audit only:** No application source code, dependencies, lockfiles, database schemas, or cloud infrastructure were modified.
- **No production backups, restores, deployments, or load tests were executed.**
- **All Phase 8.1 Batch A & Batch B security improvements and existing uncommitted changes remain intact.**

Stopping after the audit. Awaiting your review and approval before implementing Phase 8.2 fixes.

