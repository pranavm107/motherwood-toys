# MotherWood Toys — Phase 5 Stage 5.5.4 Follow-Up Verification Report

**Project:** MotherWood Toys  
**Stage:** 5.5.4 – Google Drive Backup Reliability Follow-Up Verification  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**Baseline Commit:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b`  
**Verification Date:** 29 November 2026  
**Final Verdict:** **PASS WITH LIMITATIONS** *(all 56 tests, lint, and build pass; Gaxios nested retries disabled via `retry: false`; live Google Drive upload/download deferred to controlled verification)*

---

## 1. Gaxios Default Retry Behavior & Nested Retry Interaction

Inspection of installed `gaxios@7.3.1` (`node_modules/gaxios/build/esm/src/retry.js`) and `googleapis-common` (`node_modules/googleapis-common/build/src/apirequest.js:260`) revealed:
- `googleapis-common` sets `options.retry = options.retry === undefined ? true : options.retry;` by default on API requests.
- When `retry` is `true`, `gaxios` retries up to `3` times (`noResponseRetries: 2`) on HTTP `GET`, `HEAD`, `PUT`, `OPTIONS`, `DELETE` for `1xx`, `408`, `429`, `500–599`, and network errors. (`POST` is excluded from `httpMethodsToRetry`.)
- **Nested Retry Risk Identified & Fixed:** Without `retry: false`, `drive.files.list` (`GET`), `drive.files.get` (`GET`), and `drive.files.delete` (`DELETE`) inside `withRetry()` could execute up to `3 x 4 = 12` HTTP attempts.
- **Correction Applied:** Added `retry: false` alongside `timeout` in all 11 `drive.files.*` calls inside [googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs), and verified `opts.retry === false` in [phase5-5-google-drive-resilience.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase5-5-google-drive-resilience.test.mjs).

### Maximum Possible Actual HTTP Attempts per Operation

| Operation | HTTP Method | Gaxios Internal Retry | `withRetry()` Max Attempts | Max Total HTTP Attempts |
|---|---|---|---|---|
| `drive.files.list` | `GET` | Disabled (`retry: false`) | `3` | **3** |
| `drive.files.get` (metadata & download) | `GET` | Disabled (`retry: false`) | `3` | **3** |
| `drive.files.create` (folder & upload) | `POST` | Disabled (`retry: false`) | `3` | **3** |
| `drive.files.delete` | `DELETE` | Disabled (`retry: false`) | `3` | **3** |
| `oauth2Client.getAccessToken()` | `POST` (OAuth) | `POST` not in `httpMethodsToRetry` | `3` | **3** |
| `restore-appwrite.mjs` Appwrite mutations | `POST`/`PUT` | N/A (`node-appwrite`) | None | **1 (never retried)** |

---

## 2. Upload Reconciliation & Duplicate Prevention

Inspected `uploadEncryptedArchive()` in [googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs):
- Uses `drive.files.create` (`POST`) with a deterministic `uploadKey` (`sha256(folderId + ":" + fileName + ":" + expectedSha256).slice(0, 24)`) stored in `appProperties.uploadKey`.
- On ambiguous failures (`ETIMEDOUT`, `UND_ERR_*_TIMEOUT`, `ECONNRESET`, `ECONNABORTED`, `500`/`502`/`503`/`504`, `TimeoutError`/`AbortError`), subsequent attempts query `listFilesInFolder()` (which handles `nextPageToken` pagination) for newly-created candidates matching `fileName` and `uploadKey`.
- Valid candidates are verified via `verifyUploadedFile()` (`size`, `sha256Checksum`, `md5Checksum`) before reconciling; invalid candidates are deleted without touching pre-existing backups.
- Every actual `drive.files.create` attempt creates a fresh `Readable.from(buffer)` / `fs.createReadStream(filePath)`.
- Pre-existing backups (`existing`) are deleted **only after** `verifyUploadedFile()` succeeds.

---

## 3. Timeout & Cancellation Findings

Inspection of `gaxios@7.3.1` (`node_modules/gaxios/build/esm/src/gaxios.js:425-435, 111`) confirms `#appendTimeoutToSignal(opts)` creates `AbortSignal.timeout(opts.timeout)` (combining with `AbortSignal.any` if a signal is already present) and passes it directly into `fetchImpl(config.url, preparedOpts)`. Therefore:
- `drive.files.*` calls (`30_000ms` metadata, `120_000ms` upload/download) have **genuine network cancellation** via `AbortSignal.timeout`.
- `refreshAccessToken(oauth2Client)` uses `Promise.race` (`30_000ms`), which **only bounds caller waiting** and does not cancel the underlying OAuth `fetch` socket if stalled.

---

## 4. Restore Safety & Logging Security

- **Restore Safety:** `scripts/restore-appwrite.mjs` uses `downloadDriveFile()` for read-only retrieval, runs `decryptBackupBundle()` (AES-256-GCM) and `verifyBundleIntegrity()` (SHA-256) before any mutation, and executes `storage.createFile` / `tablesDB.upsertRow` **at most once** (never retried).
- **Logging Security:** `withRetry()` and `backup-appwrite.mjs` / `restore-appwrite.mjs` use `sanitizeDriveError(err)` (`{ name, code, status }`), stripping URLs, tokens, keys, headers, and customer PII.

---

## 5. Earlier Test-Run Failure Explanation & Regression Results

- **Earlier Exit Code 1 Explanation:** During the initial Stage 5.5.4 test run, `tests/phase5-5-google-drive-resilience.test.mjs:394` asserted `/checksum mismatch/i` against a 22-byte mock tampered payload (`"tampered-archive-bytes"`) while the expected size was 23 bytes (`"encrypted-archive-bytes"`), so `downloadDriveFile()` correctly rejected with `size mismatch: expected 23, got 22` before reaching SHA-256 verification. Updating the tampered test payload to 23 bytes (`"tampered-archive-bytes!"`) exercised the SHA-256 checksum mismatch path directly. No intermittent failure remains.
- **`npm run lint`:** Passed (`eslint`, 0 errors, 0 warnings).
- **`npm run build`:** Passed (`Next.js 16.4.6 (Turbopack)`, 38/38 static/partial-prerendered pages generated).
- **All 7 Test Suites (`node --env-file=.env.local --test`):** **56 passed, 0 failed, 0 skipped** (`3372.18ms`):
  - `tests/phase2-access-control.test.mjs`: **6 / 6 passed**
  - `tests/phase3-api-security.test.mjs`: **7 / 7 passed**
  - `tests/phase5-3-database.test.mjs`: **6 / 6 passed**
  - `tests/phase5-4-enquiries.test.mjs`: **11 / 11 passed**
  - `tests/phase5-5-login-resilience.test.mjs`: **8 / 8 passed**
  - `tests/phase5-5-appwrite-resilience.test.mjs`: **10 / 10 passed**
  - `tests/phase5-5-google-drive-resilience.test.mjs`: **8 / 8 passed**

---

## 6. Remaining Limitations

- `refreshAccessToken(oauth2Client)` bounds caller wait (`30_000ms`) rather than cancelling the underlying OAuth HTTP socket.
- Live Google Drive upload/download was not executed in automated tests (mocked per Stage 5.5.4 restrictions).

