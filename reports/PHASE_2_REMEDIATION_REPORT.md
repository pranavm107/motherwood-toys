# MotherWood Toys: Phase 2 Remediation Report

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Reference Audit:** `reports/PHASE_2_AUTHENTICATION_AUDIT.md`

---

## 1. Remediated Findings

| ID | Finding | Severity | Root Cause | Files Modified | Remediation Implemented |
|---|---|---|---|---|---|
| P2-01 | Cross-product IDOR and client-controlled `fileId` deletion on `DELETE /api/admin/products/[id]/images` | **Medium** | `DELETE` handler ignored `params.id` and passed client-supplied `body.fileId` directly to `removeAdminProductImage()`. `removeAdminProductImage()` did not verify `existing.productId === productId` and deleted the client-supplied `fileId` instead of `existing.fileId`. | `src/lib/appwrite/products.js`, `src/app/api/admin/products/[id]/images/route.js` | `removeAdminProductImage({ productId, imageRowId })` now fetches the `product_images` row first, verifies `existing.productId === productId` (throwing `404` on mismatch), deletes the row, and deletes `existing.fileId` from storage. |
| P2-02 | Missing explicit `Origin` / `Referer` CSRF validation on cookie-authenticated state-changing admin routes | **Medium** | State-changing `/api/admin/*` routes relied solely on `SameSite=Lax` cookies without server-side `Origin`/`Referer` verification. | `src/lib/appwrite/adminAuth.js`, `src/app/api/admin/auth/logout/route.js` | Added `verifyAdminCsrfOrigin(request)` in `adminAuth.js`, enforced for cookie-authenticated unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) in `requireAdmin()` and `POST /api/admin/auth/logout` (blocks mismatched `Origin`, `"null"` origin, and mismatched `Referer` with `403`). |
| P2-03 | Admin JSON API responses lacked explicit `Cache-Control: private, no-store` headers | **Low** | Only media download routes set `Cache-Control: private, no-store`; other `/api/admin/*` routes relied on default headers. | `next.config.mjs` | Added `Cache-Control: private, no-store` header rule for `/api/admin/:path*` in `next.config.mjs`. |

---

## 2. Residual Risks & Accepted Limitations

- **P2-04 (Informational — Client-Side Admin Page Gate):** `/admin/*` pages use `AdminShell` (`"use client"`) to redirect unauthenticated users to `/admin/login` rather than an edge `middleware.js`. No sensitive data is rendered in `/admin/*` SSR HTML, and all data endpoints under `/api/admin/*` independently enforce `requireAdmin()`.
- **Appwrite JWT Expiry:** If `Authorization: Bearer <jwt>` is used instead of session cookies, Appwrite JWTs remain cryptographically valid until their short Appwrite-configured expiry, though `requireAdmin()` still checks `user.status` and `user.labels` live via `Account.get()`.
- **CSRF Header Absence:** Non-browser clients (e.g., `curl` or automated tests) that omit both `Origin` and `Referer` are permitted when using valid cookies; all browser cross-origin requests and sandboxed iframes (`Origin: null`) are blocked with `403`.

---

## 3. Manual Actions Required

- **Deployment:** Commit and deploy the Phase 2 changes (not pushed/deployed automatically per Phase 2 restrictions).
- **No Appwrite Schema / Dashboard Changes Required:** All Phase 2 remediations are self-contained in application code and configuration.

