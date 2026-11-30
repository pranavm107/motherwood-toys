# Phase 8.1: Security Remediation Batch A Results

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Date:** 2026-11-30  
**Scope:** Batch A (`F-02`, `F-03`, `F-04`, `F-06`, `F-07`) — `F-01` and `F-05` intentionally excluded.

---

## 1. Findings Addressed

| Finding ID | Summary | Status | Implementation Notes |
| --- | --- | --- | --- |
| **F-02** | Update vulnerable transitive dependencies | **Partial / Blocked by Upstream Pin** | Ran `npm audit fix` (without `--force`); `package-lock.json` had no non-breaking updates because `googleapis-common@8.0.3` and `gcp-metadata@8.1.4` strictly pin `gaxios@7.1.3`. Upgrading `googleapis` (`178.0.0` -> `190.0.0`) requires a major-version jump, which was intentionally avoided per Batch A rules. |
| **F-03** | Harden `/api/admin/media/[fileId]` validation & headers | **Resolved** | Added `isValidStorageId(fileId)` check on both `GET` and `DELETE` (returns HTTP `400` on invalid IDs). Used shared `buildSafeMediaResponseHeaders(metadata?.mimeType)` permitting `inline` only for `image/jpeg`, `image/png`, and `image/webp`, and forcing `Content-Type: application/octet-stream` + `Content-Disposition: attachment` otherwise, while retaining `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. |
| **F-04** | Add admin login CSRF origin check & bounded JSON parsing | **Resolved** | Added `verifyAdminCsrfOrigin(request)` to `POST /api/admin/auth/login` (`route.js`), returning `403` on cross-origin or missing-Origin/Referer requests. Replaced `request.json()` in `handleAdminLogin` (`adminLogin.js`) with single-pass `parseJsonBody(request, { maxBytes: 32 * 1024 })` returning `413`, `415`, or `400` as appropriate. |
| **F-06** | Add safe `Content-Disposition` to enquiry attachments | **Resolved** | Updated `GET /api/admin/enquiries/[id]/attachments/[fileId]` to use shared `isValidStorageId` and `buildSafeMediaResponseHeaders(metadata?.mimeType)` while preserving `requireAdmin`, `isPrivateReferenceFileId`, enquiry ownership check, `Cache-Control: private, no-store`, and `X-Content-Type-Options: nosniff`. |
| **F-07** | Synchronize optional env var documentation | **Resolved** | Documented `APPWRITE_SCHEMA_INSPECTION_KEY=` and `VERCEL_AUTOMATION_BYPASS_SECRET=` in `.env.example` with empty values and usage comments. |

---

## 2. Files Modified & Created

### Modified
- [src/lib/appwrite/storage.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/storage.js) — Exported `isValidStorageId` and `buildSafeMediaResponseHeaders`.
- [src/app/api/admin/media/[fileId]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/media/[fileId]/route.js) — Added `fileId` validation on `GET`/`DELETE` and `buildSafeMediaResponseHeaders` on `GET`.
- [src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js) — Switched to shared `isValidStorageId` and `buildSafeMediaResponseHeaders`.
- [src/app/api/admin/auth/login/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/auth/login/route.js) — Enforced `verifyAdminCsrfOrigin(request)`.
- [src/lib/appwrite/adminLogin.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/adminLogin.js) — Replaced `request.json()` with `parseJsonBody(request, { maxBytes: 32 * 1024 })`.
- [.env.example](file:///Users/pranavagneesh/motherwood-toys/.env.example) — Documented `APPWRITE_SCHEMA_INSPECTION_KEY` and `VERCEL_AUTOMATION_BYPASS_SECRET` with empty values.

### Created
- [tests/phase8-1-batch-a-security.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase8-1-batch-a-security.test.mjs) — Regression tests for `F-03`, `F-04`, `F-06`, and `F-07`.

All pre-existing uncommitted changes in the working tree were preserved untouched.

---

## 3. Dependency Changes (`F-02`)

- Executed `npm audit fix` (without `--force`).
- `git diff --stat package-lock.json` showed no lockfile changes; `npm ls` confirmed `googleapis@178.0.0` depends on `googleapis-common@8.0.3` and `gcp-metadata@8.1.4`, both of which have an exact pin `"gaxios": "7.1.3"` (pulling `rimraf@5.0.10` -> `glob@10.5.0` -> `minimatch@9.0.9`).
- Next.js (`16.4.6`) and React (`19.3.0`) were not modified.

---

## 4. Tests Executed & Results

Command:
```bash
node --env-file=.env.local --test \
  tests/phase8-1-batch-a-security.test.mjs \
  tests/phase2-access-control.test.mjs \
  tests/phase3-api-security.test.mjs \
  tests/phase5-5-login-resilience.test.mjs \
  tests/phase5-5-google-drive-resilience.test.mjs \
  tests/phase5-7-1-backup-recovery.test.mjs \
  tests/phase5-7-1-drive-backup-verify.test.mjs \
  tests/phase5-7-1-staging-restore.test.mjs
```

- **Result:** **49 / 49 passed**, **0 failed**, **0 skipped**, **0 cancelled** (duration: ~3.47s).

---

## 5. Build, Lint, and Audit Results

- **`npm run lint` (`eslint`):** Passed with **0 errors** (9 pre-existing anonymous default export warnings in `load-tests/*.js`).
- **`npm run build` (`next build`):** Passed (`✓ Compiled successfully`, 38/38 static/PPR pages generated).
- **`npm audit`:** **6 moderate** vulnerabilities remain (see Section 6).

---

## 6. Remaining Vulnerabilities & Unresolved Issues

1. **Transitive `googleapis` Moderate Advisories (`F-02`):**
   - `glob` (`9.0.0 - 14.0.1`, GHSA-3g3m-2fjr-6pw4), `minimatch` (`7.0.0 - 11.0.0`, GHSA-g3hv-75wg-m249), `rimraf`, `gaxios`, `gcp-metadata`, and `googleapis-common` remain at 6 moderate advisories because `googleapis@178.0.0` pins `gaxios@7.1.3` transitively.
   - **Impact:** Offline/CI backup scripts only; not bundled into the Next.js web runtime.
   - **Next Step:** Evaluate a dedicated major-version upgrade of `googleapis` (e.g., to `^190.0.0`) or `overrides` in a separate approved change with full backup/restore integration testing.
2. **Deferred Audit Items (Out of Scope for Batch A):**
   - `F-01` (CSP `'unsafe-inline'` evaluation) and `F-05` (server-side `/admin/*` UI route gate) were intentionally left unimplemented pending Batch B approval.

