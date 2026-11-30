# Phase 8.2: Batch D1 — Backup Reliability Hardening Results

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Date:** 2026-11-30  
**Scope:** `R-05A`, `R-05B`, `R-06`, `R-10` follow-up hardening.

---

## 1. Executive Summary

Batch D1 hardened process lock ownership, durable Google Drive cleanup reconciliation, bounded-memory streaming archive hashing, and restore idempotency under lost-response network failures, while preserving `MWBK` v1 compatibility, AES-256-GCM encryption, SHA-256 integrity checks, and staging-only restore safeguards.

---

## 2. Lock Ownership & Race-Prevention Design (`R-05A`)

- **File:** [scripts/backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs) (`acquireProcessLock`)
- **Design:**
  - Every lock stores `{ pid, token, startedAt }` (`token = crypto.randomBytes(16).toString("hex")`) created atomically with `fs.openSync(lockPath, "wx")`.
  - On `EEXIST`, if the existing lock is stale (dead PID via `process.kill(pid, 0)` -> `ESRCH`, or corrupt past `corruptGraceMs = 60_000`), the process acquires an exclusive recovery mutex (`${lockPath}.recover` via `"wx"`), re-reads `lockPath` inside the mutex, verifies the `token`/`pid` has not changed to a newly acquired lock, removes the stale lock, and creates the new `lockPath` before releasing `${lockPath}.recover`.
  - Release verifies `current.pid === process.pid && current.token === token` before removing `lockPath`.
- **Limitation:** Designed for single-runner local hosts (such as GitHub Actions VMs); not a distributed cross-host lock.

---

## 3. Google Drive Reconciliation Persistence Design (`R-05B`)

- **Created:** [src/lib/backup/reconciliation.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/reconciliation.mjs) (`recordIncompleteDriveUpload`, `getPendingReconciliations`, `reconcilePendingDriveCleanups`)
- **Design:**
  - When `.manifest.json` upload fails and immediate `deleteDriveFile` also fails, `uploadArchiveWithManifestRecovery` persists a sanitized ledger entry (`{ incompleteEncFileId, folderId, encFileName, manifestFileName, errorCategory, httpStatus, status: "pending_cleanup", recordedAt, updatedAt }`) atomically via temp-file + `fs.renameSync` to `backups/drive-reconciliation.json` (gitignored under `/backups`).
  - Contains **no** secrets, OAuth tokens, encryption keys, or customer PII.
  - `reconcilePendingDriveCleanups()` idempotently deletes pending incomplete `.enc` archives (treating `404` as resolved) without touching valid previous backups.
- **Limitation:** Because the ledger is stored locally (`backups/drive-reconciliation.json`), ephemeral CI runners (GitHub Actions) would lose the local file after job exit unless persisted as a workflow artifact or remote metadata.

---

## 4. Streaming Hash Implementation (`R-06`)

- **Files:** [src/lib/backup/crypto.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/crypto.mjs) (`computeFileHashesStreaming`) and [src/lib/backup/googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs) (`uploadEncryptedArchive`)
- Replaced `fs.readFileSync(filePath)` in `uploadEncryptedArchive` with `computeFileHashesStreaming(filePath)`, which reads `64 KB` chunks via `fs.createReadStream` to compute `{ size, md5, sha256 }` in a single pass and destroys the stream on error.

---

## 5. Memory Test Fixture & Measured Results

- **Fixture:** Synthetic **32 MB** (`33,554,432` bytes) file written in `1 MB` chunks (`tests/phase8-2-batch-d1-backup-hardening.test.mjs`).
- **Measured Result:** `computeFileHashesStreaming()` computed exact MD5 and SHA-256 hashes matching the reference incremental hashes with `heapUsed` delta **< 16 MB** (verified in `335.5ms`) and zero `fs.readFileSync` calls in `googleDrive.mjs`.

---

## 6. Restore Ambiguous-Response Idempotency Verification (`R-10`)

- Verified in `tests/phase8-2-batch-d1-backup-hardening.test.mjs` using a stateful mock `tablesDB` where:
  - A **new-row** `upsertRow` commits to `dbStore`, then throws `ECONNRESET` (simulating lost response), and succeeds on retry.
  - An **existing-row** `upsertRow` updates `dbStore`, then throws `ETIMEDOUT`, and succeeds on retry.
  - **Outcome:** `dbStore.size === 2` (zero duplicates), `restoredRows.products === 2`, `retriedRows.products === 2`, `failedRows.length === 0`, `partialFailure === false`.

---

## 7. `MWBK` v1 Compatibility Confirmation

- `encryptBackupJsonFileToEnvelope()` and `decryptBackupBundle()` remain 100% `MWBK` v1 compatible (`[MWBK (4B)][version=1 (1B)][IV (12B)][authTag (16B)][gzip(JSON)]`), with AES-256-GCM and SHA-256 verification intact.

---

## 8. Files Modified & Created

### Modified
- [scripts/backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs)
- [src/lib/backup/crypto.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/crypto.mjs)
- [src/lib/backup/googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs)

### Created
- [src/lib/backup/reconciliation.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/reconciliation.mjs)
- [tests/phase8-2-batch-d1-backup-hardening.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase8-2-batch-d1-backup-hardening.test.mjs)
- [reports/PHASE_8/PHASE_8_2_BATCH_D1_RESULTS.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_8/PHASE_8_2_BATCH_D1_RESULTS.md)

---

## 9. Exact Test Counts & Outcomes

Command:
```bash
node --env-file=.env.local --test \
  tests/phase8-2-batch-d1-backup-hardening.test.mjs \
  tests/phase8-2-batch-d-backup-reliability.test.mjs \
  tests/phase5-7-1-backup-recovery.test.mjs \
  tests/phase5-7-1-drive-backup-verify.test.mjs \
  tests/phase5-7-1-staging-restore.test.mjs \
  tests/phase5-5-google-drive-resilience.test.mjs \
  tests/phase8-2-batch-a-reliability.test.mjs \
  tests/phase8-2-batch-b-reliability.test.mjs \
  tests/phase8-2-batch-c-reliability.test.mjs \
  tests/phase8-2-batch-c1-ui-reliability.test.mjs \
  tests/phase8-1-batch-a-security.test.mjs \
  tests/phase8-1-batch-b-security.test.mjs
```

- **Result:** **76 / 76 passed**, **0 failed**, **0 skipped**, **0 cancelled**.

---

## 10. ESLint & Production Build Results

- **`npm run lint` (`eslint`):** Passed with **0 errors** (9 pre-existing warnings in `load-tests/*.js`).
- **`npm run build` (`next build`):** Passed (`✓ Compiled successfully`, 38/38 static/PPR pages generated).

---

## 11. Git Diff Summary

- `scripts/backup-appwrite.mjs`: +708 lines changed vs HEAD (cumulative with Batch D).
- `src/lib/backup/crypto.mjs`: +145 lines changed vs HEAD (cumulative with Batch D).
- `src/lib/backup/googleDrive.mjs`: +36 / -5 lines vs HEAD (cumulative with Batch D).

---

## 12. Remaining Limitations & Confirmation

- **Limitations:** Local reconciliation ledger (`backups/drive-reconciliation.json`) is runner-local; lockfile recovery is single-host scoped.
- **Confirmation:** All previous Phase 8.1 and Phase 8.2 work and pre-existing uncommitted changes were preserved. No actual backup, restore, Google Drive modification, production/staging data change, deployment, Git push, or load test was performed.

Stopping after Phase 8.2 Batch D1. Awaiting your review and approval.

