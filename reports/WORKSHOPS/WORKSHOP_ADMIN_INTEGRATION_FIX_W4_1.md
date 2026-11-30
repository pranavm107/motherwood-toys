# W4.1: Workshop Schema and API Integration Fix Report

**Project:** MotherWood Toys  
**Staging Target:** `motherwood-toys-staging` / `motherwood-database-staging`  
**Report Date:** 2026-11-30  
**Phase:** W4.1 (Integration Fix & Staging Verification)

---

## 1. Root Cause

The error `Invalid document structure: Unknown attribute: "shortDescription"` occurred because:

1. **Local `.env.local` Target Mismatch:** `next dev` (`localhost:3000`) reads `.env.local`, which is currently configured for Appwrite project `6b085df30022d4a6755e` / database `motherwood_database` (the **pre-W2 12-column production database** that has not been provisioned with W2 columns).
2. **Staging Already Has the Full W2 Schema:** Direct inspection of `motherwood-toys-staging` / `motherwood-database-staging` confirmed all **33 columns** on `workshops` are present and `available`, including `shortDescription` (`varchar(300)`, `required: false`, `default: null`).
3. **Secondary UI & Error-Handling Gaps Found During Audit:**
   - `POST /api/admin/workshops` and `PATCH /api/admin/workshops/[id]` did not log Appwrite schema-mismatch errors with structured context or return a clear schema-mismatch diagnostic message.
   - `AdminWorkshopsClient` rendered the `"No workshops found"` empty state even when `GET /api/admin/workshops` failed (`error && workshops.length === 0`).
   - `AdminWorkshopEditorClient` rendered an empty edit form when `GET /api/admin/workshops/[id]` failed in edit mode, and did not two-way sync the `status` dropdown with the `published` checkbox in client state.
   - `listAdminWorkshops` search filter did not include `slug`.

---

## 2. Exact Failing API Operation

- **`POST /api/admin/workshops`** (and **`PATCH /api/admin/workshops/[id]`**): `validateWorkshopPayload()` builds a payload containing `shortDescription` (and the other 20 W2 `workshops` columns). When executed against a pre-W2 12-column `workshops` table (such as `.env.local`'s current target), Appwrite rejects `createRow` / `updateRow` with HTTP 400 `Invalid document structure: Unknown attribute: "shortDescription"`.
- **`GET /api/admin/workshops`**: Does not query `shortDescription` directly, and catches missing `workshop_batches` gracefully; however, if `GET` fails for any reason (e.g., 401/500/400), the UI previously displayed `"No workshops found"` alongside the error banner.

---

## 3. Actual vs. Expected Appwrite Schema

| Environment | Project ID | Database ID | `workshops` Columns | `shortDescription` |
| --- | --- | --- | --- | --- |
| **Staging (W2 Provisioned)** | `motherwood-toys-staging` | `motherwood-database-staging` | **33** (all `available`) | `varchar(300)`, `required: false`, `default: null` |
| **`.env.local` Current Target** | `6b085df30022d4a6755e` | `motherwood_database` | **12** (pre-W2 baseline) | **Not yet provisioned** (expected until production W2) |

All 33 columns in [staging-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/staging-schema-export.json) match `validateWorkshopPayload()` and `AdminWorkshopEditorClient.js` 100%. **No schema changes were needed or made.**

---

## 4. Files Modified

- [route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/route.js) — Added `requestId` tracking, structured `logger.error("admin.workshops.create_failed", ...)` with `schemaMismatch` detection, and safe error messaging on `POST`.
- [[id]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/route.js) — Added structured `logger.error("admin.workshops.update_failed", ...)` with `schemaMismatch` detection and safe error messaging on `PATCH`.
- [AdminWorkshopsClient.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminWorkshopsClient.js) — Replaced misleading `"No workshops found"` state on failed `GET` loads with a dedicated error state and **Retry** button.
- [AdminWorkshopEditorClient.js](file:///Users/pranavagneesh/motherwood-toys/src/components/admin/workshops/AdminWorkshopEditorClient.js) — Added dedicated error/retry state when loading an existing workshop fails; added 2-way client-state sync between `status` and `published`; preserved all entered form data on failed saves.
- [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js) — Added `slug` matching to `listAdminWorkshops` search filter.

---

## 5. CSP Inline Event Handler Investigation

- Searched all of `src/` for `dangerouslySetInnerHTML`, `onload=`, `onerror=`, `onclick=`, and `javascript:` — **0 matches found**.
- Inspected [proxy.js](file:///Users/pranavagneesh/motherwood-toys/src/proxy.js): `buildAdminCspHeader()` enforces `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'` without `'unsafe-inline'`, which intentionally blocks HTML inline event handler attributes.
- **Conclusion:** The blocked inline event handler originates from a **browser extension or external dev tool** injecting DOM attributes, not from MotherWood Toys application code. CSP was **not** weakened or modified.

---

## 6. Verification Results

### Automated Regression Tests, Lint, and Build
- **Regression Tests:** `node --env-file=.env.local --test tests/phase-w4-admin-ui.test.mjs tests/phase-w3-workshops.test.mjs tests/phase8-2-batch-a-reliability.test.mjs tests/phase8-2-batch-c1-ui-reliability.test.mjs tests/phase8-1-batch-a-security.test.mjs tests/phase8-1-batch-b-security.test.mjs` → **40/40 passed, 0 failed**.
- **ESLint (`npm run lint`):** **0 errors** (12 warnings).
- **Production Build (`npm run build`):** **Exited 0** (all 40 pages and API routes compiled cleanly).

### Staging Appwrite Verification (`motherwood-toys-staging` / `motherwood-database-staging`)
1. Verified `workshops.shortDescription` (`varchar(300)`, `required: false`, `default: null`, `status: available`).
2. Created temporary workshop `w4-1-test-*` via `createAdminWorkshop` with `shortDescription: "Initial short description for W4.1"`.
3. Listed and found workshop via `listAdminWorkshops` (`shortDescription` present).
4. Retrieved workshop via `getAdminWorkshop` (`shortDescription` persisted).
5. Updated `shortDescription` to `"Updated short description W4.1"` and published via `updateAdminWorkshop`; verified persistence.
6. Cleaned up temporary test workshop (`deleteAdminWorkshop`), leaving existing staging records untouched.

---

## 7. Remaining Issues / Local Dev Action

- **Local `next dev` Configuration:** To test `/admin/workshops/new` and `/admin/workshops/[id]` interactively on `http://localhost:3000`, point `.env.local` to the **staging** Appwrite project (`motherwood-toys-staging` / `motherwood-database-staging`) rather than the pre-W2 production database (`6b085df30022d4a6755e` / `motherwood_database`).
- **Scope Preserved:** Production Appwrite, Vercel, and all pre-existing uncommitted Git changes remain untouched.

