# MotherWood Toys — Phase 5 Stage 5.5.1: Google Drive Backup Reliability Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit  
**Files Audited:** [googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs), [backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs), [restore-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/restore-appwrite.mjs), [google-drive-auth.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/google-drive-auth.mjs), [backup-appwrite.yml](file:///Users/pranavagneesh/motherwood-toys/.github/workflows/backup-appwrite.yml)

---

## 1. Existing Controls Verified

- **AES-256-GCM & Key Integrity:** Preserved (`src/lib/backup/crypto.mjs`).
- **Partial Upload Protection:** `uploadEncryptedArchive()` (`lines 339-359`) verifies `size`, `sha256Checksum`, and `md5Checksum` via `verifyUploadedFile()` **before** deleting any superseded duplicate file. Interrupted uploads cannot replace valid backups.
- **Restore Safety:** `restore-appwrite.mjs` verifies manifest + SHA-256 checksums (`verifyBundleIntegrity`) and **never** retries database/storage mutations automatically.

---

## 2. Findings

### Finding P5-08 — Google Drive Retries Lack Jitter, Delay Caps, Explicit Timeouts, and Some Network Codes
- **Severity:** Medium
- **Affected File:** [googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs#L9-L18), [googleDrive.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/googleDrive.mjs#L130-L160)
- **Evidence:**
  1. `withRetry()` uses deterministic `baseDelayMs * 2 ** (attempt - 1)` with **no jitter** and **no `maxDelayMs` cap**.
  2. `RETRYABLE_CODES` omits `UND_ERR_HEADERS_TIMEOUT`, `UND_ERR_BODY_TIMEOUT`, `ECONNREFUSED`, and `ECONNABORTED`.
  3. `drive.files.list`, `drive.files.create`, `drive.files.get`, and `oauth2Client.getAccessToken()` pass **no explicit `timeout`** option.
  4. `uploadEncryptedArchive()` passes `Readable.from(buffer)` / `fs.createReadStream(filePath)` cleanly inside the retry closure (so streams are recreated per attempt), which is good.
- **Potential Impact:** Hung Drive/OAuth connections can stall CI jobs indefinitely; synchronized retries lack jitter.
- **Recommended Remediation:** Add bounded exponential backoff with jitter (`Math.min(maxDelayMs, baseDelayMs * 2^(attempt-1))` with random jitter), include missing transient network error codes, and pass explicit `timeout` options to `googleapis` calls (`30_000ms` metadata/OAuth, `120_000ms` archive upload/download). Preserve 3-attempt limit, AES-256-GCM format, retention policies, and non-retried restore.
- **Implementation Required:** Yes (Stage 5.5.4).
- **Regression Risks:** Low; must preserve `skipIfExists` and post-upload checksum verification before deleting old files.

### Finding P5-09 — GitHub Actions `schedule` Indentation Under `workflow_dispatch`
- **Severity:** Low
- **Affected File:** [backup-appwrite.yml](file:///Users/pranavagneesh/motherwood-toys/.github/workflows/backup-appwrite.yml#L6-L9)
- **Evidence:** `schedule:` is indented beneath `workflow_dispatch:` rather than at the `on:` level (`on:\n  workflow_dispatch:\n    schedule:`).
- **Potential Impact:** GitHub Actions treats `schedule` as an unexpected sub-key of `workflow_dispatch`, so the daily cron (`0 20 * * *`) will not trigger automatically.
- **Recommended Remediation:** Flag for owner review before modifying `.github/workflows/backup-appwrite.yml` (do not alter schedule timing or secrets).
- **Implementation Required:** Optional / Requires explicit approval (workflow file).
- **Regression Risks:** None when reviewed.

