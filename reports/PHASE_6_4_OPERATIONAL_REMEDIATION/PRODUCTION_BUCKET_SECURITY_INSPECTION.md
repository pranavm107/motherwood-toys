# Production Bucket Security Inspection
## MotherWood Toys | Strictly Read-Only Appwrite Storage Audit

**Inspection Date:** 2026-11-29  
**Mode:** Strictly Read-Only (No bucket updates, no file uploads/deletes, no private downloads, no DB writes)  
**Final Status:** **`REVIEW REQUIRED`** *(Configuration requires further investigation via Appwrite Console)*

---

## 1. Confirmed Production Identity (Env Var Names & Masked ID)

- **Endpoint (`NEXT_PUBLIC_APPWRITE_ENDPOINT`):** `https://sgp.cloud.appwrite.io/v1`
- **Project ID (`NEXT_PUBLIC_APPWRITE_PROJECT_ID`):** `6b08***55e` (confirmed distinct from `motherwood-toys-staging`)
- **Bucket ID (`APPWRITE_IMAGES_BUCKET_ID`):** `motherwood_media`
- **Credential Used:** `APPWRITE_API_KEY` (read-only inspection only; key never printed)

---

## 2. Bucket Configuration (`storage.getBucket()`)

Calling `storage.getBucket({ bucketId: "motherwood_media" })` failed with:
- **HTTP Status:** `401` (`general_unauthorized_scope`)
- **Reason:** Production `APPWRITE_API_KEY` follows least-privilege scoping and does **not** include the `buckets.read` scope.

| Bucket Property | Observed Status |
|---|---|
| Bucket ID | `motherwood_media` (from `APPWRITE_IMAGES_BUCKET_ID`) |
| Bucket Name | `UNVERIFIED` (requires `buckets.read` or Appwrite Console) |
| Enabled Status | `UNVERIFIED` (requires `buckets.read` or Appwrite Console) |
| **`fileSecurity`** | **`UNVERIFIED`** (requires `buckets.read` or Appwrite Console) |
| Bucket-Level Permissions | `UNVERIFIED` (requires `buckets.read` or Appwrite Console) |
| Maximum File Size | `UNVERIFIED` (app enforces `5 MB` in `src/lib/appwrite/storage.js:10`) |
| Allowed Extensions | `UNVERIFIED` (app enforces `.jpg/.jpeg/.png/.webp` + magic bytes) |
| Compression / Encryption / Antivirus | `UNVERIFIED` (requires `buckets.read` or Appwrite Console) |

---

## 3. Representative File Metadata & Permissions (`storage.listFiles()`, `Query.limit(1)`)

Using `files.read` scope (`Query.limit(1)` per prefix; zero file contents downloaded):

| File Type | Sample Masked ID | MIME Type | File-Level Permissions | Assessment |
|---|---|---|---|---|
| Public Product Media (`prd-`) | `prd-6ae1...` | `image/webp` | `['read("any")']` | Matches expected public-read contract |
| Private Reference Media (`ref-`) | `ref-b6f3...` | `image/jpeg` | `[]` (empty) | Matches expected zero-public-access contract |

---

## 4. Security Assessment & Required Manual Check

- **Positive Finding:** The production `APPWRITE_API_KEY` properly omits `buckets.read` (least privilege), and representative file-level permissions match the application's public (`read("any")`) vs. private (`[]`) split.
- **Configuration Gap / Risk:** Because staging (`motherwood_media_staging`) was previously found with `fileSecurity: false`, production `motherwood_media` **must be manually verified in the Appwrite Cloud Console** to confirm:
  1. `fileSecurity` is **`true`** (so per-file `[]` and `read("any")` permissions are enforced, and public product images are readable while private `ref-` files remain inaccessible).
  2. Bucket-level permissions do **not** grant `read("any")` (which would expose `ref-` files if `fileSecurity` were `false`).
  3. Encryption and antivirus remain enabled.
- **Recommended Corrective Action (Manual Console Check Only):** Open Appwrite Cloud Console -> Storage -> `motherwood_media` -> Settings, verify `File Security = Enabled` (`true`) and bucket-level permissions contain no anonymous read access. Do not broaden `APPWRITE_API_KEY` scopes in production.

