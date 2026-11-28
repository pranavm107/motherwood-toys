# MotherWood Toys: Phase 3 API and Application Security Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Complete read-only audit of all public and admin APIs (`src/app/api/**`), input validation, XSS, Appwrite query safety, file uploads, private data protection, CORS, CSRF/headers regression, error handling, and public abuse protection.

---

## 1. Complete API Endpoint Inventory

### Public Endpoints
| Endpoint | Methods | Auth | Rate Limit | Input Validation | Cache / Exposure |
|---|---|---|---|---|---|
| `/api/enquiries` | `POST` | Public | `enquiries` (5/15m), `enquiry_uploads` (5/15m), `dedupe` (60s) | `name`, `phone`, `email`, `message`, `referenceFile` | Returns only `{ id, status, enquiryType, hasReferenceImage }` |
| `/api/workshops` | `GET` | Public | None | None | Published workshops only; no registrant PII |
| `/api/workshops/[id]` | `GET` | Public | None | Slug lookup | Published workshop only; no registrant PII |
| `/api/workshops/[id]/registrations` | `POST` | Public | `workshop_registrations` (5/15m), `dedupe` (60s) | `VALID_ID_REGEX`, `name`, `phone`, `email`, `participants` (1..20) | Atomic seat reservation; returns registration summary |
| `/api/instagram` | `GET` | Public | None | None | Published Instagram posts only (`limit(24)`) |
| `/api/settings` | `GET` | Public | None | `SETTINGS_DEFINITIONS` `public: true` filter | Public site settings only |
| `/api/health/appwrite` | `GET` | Public | 15s healthy / 5s error TTL cache | None | `{ ok, status }` only; generic `503` on error |

### Administrative Endpoints
All 21 non-auth endpoints under `/api/admin/**` enforce `requireAdmin(request)` (Appwrite session/JWT + active status + `admin` label or verified `APPWRITE_ADMIN_EMAILS` + `verifyAdminCsrfOrigin` for cookie-authenticated unsafe methods) and emit `Cache-Control: private, no-store`:
- `/api/admin/auth/login` (`POST`), `/api/admin/auth/logout` (`POST`), `/api/admin/auth/session` (`GET`)
- `/api/admin/overview` (`GET`)
- `/api/admin/products` (`GET`, `POST`), `/api/admin/products/[id]` (`GET`, `PATCH`, `DELETE`), `/api/admin/products/[id]/images` (`POST`, `DELETE`)
- `/api/admin/enquiries` (`GET`), `/api/admin/enquiries/[id]` (`GET`, `PATCH`), `/api/admin/enquiries/[id]/attachments/[fileId]` (`GET`), `/api/admin/enquiries/[id]/notes` (`GET`, `POST`), `/api/admin/enquiries/[id]/notes/[noteId]` (`PATCH`, `DELETE`)
- `/api/admin/workshops` (`GET`, `POST`), `/api/admin/workshops/[id]` (`GET`, `PATCH`, `DELETE`), `/api/admin/workshops/[id]/image` (`POST`), `/api/admin/workshops/[id]/registrations` (`GET`), `/api/admin/workshops/[id]/registrations/[registrationId]` (`PATCH`)
- `/api/admin/instagram` (`GET`, `POST`), `/api/admin/instagram/[id]` (`GET`, `PATCH`, `DELETE`), `/api/admin/instagram/[id]/image` (`POST`)
- `/api/admin/media` (`GET`, `POST`), `/api/admin/media/[fileId]` (`GET`, `DELETE`)
- `/api/admin/settings` (`GET`, `PATCH`)

---

## 2. Security Assessment by Domain

### Input Validation (Phase B)
- **Strengths:** Required fields, enum values (`ENQUIRY_STATUSES`, `REGISTRATION_STATUSES`, `ALLOWED_CONTENT_TYPES`), numeric bounds (`numberOfParticipants` 1..20), and allowlisted `SETTINGS_DEFINITIONS` keys are validated server-side.
- **Gaps Identified:**
  - **P3-01 (Medium):** Public JSON endpoints (`POST /api/enquiries`, `POST /api/workshops/[id]/registrations`) do not enforce an explicit JSON body size limit before parsing, `createPublicEnquiry()` lacks a maximum length check on `email` (`<= 254` chars) and `message` (`<= 2000` chars), and several `POST`/`PATCH` routes accept `Array.isArray(body)` because `typeof [] === "object"`.

### XSS & URL Safety (Phase C)
- **Strengths:** Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, or `new Function` in `src/`. React auto-escapes all rendered text. `isValidSafeExternalUrl`, `isValidCtaUrl`, and `validateInstagramUrl` reject `javascript:`, `data:`, and `http:` (except localhost in dev) URL schemes.

### Appwrite Database & Query Safety (Phase D)
- **Strengths:** All queries use `node-appwrite` `Query.*` builders with parameterized values and bounded `Query.limit()` (max 50–100). Public queries explicitly filter `Query.equal("published", true)`. No mass-assignment vulnerabilities; payload builders explicitly pick allowed fields.
- **Minor Gap (P3-02 — Low):** `search` query strings in admin list endpoints are not length-capped, and non-finite `page` values (`Infinity`) are not clamped.

### File Upload Security (Phase E)
- **Strengths:** Centralized in `src/lib/appwrite/storage.js` (`uploadMediaFile`): 5 MB max size, MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), extension-to-MIME agreement, magic-byte signature verification (rejects SVG/HTML/executables), `crypto.randomBytes(12)` file IDs, sanitized filenames, and empty permissions (`[]`) for `ref-*` private customer uploads.

### Private Customer Data Protection (Phase F)
- **Strengths:** `ref-*` files have no public Appwrite permissions, `getPublicMediaUrl()` returns `null` for `ref-*`, `GET /api/admin/enquiries/[id]/attachments/[fileId]` verifies `enquiry.referenceFileId === fileId` and sets `Cache-Control: private, no-store` + `X-Content-Type-Options: nosniff`, and `enquiry_notes` is never queried by public endpoints.

### CORS, CSRF & Security Headers (Phases G & H)
- **Strengths:** Zero `Access-Control-Allow-Origin: *` headers. Same-origin API model. Phase 1 security headers + CSP and Phase 2 `verifyAdminCsrfOrigin()` + `Cache-Control: private, no-store` on `/api/admin/:path*` remain intact.

### Error Handling & Public Rate Limiting (Phases I & J)
- **Gaps Identified (P3-03 — Low):** Several admin mutation routes (`admin/enquiries/[id]`, `admin/products`, `admin/products/[id]`, `admin/workshops`, `admin/workshops/[id]`, `admin/instagram`) can return `error?.message` on `500` responses instead of a generic error string.
- **Rate Limiting:** Upstash Redis sliding-window rate limiting + 60s duplicate submission guard + trusted-IP extraction are enforced on `/api/enquiries` and `/api/workshops/[id]/registrations`, failing closed (`503`) in production.

---

## 3. Audit Findings Register

| ID | Finding | Severity | Affected Files |
|---|---|---|---|
| P3-01 | Missing JSON payload size limit on public write routes, missing `email`/`message` max-length enforcement in `createPublicEnquiry()`, and `Array.isArray(body)` accepted as `object` | **Medium** | `src/lib/requestValidation.js` (new helper), `src/app/api/enquiries/route.js`, `src/app/api/workshops/[id]/registrations/route.js`, `src/lib/appwrite/enquiries.js`, admin `POST`/`PATCH` routes |
| P3-02 | Unbounded `search` string length and `Infinity` `page` handling in admin list helpers | **Low** | `src/lib/appwrite/enquiries.js`, `src/lib/appwrite/products.js`, `src/lib/appwrite/workshops.js`, `src/lib/appwrite/instagram.js` |
| P3-03 | `500` error responses in several admin routes can surface raw `error?.message` | **Low** | `src/app/api/admin/enquiries/[id]/route.js`, `src/app/api/admin/products/route.js`, `src/app/api/admin/products/[id]/route.js`, `src/app/api/admin/workshops/route.js`, `src/app/api/admin/workshops/[id]/route.js`, `src/app/api/admin/instagram/route.js` |

