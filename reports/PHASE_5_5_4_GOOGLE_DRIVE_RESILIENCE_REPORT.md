# MotherWood Toys — Phase 5 Stage 5.5.4 Google Drive Resilience Report

**Project:** MotherWood Toys  
**Stage:** 5.5.4 – Google Drive Backup Reliability and Retry Hardening  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**Baseline Commit:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b`  
**Status:** Local implementation & verification complete (Stages 5.5.2, 5.5.3, and 5.5.4; not committed, pushed, or deployed)

---

## 1. Initial Implementation Audit & Files Modified

- **Audited:** `src/lib/backup/googleDrive.mjs`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `scripts/google-drive-auth.mjs`, `.github/workflows/backup-appwrite.yml`, `package.json` (`googleapis@178.0.0`, `gaxios@7.3.1`).
- **Modified:**
  - [src/lib/backup/googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs) — Centralized `RETRY_POLICY`, `DRIVE_TIMEOUTS`, `computeRetryDelayMs()`, `parseRetryAfterMs()`, `isRetryableError()`, `sanitizeDriveError()`, `withRetry()`, Drive `timeout` options, and ambiguous upload reconciliation.
  - [scripts/backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs) — Uses `sanitizeDriveError(err)` on backup failure logging.
  - [scripts/restore-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/restore-appwrite.mjs) — Uses `sanitizeDriveError(err)` on restore failure logging; restore mutations remain non-retried.
- **Created:**
  - [tests/phase5-5-google-drive-resilience.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase5-5-google-drive-resilience.test.mjs) — 8 deterministic mocked tests covering all 20 required scenarios.

---

## 2. Retry Policy & Error Classification

- **Policy (`RETRY_POLICY`):** `maxAttempts = 3` (including initial attempt), `initialDelayMs = 1000`, `backoffMultiplier = 2`, `maxDelayMs = 8000`.
- **Bounded Jitter (`computeRetryDelayMs`):** `Math.min(maxDelayMs, Math.round(capped * (0.5 + 0.5 * randomFn())))`, respecting `Retry-After` headers without exceeding `maxDelayMs`. Never sleeps after the final failed attempt.
- **Transient Network & HTTP Classification (`isRetryableError`):**
  - Network/Undici codes: `UND_ERR_CONNECT_TIMEOUT`, `UND_ERR_HEADERS_TIMEOUT`, `UND_ERR_BODY_TIMEOUT`, `ETIMEDOUT`, `ECONNREFUSED`, `ECONNRESET`, `ECONNABORTED`, `EAI_AGAIN`, `EPIPE`, plus `TimeoutError` / `AbortError`.
  - HTTP statuses: `408`, `429`, `500`, `502`, `503`, `504`.
  - Permanent errors (`400`/`401`/`403`/`404`, missing config, encryption/decryption/checksum mismatches, restore mutations) are never retried.

---

## 3. Google API Timeout Configuration & Evidence

Inspection of `googleapis@178.0.0` / `gaxios@7.3.1` (`node_modules/gaxios/build/esm/src/common.d.ts:174`) confirms `gaxios` accepts `timeout?: number` (ms) and uses `AbortController` internally:
- `DRIVE_TIMEOUTS.oauth = 30_000` (applied via bounded timeout on `oauth2Client.getAccessToken()`)
- `DRIVE_TIMEOUTS.metadata = 30_000` (applied via `{ timeout: 30_000 }` on `drive.files.list`, `get`, `delete`, folder `create`)
- `DRIVE_TIMEOUTS.upload = 120_000` (applied via `{ timeout: 120_000 }` on archive `drive.files.create`)
- `DRIVE_TIMEOUTS.download = 120_000` (applied via `{ responseType: "arraybuffer", timeout: 120_000 }` on `drive.files.get`)

*Limitation:* `oauth2Client.getAccessToken()` bounds the caller wait with `Promise.race` (`30_000ms`), whereas `drive.files.*` passes `timeout` directly to `gaxios`.

---

## 4. Upload Reconciliation, Download Integrity, Retention & Restore Safety

- **Upload Retry & Duplicate Prevention (`uploadEncryptedArchive`):**
  - Computes a deterministic `uploadKey` (`sha256(folderId + ":" + fileName + ":" + expectedSha256).slice(0, 24)`) stored in `appProperties.uploadKey`.
  - Recreates a fresh `Readable.from(buffer)` / `fs.createReadStream(filePath)` on every attempt.
  - On an ambiguous upload failure (`ETIMEDOUT`, `UND_ERR_*_TIMEOUT`, `ECONNRESET`, `ECONNABORTED`, `500`/`502`/`503`/`504`, `TimeoutError`/`AbortError`), subsequent attempts query `listFilesInFolder()` for newly-created candidates matching `fileName` and `uploadKey`, verify `size` + `sha256Checksum` + `md5Checksum` via `verifyUploadedFile()`, and reconcile valid files without creating duplicates. Corrupt candidates are deleted without touching pre-existing backups.
  - Older backups (`existing`) are deleted **only after** `verifyUploadedFile()` confirms the new upload.
- **Download Reliability (`downloadDriveFile`):** Retries transient metadata/media failures with fresh requests (`120_000ms` timeout) and enforces `size`, `sha256Checksum`, and `md5Checksum` verification.
- **Retention & Encryption:** AES-256-GCM, gzip, `BACKUP_ENCRYPTION_KEY`, `drive.file` scope, daily (`30`) and monthly (`12`) retention remain unchanged.
- **Restore Safety (`scripts/restore-appwrite.mjs`):** Zero automatic retries on `storage.createFile` or `tablesDB.upsertRow`; `--dry-run`, `--file`, `--drive-file-id`, and production safeguards preserved.

---

## 5. Logging & Workflow Schedule Verification

- **Logging:** `sanitizeDriveError()` logs only `{ name, code, status }` (no tokens, keys, URLs, or customer PII). `scripts/google-drive-auth.mjs` (historical one-time setup) was not modified.
- **Workflow Schedule:** `git diff -- .github/workflows/backup-appwrite.yml` is empty; `0 20 * * *` remains untouched.

---

## 6. Validation & Regression Results

- **`npm run lint`:** Passed (`eslint`, 0 errors, 0 warnings).
- **`npm run build`:** Passed (`Next.js 16.4.6 (Turbopack)`, 38/38 static/partial-prerendered pages generated).
- **Test Suites (`node --env-file=.env.local --test`):** **56 passed, 0 failed, 0 skipped** (`5260.74ms`):
  - `tests/phase2-access-control.test.mjs`: **6 / 6 passed**
  - `tests/phase3-api-security.test.mjs`: **7 / 7 passed**
  - `tests/phase5-3-database.test.mjs`: **6 / 6 passed**
  - `tests/phase5-4-enquiries.test.mjs`: **11 / 11 passed**
  - `tests/phase5-5-login-resilience.test.mjs`: **8 / 8 passed**
  - `tests/phase5-5-appwrite-resilience.test.mjs`: **10 / 10 passed**
  - `tests/phase5-5-google-drive-resilience.test.mjs`: **8 / 8 passed** (covering all 20 scenarios)

---

## 7. Remaining Limitations & Final Verdict

- Live Google Drive upload/download was not executed against production Drive in this stage (mocked deterministically per Stage 5.5.4 rules).
- **Final Verdict:** **PASS WITH LIMITATIONS** *(all 56 tests, lint, and build pass locally; live Drive execution deferred to controlled verification)*.

