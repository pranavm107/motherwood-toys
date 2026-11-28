# MotherWood Toys: Phase 2.1 Final Security Review

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Recommendation:** **PASS**

---

## 1. CSRF Assessment (`verifyAdminCsrfOrigin` in `src/lib/appwrite/adminAuth.js`)

- **Assessment of Prior Behavior:** Previously, cookie-authenticated unsafe requests (`POST`, `PUT`, `PATCH`, `DELETE`) with **both** `Origin` and `Referer` missing were permitted. Allowing missing `Origin` and `Referer` leaves a narrow CSRF surface when an attacker suppresses `Referer` (e.g., via `Referrer-Policy: no-referrer`) on requests where `Origin` is omitted.
- **Remediation Applied:** Tightened `verifyAdminCsrfOrigin()` to **reject** unsafe cookie-authenticated requests when both `Origin` and `Referer` are missing (`403 Cross-origin request blocked: missing Origin or Referer.`).
- **Non-Browser Integrations:** `requireAdmin()` continues to accept `Authorization: Bearer <jwt>` (Appwrite JWT), which is exempt from cookie CSRF checks because browsers do not automatically attach bearer headers.
- **Automated Verification (`tests/phase2-access-control.test.mjs`):**
  - Safe `GET` requests: **Accepted**
  - Matching `Origin`: **Accepted**
  - Matching `Referer` (when `Origin` is absent): **Accepted**
  - Mismatched `Origin`: **Rejected (`403`)**
  - Mismatched `Referer`: **Rejected (`403`)**
  - `Origin: null`: **Rejected (`403`)**
  - Missing both `Origin` and `Referer` on unsafe cookie request: **Rejected (`403`)**
  - `Authorization: Bearer <jwt>` without `Origin`/`Referer`: **Accepted**

---

## 2. Product Image IDOR Verification

**Files Inspected:** `src/lib/appwrite/products.js`, `src/app/api/admin/products/[id]/images/route.js`

- **Verified Controls:**
  - `removeAdminProductImage({ productId, imageRowId })` fetches the `product_images` row first and throws `404` if missing.
  - Enforces `!productId || existing.productId !== productId` (`404` on cross-product mismatch; no DB or storage deletion occurs).
  - Storage deletion uses `existing.fileId` from the database row; client-supplied `body.fileId` is ignored.
  - Deletes the DB row before deleting the storage file (inside `try/catch`), so storage cleanup failures never leave a dangling DB reference.
- **Automated Verification:** Tested cross-product `404` rejection, missing-row `404` rejection, DB-sourced `fileId` deletion, and resilient storage-error handling in `tests/phase2-access-control.test.mjs` (**PASS**).

---

## 3. Session Lifecycle Verification

**Files Inspected:** `src/lib/appwrite/adminAuth.js`, `src/app/api/admin/auth/login/route.js`, `src/app/api/admin/auth/logout/route.js`, `src/app/api/admin/auth/session/route.js`

- **Automated Verification (Isolated Mocks & Local Production Server):**
  - Invalid session (`user_unauthorized`): `requireAdmin()` returns `401` (**PASS**).
  - Expired / revoked session (`user_session_not_found`): `requireAdmin()` returns `401` (**PASS**).
  - Disabled account (`status: false`): `requireAdmin()` returns `403` (**PASS**).
  - Removed `"admin"` label (non-allowlisted email): `requireAdmin()` returns `403` (**PASS**).
  - Unverified allowlisted email (`emailVerification: false`): `requireAdmin()` returns `403` (**PASS**).
  - Logout (`POST /api/admin/auth/logout`) clears `a_session_<projectId>` and `_legacy` cookies (`Max-Age=0`), and subsequent `GET /api/admin/auth/session` returns `401` (**PASS**).
- **Live Appwrite Revocation:** **NOT TESTED** against live Appwrite Cloud to avoid using production administrator credentials or creating/modifying real accounts.

---

## 4. Admin API Protection Verification

- **Independent Authorization:** All 21 non-auth admin route handlers under `src/app/api/admin/` invoke `requireAdmin(request)` before any data access or mutation.
- **Unauthenticated Checks:** 10 admin `GET` endpoints and 7 admin `POST`/`PATCH`/`DELETE` endpoints tested against local `next start -p 3099` all returned `401` with `Cache-Control: private, no-store`.
- **Client Role Tampering:** Arbitrary `role`/`isAdmin` properties and `X-Admin-Role`/`X-Admin-Override` headers granted zero privileges (`401`/`allowed: false`).
- **Public APIs:** Public endpoints (`/api/enquiries`, `/api/workshops`, `/api/instagram`, `/api/settings`, `/api/health/appwrite`) expose no administrative or private customer data.

---

## 5. Regression Results

- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (38/38 pages generated)
- `node --env-file=.env.local --test tests/phase2-access-control.test.mjs`: **6/6 PASS** (`0` failed)
- Backup script syntax checks (`scripts/backup-appwrite.mjs`, `restore-appwrite.mjs`, `google-drive-auth.mjs`): **PASS**
- Phase 1 security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-Powered-By` absent) and public pages (`/`, `/products/koala-swing`, `/privacy-policy`, `/admin/login`): **PASS** (`200 OK`)

---

## 6. Remaining Risks & Recommendation

- **Remaining Risks:**
  - Live Appwrite session revocation was verified via `Account.get()` mocking and code inspection rather than against a live production admin account.
  - `/admin/*` pages use client-side `AdminShell` redirects (safe because SSR renders no sensitive data and all `/api/admin/*` routes enforce `requireAdmin()`).
- **Final Recommendation:** **PASS** — Ready for commit and production deployment upon your approval.

