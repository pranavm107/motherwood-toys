# MotherWood Toys: Phase 4 Backup and Recovery Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Files Inspected:** `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `scripts/google-drive-auth.mjs`, `src/lib/backup/crypto.mjs`, `src/lib/backup/googleDrive.mjs`, `.github/workflows/backup-appwrite.yml`

---

## 1. Encryption & Integrity Controls

- **Algorithm:** AES-256-GCM (`src/lib/backup/crypto.mjs`) with random 12-byte IV per archive, 16-byte authentication tag, gzip compression, and magic header (`MWBK` v1).
- **Key Management:** `BACKUP_ENCRYPTION_KEY` is validated for exact 32-byte length (64 hex or 44 base64), never committed to Git, and injected via GitHub Secrets in CI.
- **Integrity Verification:** Manifests record per-table row counts + SHA-256, per-file SHA-256, `plaintextSha256`, and `envelopeSha256`. `restore-appwrite.mjs` verifies AES-256-GCM auth tag, all SHA-256 checksums, and rejects any `ref-*` file with non-empty `$permissions`.

---

## 2. Google Drive, Workflow & Restore Safety

- **Least Privilege OAuth:** Uses `https://www.googleapis.com/auth/drive.file` scope (access restricted to app-created files/folders).
- **Retention:** `daily/` retains 30 archives; `monthly/` retains 12 archives, enforced only after new upload verification succeeds.
- **GitHub Actions Schedule:** `.github/workflows/backup-appwrite.yml` has `cron: "0 20 * * *"` enabled, `permissions: contents: read`, and both third-party actions pinned to full commit SHAs.
- **Production Restore Guard:** `scripts/restore-appwrite.mjs` requires `--dry-run` or staging `RESTORE_APPWRITE_*` variables, and refuses to target `NEXT_PUBLIC_APPWRITE_PROJECT_ID` unless both `--allow-production` and `--confirm-project-id=<id>` are explicitly provided.

---

## 3. Live Restore Dry-Run Verification

- **Command:** `node --env-file=.env.local scripts/restore-appwrite.mjs --drive-file-id=17IukKmPoPNKI48VrEyBt9D2VqZfhrT14 --dry-run`
- **Archive:** `motherwood-backup-2026-11-27.enc`
- **Result:** `verified: true`, `envelopeSha256: 65dc2df8a708ca404be417f5f6b99904c47bcfeb1e765675203fd7da9916b7f4`, all 8 tables verified (`products: 1`, `product_images: 1`, others `0`), `fileCount: 1`. Zero writes to Appwrite or Google Drive.

