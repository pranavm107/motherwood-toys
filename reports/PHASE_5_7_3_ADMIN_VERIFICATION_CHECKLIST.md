# MotherWood Toys — Production Admin Verification Checklist (P5-22)

**Target Environment:** Production (`https://motherwood-toys.vercel.app`)

**Repository Baseline:** `ecd566a54e1a2e87104782a6e38b7d9886ae9b0a` (`main`)

**Verification Status:** **Not Yet Executed** (Template ready for authorized operator execution)

> [!IMPORTANT]
> **Safety & Handling Rules**
> - Never enter, paste, or commit real admin passwords, session cookies (`a_session_<projectId>`), JWTs, or customer PII into this document.
> - Use placeholder accounts/identifiers (e.g., `<ADMIN_EMAIL>`, `<TEST_PRODUCT_ID>`) when recording evidence.
> - Execute destructive or mutation tests (product/workshop/settings edits) using clearly labeled test records and clean up or revert after verification.

---

### Execution Metadata
- **Operator:** `<OPERATOR_NAME>`
- **Execution Date (UTC / IST):** `<YYYY-MM-DD HH:MM>`
- **Deployment / Commit SHA:** `<VERCEL_DEPLOYMENT_SHA>`

---

## Verification Cases (17 Workflows)

### 1. Admin Login (Valid Credentials)
- **Test ID:** `ADM-01`
- **Preconditions:** Authorized admin account exists in Appwrite with `status: true` and either `"admin"` label or verified email in `APPWRITE_ADMIN_EMAILS`.
- **Steps:**
  1. Open `https://motherwood-toys.vercel.app/admin/login` (or submit `POST /api/admin/auth/login` from the login UI).
  2. Enter `<ADMIN_EMAIL>` and `<ADMIN_PASSWORD>` and submit.
  3. Inspect Network tab for `POST /api/admin/auth/login`.
- **Expected Result:** HTTP `200 OK`, HTTP-only session cookie `a_session_<projectId>` set, user redirected to `/admin` dashboard.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 2. Invalid Credential Handling
- **Test ID:** `ADM-02`
- **Preconditions:** Logged out.
- **Steps:**
  1. Submit `POST /api/admin/auth/login` via UI with `<ADMIN_EMAIL>` and `<INVALID_PASSWORD>` (1–2 attempts only to avoid triggering `admin_login` rate limit).
- **Expected Result:** HTTP `401 Unauthorized` with generic error message; no session cookie set; no stack trace or sensitive details exposed.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 3. Disabled / Unverified / Non-Authorized Admin Rejection
- **Test ID:** `ADM-03`
- **Preconditions:** Test Appwrite user without `"admin"` label / not in `APPWRITE_ADMIN_EMAILS` (or unverified email / disabled `status: false`).
- **Steps:**
  1. Attempt login via `/admin/login` with `<NON_ADMIN_OR_DISABLED_EMAIL>`.
- **Expected Result:** HTTP `403 Forbidden` (`isAuthorizedAdmin` rejects with `"Administrator account is disabled."` or `"Administrator privileges required."`); no admin dashboard access granted.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 4. Session Persistence and Logout
- **Test ID:** `ADM-04`
- **Preconditions:** Signed in as authorized admin (`ADM-01`).
- **Steps:**
  1. Refresh `/admin` page and verify `GET /api/admin/auth/session` returns `200 OK` (`authenticated: true, isAdmin: true`).
  2. Click **Logout** (triggers `POST /api/admin/auth/logout`).
  3. Attempt to reload `/admin` or call `GET /api/admin/auth/session`.
- **Expected Result:** Refresh preserves session; logout returns `200 OK` and clears `a_session_<projectId>` cookies (`maxAge: 0`); subsequent `GET /api/admin/auth/session` returns `401 Unauthorized`.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 5. Admin Dashboard Overview
- **Test ID:** `ADM-05`
- **Preconditions:** Authenticated admin session.
- **Steps:**
  1. Navigate to `/admin`.
  2. Inspect `GET /api/admin/overview` response and rendered summary cards.
- **Expected Result:** HTTP `200 OK` with `Cache-Control: private, no-store` and `X-Request-ID` header; dashboard metrics render accurately without console errors.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 6. Enquiry List, Filters, Sorting, and Pagination
- **Test ID:** `ADM-06`
- **Preconditions:** Authenticated admin session; enquiries exist in `motherwood_database`.
- **Steps:**
  1. Navigate to `/admin/enquiries`.
  2. Apply status filters, change sort order, and advance pagination.
  3. Inspect `GET /api/admin/enquiries` responses.
- **Expected Result:** HTTP `200 OK` with `X-Request-ID` header; filtered/sorted/paginated enquiry rows match selected criteria.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 7. Enquiry Details and Notes
- **Test ID:** `ADM-07`
- **Preconditions:** Authenticated admin session; at least one test/existing enquiry `<ENQUIRY_ID>`.
- **Steps:**
  1. Open enquiry detail view (`GET /api/admin/enquiries/<ENQUIRY_ID>`).
  2. Add an internal admin note (`POST /api/admin/enquiries/<ENQUIRY_ID>/notes`).
  3. Reload page to confirm persistence, then delete the test note if applicable (`DELETE /api/admin/enquiries/<ENQUIRY_ID>/notes/<NOTE_ID>`).
- **Expected Result:** Detail view loads; note creation and deletion succeed (`200`/`201`) and persist across reload.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 8. Private Reference Attachment Access (`ref-`)
- **Test ID:** `ADM-08`
- **Preconditions:** Authenticated admin session; enquiry `<ENQUIRY_ID>` has a `ref-*` `referenceFileId`.
- **Steps:**
  1. Open the attachment from the admin enquiry detail UI (`GET /api/admin/enquiries/<ENQUIRY_ID>/attachments/<REF_FILE_ID>`).
  2. Copy the attachment URL and open it in an **unauthenticated** incognito browser window.
- **Expected Result:** Authenticated admin receives `200 OK` with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. Unauthenticated request receives `401 Unauthorized` (file is never publicly readable).
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 9. Product Creation and Editing
- **Test ID:** `ADM-09`
- **Preconditions:** Authenticated admin session.
- **Steps:**
  1. Create a draft/unpublished test product via `/admin/products` (`POST /api/admin/products`).
  2. Edit product title/price/fields (`PATCH /api/admin/products/<PRODUCT_ID>`).
  3. Delete the temporary test product (`DELETE /api/admin/products/<PRODUCT_ID>`).
- **Expected Result:** Create, update, and delete return `2xx` with `X-Request-ID` header; changes persist in Appwrite `products` table.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 10. Product Image Upload and Deletion
- **Test ID:** `ADM-10`
- **Preconditions:** Authenticated admin session; test product `<PRODUCT_ID>` and valid JPG/PNG/WEBP image under 5 MB.
- **Steps:**
  1. Upload image to test product (`POST /api/admin/products/<PRODUCT_ID>/images`).
  2. Verify image renders from Appwrite `motherwood_media` (`prd-*` prefix) and `X-Request-ID` header is present.
  3. Remove/delete the test image and clean up test product.
- **Expected Result:** Upload succeeds (`200`/`201`); image loads cleanly; deletion removes the media reference/file.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 11. Workshop Management and Registrations
- **Test ID:** `ADM-11`
- **Preconditions:** Authenticated admin session.
- **Steps:**
  1. Open `/admin/workshops` (`GET /api/admin/workshops`).
  2. View workshop details and registrations list (`GET /api/admin/workshops/<WORKSHOP_ID>/registrations`).
  3. Verify workshop status/registration view loads without errors and includes `X-Request-ID`.
- **Expected Result:** HTTP `200 OK`; workshops and registration records render accurately.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 12. Instagram Post Management
- **Test ID:** `ADM-12`
- **Preconditions:** Authenticated admin session.
- **Steps:**
  1. Open `/admin/instagram` (`GET /api/admin/instagram`).
  2. Verify existing posts and media thumbnails load; optionally test create/edit/delete on a temporary unpublished/test entry if safe.
- **Expected Result:** HTTP `200 OK` with `X-Request-ID` header; Instagram post list renders without errors.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 13. Settings Management
- **Test ID:** `ADM-13`
- **Preconditions:** Authenticated admin session.
- **Steps:**
  1. Open `/admin/settings` (`GET /api/admin/settings`).
  2. Confirm current `site_settings` values load with `X-Request-ID` header.
  3. *(Optional)* Toggle a non-disruptive setting and restore original value immediately.
- **Expected Result:** HTTP `200 OK`; settings load and persist accurately without exposing secrets.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 14. Unauthorized API Access
- **Test ID:** `ADM-14`
- **Preconditions:** Unauthenticated client (no session cookie, no `Authorization` header).
- **Steps:**
  1. Send `GET https://motherwood-toys.vercel.app/api/admin/overview` and `GET https://motherwood-toys.vercel.app/api/admin/enquiries` without cookies/auth.
- **Expected Result:** HTTP `401 Unauthorized` (`{"ok":false,"error":"Authentication required."}`); zero data leaked; `X-Request-ID` header present.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 15. CSRF Rejection (Cross-Origin Unsafe Method)
- **Test ID:** `ADM-15`
- **Preconditions:** Valid admin session cookie (`a_session_<projectId>`).
- **Steps:**
  1. Send a cookie-authenticated `POST` or `PATCH` request to `/api/admin/settings` (or `/api/admin/auth/logout`) with header `Origin: https://evil.example` (or without `Origin`/`Referer`).
- **Expected Result:** HTTP `403 Forbidden` (`Cross-origin request blocked.`); no state mutation occurs.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 16. Rate-Limit Behavior
- **Test ID:** `ADM-16`
- **Preconditions:** Production Upstash Redis active; test from a non-critical test IP/email so real admin access is not locked out.
- **Steps:**
  1. Submit `6` consecutive invalid login attempts to `POST /api/admin/auth/login` using a dummy email `<RATELIMIT_TEST_EMAIL>` within 15 minutes (policy: `5` per `15 m`).
- **Expected Result:** Attempts 1–5 return `401`; attempt 6 returns HTTP `429 Too Many Requests` with `Retry-After` header and `"Too many login attempts. Please wait before trying again."`.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`

### 17. Request ID Visibility in Response Headers and Structured Logs
- **Test ID:** `ADM-17`
- **Preconditions:** Authenticated admin session and access to Vercel Runtime Logs.
- **Steps:**
  1. Call `GET /api/admin/overview` and record the `X-Request-ID` response header value (12 hex chars).
  2. Trigger a controlled 4xx/error or inspect Vercel Runtime Logs for the timestamp of that request.
- **Expected Result:** Response includes `X-Request-ID: <12_HEX_CHARS>`; any structured JSON log emitted during that request contains matching `"requestId":"<12_HEX_CHARS>"` with zero plaintext secrets or customer PII.
- **Actual Result:** `<PENDING_EXECUTION>`
- **Status:** `Not Tested` *(Pass / Fail / Not Tested)*
- **Evidence / Screenshot Reference:** `<SCREENSHOT_OR_LOG_REF>`
