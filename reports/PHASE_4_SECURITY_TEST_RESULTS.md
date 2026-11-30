# MotherWood Toys: Phase 4 Security Test Results

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28 (P4-01 Final Verification)

---

## 1. Direct Appwrite & Storage Security Tests

| Test Case | Environment / Method | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| Unauthenticated DB reads (all 8 tables) | Direct Appwrite REST `GET /tablesdb/.../rows` (no key/session) | HTTP `401` | All 8 tables returned `401 user_unauthorized` | **PASS** |
| Unauthenticated bucket listing (`motherwood_media`) | Direct Appwrite REST `GET /storage/buckets/motherwood_media/files` | No private `ref-*` IDs or metadata exposed | HTTP `200`, `total: 1`, returns only `prd-*` with `["read(\"any\")"]`; zero `ref-*` exposed | **PASS (P4-01 Closed)** |
| Existing public product image (`prd-*`) view | Direct Appwrite REST `GET .../files/<prd-id>/view` | HTTP `200` | HTTP `200` | **PASS** |
| Existing public workshop image (`wrk-*`) view | — | HTTP `200` | No `wrk-*` file currently exists in `motherwood_media` (`storage.js` assigns `["read(\"any\")"]`) | **NOT TESTED** |
| Existing public Instagram image (`igg-*`) view | — | HTTP `200` | No `igg-*` file currently exists in `motherwood_media` (`storage.js` assigns `["read(\"any\")"]`) | **NOT TESTED** |
| Guessed private reference image (`ref-*`) view | Direct Appwrite REST `GET .../files/ref-000.../view` | `401` / `404` | HTTP `404` | **PASS** |
| App-level permissions & `getPublicMediaUrl()` | `node -e` import of `src/lib/appwrite/storage.js` | `ref-*` -> `[]` & `null`; `prd`/`wrk`/`igg` -> `["read(\"any\")"]` | Exact match | **PASS** |
| Production admin media & private attachment endpoints | `GET https://motherwood-toys.vercel.app/api/admin/media*` & `.../attachments/ref-...` | HTTP `401` + `Cache-Control: private, no-store` | All 3 returned `401` with `Cache-Control: private, no-store` | **PASS** |
| `APPWRITE_API_KEY` least-privilege scope | `TablesDB.getTable` & `Storage.getBucket` | `401` missing schema-admin scopes | `401 missing scopes (tables.read / buckets.read)` | **PASS** |
| Backup integrity & restore `--dry-run` | `scripts/restore-appwrite.mjs --drive-file-id=... --dry-run` | `verified: true`, all 8 tables + files | `verified: true`, 8 tables + 1 file verified | **PASS** |
| Unauthorized live Appwrite write/delete | — | Rejected (`401`) | Not executed to avoid mutating production records | **NOT TESTED** |
