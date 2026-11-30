# Staging Public & Private File Access Tests
## MotherWood Toys | Post-Remediation Verification

**Date:** 2026-11-29  
**Environment:** `motherwood-toys-staging` / `motherwood_media_staging`

---

## 1. Access Verification Matrix

| Test | Target | Expected | Observed | Result |
|---|---|---|---|---|
| 1. Anonymous HTTP `GET` (`/view`) | Public `prd-` file (`Permission.read(Role.any())`) | `200` | **`200`** (`121,864 bytes`, `image/webp`) | **PASS** |
| 2. Anonymous HTTP `GET` (`/view`) | Private `ref-` file (`permissions: []`) | `401` or `403` (or `404` non-enumerable) | **`404`** (Access denied & non-enumerable without read permission) | **PASS** |
| 3. Server SDK `storage.getFile()` | Private `ref-` file | `200` | **`200`** (`permissions: []`) | **PASS** |
| 4. Server SDK `storage.getFileDownload()` | Private `ref-` file | `200` (bytes) | **`63,837 bytes`** | **PASS** |
| 5. `getPublicMediaUrl("prd-...")` | Public `prd-` ID | Public Appwrite `/view` URL | Valid URL returned (`true`) | **PASS** |
| 6. `getPublicMediaUrl("ref-...")` | Private `ref-` ID | `null` | **`null` (blocked)** | **PASS** |

---

## 2. Regression Verification
- `node --env-file=.env.staging-restore scripts/verify-staging-restore.mjs`: **PASS** (`8/8` tables, `3/3` records, `2/2` storage files, `1/1` public permission, `1/1` private empty permissions).
- `node --env-file=.env.local --test tests/phase2-access-control.test.mjs tests/phase5-7-1-staging-restore.test.mjs`: **11 passed, 0 failed, 0 skipped**.

