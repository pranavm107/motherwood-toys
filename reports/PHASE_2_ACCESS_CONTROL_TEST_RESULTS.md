# MotherWood Toys: Phase 2 Access Control Test Results

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Test Suite:** `tests/phase2-access-control.test.mjs`
**Execution Command:** `node --env-file=.env.local --test tests/phase2-access-control.test.mjs`

---

## 1. Access-Control Test Matrix

| Test Case | Test Method | Expected Result | Actual Result | Status | Evidence |
|---|---|---|---|---|---|
| Unauthenticated admin page access (`/admin/*`) | Code inspection of `src/app/admin/*/page.js` & `AdminShell.js` | Client redirect to `/admin/login`; zero sensitive SSR data | `AdminShell` redirects on `!res.ok`; pages render client shells only | **PASS** | `src/components/AdminShell.js`, `src/app/admin/*/page.js` |
| Unauthenticated admin API GET requests (10 endpoints) | Integration `fetch` against `next start -p 3099` | HTTP `401` + `Cache-Control: private, no-store` | All 10 returned `401` with `private, no-store` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Unauthenticated admin mutations (`POST`/`PATCH`/`DELETE`) | Integration `fetch` against `next start -p 3099` | HTTP `401` | All 7 mutations returned `401` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Authenticated non-admin admin API request | Unit test on `isAuthorizedAdmin()` with regular user | `allowed: false` (`403` in `requireAdmin`) | `allowed: false` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Disabled admin account (`status: false`) | Unit test on `isAuthorizedAdmin()` | `allowed: false` | `allowed: false` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Unverified allowlisted email (`emailVerification: false`) | Unit test on `isAuthorizedAdmin()` | `allowed: false` | `allowed: false` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Modified role in user object / request headers | Unit test (`role: "admin"`, `isAdmin: true`) + Integration (`X-Admin-Role: admin`, `X-Admin-Override: true`) | No privilege escalation (`allowed: false` / `401`) | Rejected (`false` / `401`) | **PASS** | `tests/phase2-access-control.test.mjs` |
| Invalid / forged session cookie | Integration `fetch` with `a_session_<id>=forged-invalid-session-secret` | HTTP `401` | HTTP `401` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Cross-origin CSRF on unsafe admin methods | Unit tests on `verifyAdminCsrfOrigin()` + Integration `POST /api/admin/auth/logout` with `Origin: https://evil.example` | HTTP `403` | HTTP `403` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Same-origin logout + cookie clearing | Integration `POST /api/admin/auth/logout` with `Origin: http://127.0.0.1:3099` | HTTP `200` with `Max-Age=0` | `200` + `Max-Age=0` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Repeated failed login attempts (rate limit) | `enforceRateLimit("admin_login", ...)` with isolated test key | First 5 allowed, 6th blocked | 5 allowed, 6th `allowed: false` | **PASS** | `tests/phase2-access-control.test.mjs` |
| Cross-enquiry attachment / note IDOR | Code audit of `attachments/[fileId]/route.js` & `enquiryNotes.js` | `404` when parent ID mismatches | Enforced (`enquiry.referenceFileId === fileId`, `existing.enquiryId === enquiryId`) | **PASS (Audit)** | Verified in source; live DB mutation avoided |
| Cross-product image deletion IDOR | Code audit + remediation of `removeAdminProductImage()` | `404` on `productId` mismatch; ignores client `fileId` | Enforced in `src/lib/appwrite/products.js` | **PASS (Audit)** | Verified in source; live DB mutation avoided |
| Live expired/revoked Appwrite session reuse | — | HTTP `401` | Not executed against live Appwrite to avoid using real admin credentials or creating test accounts | **NOT TESTED** | Protected by `Account.get()` in `requireAdmin()` |

---

## 2. Regression & Build Checks

- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (38/38 pages generated)
- Backup scripts (`node --check scripts/backup-appwrite.mjs`, `restore-appwrite.mjs`, `google-drive-auth.mjs`): **PASS**
- Public regression (`/` , `/products/koala-swing`, `/privacy-policy`, `/admin/login` on local `next start -p 3099`): **PASS** (`200 OK`, Phase 1 security headers intact)

---

## 3. Temporary Test Data Cleanup Confirmation

- No Appwrite database rows, storage files, or user accounts were created or modified.
- Rate-limit test used an isolated ephemeral key (`test-ip:test-user-<timestamp>@example.com`) with a 15-minute TTL in Upstash Redis; no real administrator IP or email was affected.

