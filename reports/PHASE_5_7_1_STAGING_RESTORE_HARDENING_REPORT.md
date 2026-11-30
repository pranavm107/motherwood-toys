# Phase 5.7.1: Staging Restore Hardening Report

**Project:** MotherWood Toys
**Repository:** `/Users/pranavagneesh/motherwood-toys`
**Branch:** `main` (`HEAD` `947953d`)
**Target Script:** `scripts/restore-appwrite.mjs`
**Test Suite:** `tests/phase5-7-1-staging-restore.test.mjs`
**Final Verdict:** **PASS**

## 1. Hardening Changes Implemented

Updated `scripts/restore-appwrite.mjs` to strictly enforce staging-only restoration safeguards without modifying production data, `.env.local`, or Google Drive backups:

1. **Explicit Staging Environment Variables (Zero Production Fallbacks):**
   - Explicitly requires all five non-empty environment variables:
     - `RESTORE_APPWRITE_ENDPOINT`
     - `RESTORE_APPWRITE_PROJECT_ID`
     - `RESTORE_APPWRITE_API_KEY`
     - `RESTORE_APPWRITE_DATABASE_ID`
     - `RESTORE_APPWRITE_BUCKET_ID`
   - Removed all fallbacks to `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `APPWRITE_DATABASE_ID`, `APPWRITE_IMAGES_BUCKET_ID`, and `"motherwood_media"`.
2. **Unconditional Production Project Rejection:**
   - Refuses restoration whenever `RESTORE_APPWRITE_PROJECT_ID` matches `NEXT_PUBLIC_APPWRITE_PROJECT_ID`.
   - Removed `--allow-production` / `--confirm-project-id` override support; `parseArgs()` now rejects those flags explicitly.
3. **Pre-Write Staging Target Verification:**
   - Verifies the staging database (`tablesDB.get({ databaseId: targetDatabaseId })`) and staging storage bucket (`storage.getBucket({ bucketId: targetBucketId })`) exist and are accessible before writing any files or rows.
4. **Strict `storage.getFile` Error Classification (`isAppwriteNotFoundError()`):**
   - Treats only genuine `404` / not-found errors (`code === 404` or `storage_file_not_found` / `document_not_found` / `row_not_found`) as a missing file.
   - Propagates permission (`401`/`403`), authentication, network (`ECONNRESET`/`ETIMEDOUT`), and server (`5xx`) errors rather than masking them as missing files.
5. **Preserved Cryptographic & Privacy Protections:**
   - Preserves AES-256-GCM decryption (`decryptBackupBundle`), manifest/SHA-256 verification (`verifyBundleIntegrity`), dry-run zero-mutation mode (`--dry-run`), system-field stripping on `tablesDB.upsertRow`, and empty `permissions: []` for private `ref-*` customer reference attachments.

## 2. Files Modified / Created

- **Modified:** `scripts/restore-appwrite.mjs`
- **Created:** `tests/phase5-7-1-staging-restore.test.mjs` (`5` tests)
- **Created:** `reports/PHASE_5_7_1_STAGING_RESTORE_HARDENING_REPORT.md` (this report)

## 3. Validation Results

- **New staging restore test suite (`node --test tests/phase5-7-1-staging-restore.test.mjs`):** **5 passed, 0 failed, 0 skipped** (`duration_ms 939.939875ms`), covering:
  - Missing `RESTORE_APPWRITE_*` variables (with production env vars populated to confirm no fallback).
  - Unconditional refusal of production project ID and override flags.
  - Missing staging database / bucket preflight rejection before any writes.
  - Permission (`403`) and network (`ECONNRESET`) error propagation from `storage.getFile`.
  - `--dry-run` zero-mutation verification, existing file preservation, system-field stripping on `upsertRow`, and `ref-*` private permissions (`[]`).
- **Complete test suite (`node --env-file=.env.local --test` across all 14 suites):** **90 passed, 0 failed, 0 skipped** (`duration_ms 2985.609959ms`).
- **`npm run lint` (`eslint`):** **PASSED** (exit code `0`).
- **`npm run build` (`Next.js 16.4.6 (Turbopack)`):** **PASSED** (compiled in `1486ms`, `38/38` static/partial-prerendered pages generated).
- **`git diff --check`:** **PASSED** (exit code `0`).

## 4. Remaining Risks & Operational Notes

- **Live Staging Restore Not Executed:** All restore checks used mocked Appwrite clients and synthetic encrypted archives; an actual end-to-end staging restore against a dedicated Appwrite staging project remains an owner-controlled operational step.
- **Pre-Existing Observation (Unrelated to Restore):** During one earlier test run, a randomly generated 12-hex-char `requestId` containing 10 consecutive digits (`7f4825069431`) matched `SENSITIVE_PATTERN` (`/\+?\d[\d\s-]{8,}\d/`) in `src/lib/logger.js` and was redacted to `"[REDACTED]"`.
- **Git & Release State:** No real restore was executed, `.env.local` and production data were untouched, and no changes were committed or pushed.

