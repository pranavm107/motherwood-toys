# Phase 6.4: Storage Configuration Audit
## MotherWood Toys | Appwrite Storage Bucket & File-Access Audit

**Audit Date:** 2026-11-29  
**Environment Verified:** `motherwood-toys-staging` / `motherwood_media_staging` (read-only `storage.getBucket()`). Production `motherwood_media` was not modified.

---

## 1. Staging Bucket Configuration (`motherwood_media_staging`)

| Property | Observed Value | Notes |
|---|---|---|
| `$id` / `name` | `motherwood_media_staging` | Verified staging bucket |
| `enabled` | `true` | Active |
| **`fileSecurity`** | **`false`** | **Critical Finding:** Per-file `Permission.read(Role.any())` is ignored when `fileSecurity` is `false` |
| **`permissions`** | **`[]`** | Bucket-level permissions empty; anonymous reads return `401` even for public files |
| `maximumFileSize` | `50,000,000` (50 MB) | App enforces `5 MB` (`MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024` in `storage.js:10`) |
| `allowedFileExtensions` | `[]` | App enforces `.jpg`, `.jpeg`, `.png`, `.webp` + magic bytes (`storage.js:35-39`) |
| `compression` | `"none"` | No server-side bucket compression |
| `encryption` | `true` | Encryption at rest enabled |
| `antivirus` | `true` | Antivirus scanning enabled |

---

## 2. Application Storage Access Patterns (`src/lib/appwrite/storage.js`)

- **Public Media (`prd-`, `wrk-`, `igg-`):** Uploaded with `[Permission.read(Role.any())]`. Served directly via Appwrite `/v1/storage/buckets/{bucketId}/files/{fileId}/view?project={projectId}` or Next.js Image Optimization (`next.config.mjs:43-56`).
- **Private Reference Files (`ref-`):** Uploaded with `[]` permissions (no public read). Served **only** via authenticated admin routes (`/api/admin/enquiries/[id]/attachments/[fileId]`, `/api/admin/media/[fileId]`) using `storage.getFileDownload()` (buffers up to 5 MB in serverless memory).
- **Production Recommendation:** Verify `fileSecurity: true` on production `motherwood_media` and enable `fileSecurity: true` on `motherwood_media_staging` before public-media staging tests.

