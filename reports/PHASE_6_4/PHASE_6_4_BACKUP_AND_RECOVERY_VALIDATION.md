# Phase 6.4: Backup and Recovery Validation
## MotherWood Toys | Staging Restore & Backup Script Verification

**Audit Date:** 2026-11-29  
**Scripts Inspected:** `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `scripts/recreate-staging-schema.mjs`, `scripts/verify-drive-backup.mjs`, `scripts/verify-staging-restore.mjs`

---

## 1. Live Staging Restore Verification (`verify-staging-restore.mjs`)
Executed `node --env-file=.env.staging-restore scripts/verify-staging-restore.mjs` (read-only):
- **Project:** `motherwood-toys-staging` | **Database:** `motherwood-database-staging` | **Bucket:** `motherwood_media_staging`
- **Tables Verified:** `8 / 8` (`products`, `product_images`, `enquiries`, `workshops`, `workshop_registrations`, `instagram_posts`, `site_settings`, `enquiry_notes`)
- **Records Verified:** `3 / 3` (`products: 1/1`, `product_images: 1/1`, `enquiries: 1/1`, others `0/0`)
- **Storage Files Verified:** `2 / 2` (`1/1` public media file with public read permission; `1/1` private reference file with empty permissions)
- **Production Data Modified:** `NO`

## 2. Unit & Integrity Test Verification
- `tests/phase5-7-1-backup-recovery.test.mjs`, `tests/phase5-7-1-drive-backup-verify.test.mjs`, and `tests/phase5-7-1-staging-restore.test.mjs` all passed (`93/93` total suite pass), validating AES-256-GCM encryption/decryption, SHA-256 integrity checks, and strict staging-only restore guards.

## 3. Required Environment Variables (Names Only)
- Backup/Drive: `BACKUP_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `GOOGLE_DRIVE_BACKUP_FOLDER_ID`
- Staging Restore: `RESTORE_APPWRITE_ENDPOINT`, `RESTORE_APPWRITE_PROJECT_ID`, `RESTORE_APPWRITE_API_KEY`, `RESTORE_APPWRITE_DATABASE_ID`, `RESTORE_APPWRITE_BUCKET_ID`

