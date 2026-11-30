# MotherWood Toys — Phase 5 Stage 5.7: Backup & Recovery Audit

**Project:** MotherWood Toys  
**Stage:** 5.7 – Assessment (Read-Only)  
**Baseline Commit:** `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`  
**Audit Date:** 29 November 2026

---

## 1. Verified Backup Architecture

- **Encryption & Integrity:** AES-256-GCM (`src/lib/backup/crypto.mjs`), gzip, SHA-256 + MD5 verification, persistent `BACKUP_ENCRYPTION_KEY`.
- **Google Drive:** OAuth2 (`drive.file` scope), `withRetry` (3 attempts, jittered 1s–8s backoff, `retry: false` on Gaxios), ambiguous upload reconciliation, checksum-before-delete, daily (`30`) and monthly (`12`) retention.
- **Restore Safety:** `scripts/restore-appwrite.mjs` supports `--dry-run`, refuses production without `--allow-production --confirm-project-id`, and never retries database/storage mutations.

---

## 2. Findings

### Finding P5-17 — GitHub Actions `schedule` Indented Under `workflow_dispatch` & No Failure Notification
- **Severity:** High
- **Evidence:** [.github/workflows/backup-appwrite.yml](file:///Users/pranavagneesh/motherwood-toys/.github/workflows/backup-appwrite.yml#L6-L9):
  ```yaml
  on:
    workflow_dispatch:
      schedule:
        - cron: "0 20 * * *"
  ```
- **Existing Control:** Manual `workflow_dispatch` and `scripts/backup-appwrite.mjs --upload` work cleanly; concurrency lock prevents overlapping runs.
- **Identified Gap:** Because `schedule:` is indented under `workflow_dispatch:` instead of `on:`, GitHub Actions will not trigger the daily `0 20 * * *` cron automatically, and there is no failure alert step if a backup run fails.
- **Recommended Remediation:** With owner approval, unindent `schedule:` to be a sibling of `workflow_dispatch:` under `on:` (preserving `"0 20 * * *"`), and add GitHub Actions failure notification / artifact summary without printing secrets.
- **Implementation Risk:** Low (YAML syntax fix).
- **Validation Method:** GitHub Actions YAML validation + manual `workflow_dispatch` verification (when authorized).
- **Production Changes Necessary:** Yes (`.github/workflows/backup-appwrite.yml` + confirming GitHub Secrets are populated).

