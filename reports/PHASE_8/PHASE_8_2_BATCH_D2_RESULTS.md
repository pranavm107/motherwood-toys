# Phase 8.2: Batch D2 — Final Backup Reliability Verification Results

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Date:** 2026-11-30  
**Scope:** `R-05A` finalization, `R-05B` durability assessment, `R-06` RSS memory verification, `R-10` preservation check.

---

## 1. Executive Summary

Batch D2 finalized crash-safe recovery-mutex claiming (`R-05A`), verified reconciliation ledger correctness while documenting ephemeral CI runner limitations (`R-05B`), and measured isolated child-process `rss`, `heapUsed`, `external`, and `arrayBuffers` across **32 MB** and **128 MB** synthetic fixtures (`R-06`), while confirming all `R-10` restore idempotency and staging-only protections remain intact.

---

## 2. Initial Git Status & Preservation Confirmation

- `git status --short` was inspected prior to Batch D2 edits. All pre-existing uncommitted work, Phase 8.1 security controls, and Phase 8.2 Batch A/B/C/C1/D/D1 changes were preserved without modification.

---

## 3. Recovery-Mutex Crash-Safety Design & Test Results (`R-05A`)

- **File Modified:** [scripts/backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs) (`acquireProcessLock`)
- **Design:**
  - When `backup.lock` is stale and `${lockPath}.recover` already exists (e.g., a prior process crashed mid-recovery):
    - Checks `{ pid, token, startedAt }` on `${lockPath}.recover` with `isPidAlive` and `corruptGraceMs` (60s).
    - If active (`isPidAlive` true) -> fails cleanly without touching `backup.lock` or `.recover`.
    - If stale -> atomically claims `${lockPath}.recover` via `fs.renameSync(recoverPath, `${recoverPath}.${token}.claimed`)`, verifies `token` matches the inspected stale record, removes the claimed file, logs `backup.lock.recovery_mutex_recovered`, and creates a fresh `.recover` mutex (`"wx"`) before recovering `backup.lock`.
    - Release of both `backup.lock` and `.recover` is owner-specific (`pid === process.pid && token === token`).
- **Tests (`tests/phase8-2-batch-d2-final-backup-reliability.test.mjs`):**
  - Verified active `.recover` protection, corrupt `.recover` grace period, stale `.recover` crash recovery, and concurrent contender rejection without deleting the winner's new lock.

---

## 4. Reconciliation Persistence Architecture & Runner Lifecycle Assessment (`R-05B`)

- **Workflow Inspected:** [.github/workflows/backup-appwrite.yml](file:///Users/pranavagneesh/motherwood-toys/.github/workflows/backup-appwrite.yml)
  - Runs on `ubuntu-latest` (**ephemeral GitHub-hosted runner**), with `permissions: contents: read` and **no** `actions/upload-artifact` persistence.
- **Durability Matrix (`backups/drive-reconciliation.json`):**
  - **Successful / Failed job on persistent host:** Survives on local disk.
  - **Process crash (`SIGKILL`) during ledger update:** Survives via atomic `.tmp` + `fs.renameSync` write.
  - **Ephemeral CI runner termination (`ubuntu-latest`):** **Does NOT survive** once the GitHub Actions job exits and the VM is destroyed.
- **Final Classification:** **`R-05B` — PARTIALLY RESOLVED** (atomic local ledger + idempotent `reconcilePendingDriveCleanups()` verified; durable cross-runner persistence requires external/remote storage or an explicitly access-controlled CI artifact/Drive metadata mechanism, deferred per Batch D2 boundary).
- **Recommended Future Solution (Not Implemented):** Store pending reconciliation markers in an existing restricted Google Drive subfolder/appProperties query or an access-controlled artifact/DB record in a future approved phase.
- **Correctness Tests:** Verified multiple pending entries, partial reconciliation failure retaining pending state, idempotent re-runs, resolved entries not reprocessed, valid previous backups untouched, corrupt ledger recovery, and atomic `.tmp` cleanup.

---

## 5. `R-06` Streaming Memory Measurements (Isolated Child Process)

Measured via `spawnSync` child processes running `computeFileHashesStreaming()` on synthetic fixtures (reference hashes computed incrementally during chunked write, zero `fs.readFileSync`):

| Fixture Size | Phase | `rss` (MB) | `heapUsed` (MB) | `external` (MB) | `arrayBuffers` (MB) |
| --- | --- | --- | --- | --- | --- |
| **32 MB** (`33,554,432` B) | Before | 38.36 | 4.14 | 1.71 | 0.02 |
| **32 MB** | Peak / After | 61.00 | 4.25 | 19.39 | 17.70 |
| **128 MB** (`134,217,728` B) | Before | 38.52 | 4.14 | 1.71 | 0.02 |
| **128 MB** | Peak / After | 80.38 | 4.08 | 19.14 | 17.45 |

- **Observations:** Quadrupling the fixture from **32 MB -> 128 MB** kept `heapUsed` (~4.1–4.25 MB), `external` (~19.1–19.4 MB), and `arrayBuffers` (~17.45–17.70 MB) flat, demonstrating non-linear, bounded-buffer streaming.
- **Hash Parity:** Both fixtures matched incremental reference MD5 and SHA-256 digests (`32MB` MD5 `10f7191b248e259fa5c5c1c8592551fe`, `128MB` MD5 `78ec59285cb15340a8bb95b01008b6ac`). Stream interruption on missing files rejected cleanly.

---

## 6. Restore Regression Verification (`R-10`)

- `scripts/restore-appwrite.mjs` was not modified. All `R-10` tests in Batch D and Batch D1 passed (`runRestore` ambiguous lost-response create/update idempotency, retry counters, permanent `4xx` non-retry, and staging-only `projectId` enforcement).

---

## 7. Exact Test, ESLint, and Build Results

- **Full Regression Command:**
  ```bash
  node --env-file=.env.local --test \
    tests/phase8-2-batch-d2-final-backup-reliability.test.mjs \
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
  - **Result:** **80 / 80 passed**, **0 failed**, **0 skipped**, **0 cancelled**.
- **`npm run lint` (`eslint`):** **0 errors** (9 pre-existing anonymous-default-export warnings in `load-tests/*.js`).
- **`npm run build` (`next build`):** **Passed** (`✓ Compiled successfully`, 38/38 static/PPR pages generated).

---

## 8. Files Modified & Created & Git Diff Summary

- **Modified:** [scripts/backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs) (`+740 / -188` vs HEAD, cumulative with Batch D & D1).
- **Created:**
  - [tests/phase8-2-batch-d2-final-backup-reliability.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase8-2-batch-d2-final-backup-reliability.test.mjs)
  - [reports/PHASE_8/PHASE_8_2_BATCH_D2_RESULTS.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_8/PHASE_8_2_BATCH_D2_RESULTS.md)

---

## 9. Confirmations

- `MWBK` v1 format and AES-256-GCM encryption remain unchanged.
- No actual backup, restore, Google Drive modification, production/staging data change, deployment, Git push, or load test was performed.

Stopping after Batch D2. Awaiting your review.

