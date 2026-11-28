# MotherWood Toys: Phase 2 Authentication and Authorization Security Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Baseline Commit:** `49e63ecdfe27d50bde221633e43736bc28e48cef`
**Scope:** Read-only audit of authentication, admin route protection, admin API authorization, RBAC, IDOR, session/cookie lifecycle, brute-force protection, and CSRF protections.

---

## 1. Existing Authentication Architecture

- **Identity Provider:** Appwrite Cloud Account service (`node-appwrite` on server; no custom password hashing or storage).
- **Server-Side Gatekeeper:** `requireAdmin(request)` and `isAuthorizedAdmin(user)` in `src/lib/appwrite/adminAuth.js`.
- **Supported Credentials:**
  - `HttpOnly` Appwrite session cookie (`a_session_<projectId>` or `a_session_<projectId>_legacy`)
  - `Authorization: Bearer <jwt>` (Appwrite JWT)
- **Admin Authorization Criteria (`isAuthorizedAdmin`):**
  - Account must be enabled (`user.status !== false`).
  - User must either have the `"admin"` label (`user.labels.includes("admin")`) OR have a verified email (`user.emailVerification === true`) listed in `APPWRITE_ADMIN_EMAILS`.
- **Privilege Separation:** `APPWRITE_API_KEY` is never exposed to browser bundles; `login` authenticates directly against Appwrite's `/account/sessions/email` REST endpoint so `APPWRITE_API_KEY` does not need `sessions.write` scope.

---

## 2. Login and Session Flow

1. **Login (`POST /api/admin/auth/login`):**
   - Validates `email` and `password` are non-empty strings.
   - Enforces Upstash Redis sliding-window rate limit (`admin_login`: 5 attempts / 15 min keyed by `SHA-256(clientIp:normalizedEmail)`). Fails closed (`503`) in production if Redis is unavailable.
   - Calls Appwrite `POST /account/sessions/email` (`cache: "no-store"`).
   - Extracts session secret from `Set-Cookie` / response body, verifies user via `Account.get()`, and enforces `isAuthorizedAdmin(user)`. If unauthorized, immediately deletes the Appwrite session (`deleteSession({ sessionId: "current" })`) and returns `403`.
   - Sets `a_session_<projectId>` cookie with `httpOnly: true`, `secure: process.env.NODE_ENV === "production"`, `sameSite: "lax"`, `path: "/"`, and `expires` matching Appwrite's session expiry.
2. **Session Verification (`GET /api/admin/auth/session`):**
   - Calls `requireAdmin(request)` which re-validates the session against Appwrite `Account.get()` and re-checks `isAuthorizedAdmin(user)` on every request.
3. **Logout (`POST /api/admin/auth/logout`):**
   - Calls Appwrite `deleteSession({ sessionId: "current" })` (ignoring errors if already expired/revoked) and clears both `a_session_<projectId>` and `_legacy` cookies (`maxAge: 0`).

---

## 3. Admin Route Protection (`src/app/admin/`)

| Route | Type | Auth Mechanism | Server Data Exposed in SSR? |
|---|---|---|---|
| `/admin/login` | Public | Renders `AdminLoginClient`; checks `/api/admin/auth/session` | No |
| `/admin` | Protected | Wrapped by `AdminLayout` -> `AdminShell` (`"use client"`), redirects to `/admin/login` on `!res.ok` | No (`AdminOverviewClient` only) |
| `/admin/products` | Protected | `AdminShell` client gate | No (`AdminProductsClient` only) |
| `/admin/enquiries` | Protected | `AdminShell` client gate | No (`AdminEnquiriesClient` only) |
| `/admin/workshops` | Protected | `AdminShell` client gate | No (`AdminWorkshopsClient` only) |
| `/admin/instagram` | Protected | `AdminShell` client gate | No (`AdminInstagramClient` only) |
| `/admin/settings` | Protected | `AdminShell` client gate | No (`AdminSettingsClient` only) |

**Assessment:** Admin pages rely on client-side `AdminShell` redirect rather than Next.js edge middleware, which is **safe** because all `/admin/*/page.js` files are pure client wrappers with zero server-fetched sensitive data; all actual data is fetched from `/api/admin/*` endpoints guarded by `requireAdmin()`.

---

## 4. Complete Admin API Endpoint Inventory (`src/app/api/admin/`)

Every non-auth endpoint under `src/app/api/admin/` calls `requireAdmin(request)` before performing any operation:

| Endpoint | Methods | Auth Helper | Role / Ownership Checks | Unauthorized Response |
|---|---|---|---|---|
| `/api/admin/auth/login` | `POST` | `isAuthorizedAdmin` | Rate-limited (`admin_login`), Appwrite password + admin label/email check | `401` / `403` / `429` / `503` |
| `/api/admin/auth/logout` | `POST` | Cookie session | Revokes Appwrite session and clears cookies | `200` (idempotent) |
| `/api/admin/auth/session` | `GET` | `requireAdmin` | Full Appwrite `Account.get()` + `isAuthorizedAdmin` | `401` / `403` |
| `/api/admin/overview` | `GET` | `requireAdmin` | Admin-only aggregate counts | `401` / `403` |
| `/api/admin/products` | `GET`, `POST` | `requireAdmin` | Admin-only; validated product payload | `401` / `403` |
| `/api/admin/products/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | Admin-only; `id` passed to Appwrite | `401` / `403` |
| `/api/admin/products/[id]/images` | `POST`, `DELETE` | `requireAdmin` | **GAP (P2-01):** `DELETE` ignores `params.id` and trusts client-supplied `body.fileId` | `401` / `403` |
| `/api/admin/enquiries` | `GET` | `requireAdmin` | Admin-only paginated list | `401` / `403` |
| `/api/admin/enquiries/[id]` | `GET`, `PATCH` | `requireAdmin` | Admin-only; validated status/fields | `401` / `403` |
| `/api/admin/enquiries/[id]/attachments/[fileId]` | `GET` | `requireAdmin` | Verifies `ref-*` prefix + `enquiry.referenceFileId === fileId` | `401` / `403` / `404` |
| `/api/admin/enquiries/[id]/notes` | `GET`, `POST` | `requireAdmin` | Verifies enquiry exists; derives `authorId`/`authorName` from `auth.user` | `401` / `403` / `404` |
| `/api/admin/enquiries/[id]/notes/[noteId]` | `PATCH`, `DELETE` | `requireAdmin` | Verifies `existing.enquiryId === enquiryId` | `401` / `403` / `404` |
| `/api/admin/workshops` | `GET`, `POST` | `requireAdmin` | Admin-only; validated workshop payload | `401` / `403` |
| `/api/admin/workshops/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | Admin-only | `401` / `403` |
| `/api/admin/workshops/[id]/image` | `POST` | `requireAdmin` | Admin-only; magic-byte + MIME + 5 MB validation | `401` / `403` |
| `/api/admin/workshops/[id]/registrations` | `GET` | `requireAdmin` | Admin-only; scoped by `workshopId` | `401` / `403` |
| `/api/admin/workshops/[id]/registrations/[registrationId]` | `PATCH` | `requireAdmin` | Verifies `existing.workshopId === workshopId` | `401` / `403` / `404` |
| `/api/admin/instagram` | `GET`, `POST` | `requireAdmin` | Admin-only | `401` / `403` |
| `/api/admin/instagram/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | Admin-only | `401` / `403` |
| `/api/admin/instagram/[id]/image` | `POST` | `requireAdmin` | Admin-only; image validation | `401` / `403` |
| `/api/admin/media` | `GET`, `POST` | `requireAdmin` | Admin-only; category/MIME/magic-byte validation | `401` / `403` |
| `/api/admin/media/[fileId]` | `GET`, `DELETE` | `requireAdmin` | Admin-only; `VALID_FILE_ID_REGEX` | `401` / `403` |
| `/api/admin/settings` | `GET`, `PATCH` | `requireAdmin` | Admin-only; allowlisted `SETTINGS_DEFINITIONS` keys | `401` / `403` |

---

## 5. Authorization, RBAC, and Privilege Escalation Assessment

- **RBAC Model:** Single-tier administrator model (`admin` label or verified email in `APPWRITE_ADMIN_EMAILS`). No customer account system exists; public visitors have read-only access to published catalogue/workshop/settings/instagram data and write-only submission access to `/api/enquiries` and `/api/workshops/[id]/registrations`.
- **Server-Side Trust:** `requireAdmin` never reads `localStorage`, `sessionStorage`, request body role fields, or custom role headers. Every call hits Appwrite `Account.get()` with the session secret or JWT.
- **Immediate Revocation:** Because `requireAdmin` calls `Account.get()` on every request, disabling a user (`status: false`) or removing their `admin` label / `APPWRITE_ADMIN_EMAILS` entry takes effect immediately for session cookies. *(Note: Appwrite JWTs, if used, remain valid until their short Appwrite-configured expiry, though `Account.get()` still checks `user.status` and `user.labels` live.)*

---

## 6. IDOR Assessment

- **Enquiry Attachments (`/api/admin/enquiries/[id]/attachments/[fileId]`):** Strong — validates `VALID_FILE_ID_REGEX`, `isPrivateReferenceFileId(fileId)`, and `enquiry.referenceFileId === fileId`.
- **Enquiry Notes (`/api/admin/enquiries/[id]/notes/[noteId]`):** Strong — validates `existing.enquiryId === enquiryId`.
- **Workshop Registrations (`/api/admin/workshops/[id]/registrations/[registrationId]`):** Strong — validates `existing.workshopId === workshopId`.
- **Product Images (`DELETE /api/admin/products/[id]/images`):** **Weakness Identified (P2-01)** — `removeAdminProductImage({ imageRowId, fileId })` in `src/lib/appwrite/products.js` does not verify `existing.productId === id`, and deletes the **client-supplied `body.fileId`** rather than the `fileId` stored on the `product_images` row.

---

## 7. Session, Cookie, Brute-Force, and CSRF Assessment

- **Cookies:** `httpOnly: true`, `secure: true` in production, `sameSite: "lax"`, `path: "/"`.
- **Brute-Force Protection:** `enforceRateLimit("admin_login", "${clientIp}:${normalizedEmail}")` in `src/lib/rateLimit.js` uses Upstash Redis (5 attempts / 15 min), SHA-256-hashed keys, trusted-IP extraction (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`), and fails closed (`503`) in production.
- **CSRF (P2-02):** Cookie-authenticated state-changing admin endpoints (`POST`, `PATCH`, `DELETE`) currently rely solely on `SameSite=Lax` without explicit `Origin` / `Referer` validation.
- **Response Caching (P2-03):** `/api/admin/*` JSON endpoints do not explicitly emit `Cache-Control: private, no-store`, leaving browser/back-navigation caching behavior up to default headers.

---

## 8. Audit Findings Summary

| ID | Finding | Severity | Affected File(s) |
|---|---|---|---|
| P2-01 | `DELETE /api/admin/products/[id]/images` lacks parent `productId` ownership check and trusts client-supplied `fileId` for storage deletion | **Medium** | `src/app/api/admin/products/[id]/images/route.js`, `src/lib/appwrite/products.js` |
| P2-02 | Cookie-authenticated state-changing admin routes lack explicit `Origin` / `Referer` CSRF validation | **Medium** | `src/lib/appwrite/adminAuth.js`, `src/app/api/admin/auth/logout/route.js` |
| P2-03 | Admin JSON API responses lack explicit `Cache-Control: private, no-store` headers | **Low** | `next.config.mjs` (or `/api/admin/*` headers) |
| P2-04 | Admin pages use client-side `AdminShell` redirect rather than edge middleware (safe as SSR renders no sensitive data) | **Informational** | `src/components/AdminShell.js`, `src/app/admin/layout.js` |

