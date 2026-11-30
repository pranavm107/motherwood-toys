# Phase 8.1: Security Remediation Plan

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Audit Reference:** [PHASE_8_1_SECURITY_AUDIT.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_8/PHASE_8_1_SECURITY_AUDIT.md)  
**Status:** Proposed — Awaiting User Approval (No changes applied)

---

## 1. Prioritized Remediation Roadmap

### Priority 1 (P1 — Medium Severity: Dependencies & Endpoint Hardening)

1. **Update Vulnerable Transitive Dependencies (`F-02`)**
   - **Action:** Run `npm audit fix` to resolve the 6 moderate-severity transitive vulnerabilities (`glob`, `minimatch`, `rimraf`, `gaxios`, `gcp-metadata`, `googleapis-common`) in `package-lock.json`.
   - **Verification:** Run `npm audit` (expect 0 vulnerabilities) and run the existing backup/restore test suite (`tests/phase5-7-1-*.test.mjs`, `tests/phase5-5-google-drive-resilience.test.mjs`).

2. **Harden `/api/admin/media/[fileId]` Input Validation & Response Headers (`F-03`)**
   - **Target:** `src/app/api/admin/media/[fileId]/route.js`
   - **Action:**
     - Validate `fileId` against `VALID_ID_REGEX` (`/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/`) on both `GET` and `DELETE`, returning `400` on invalid IDs.
     - Add `Content-Disposition: inline` (and fallback to `attachment` if `metadata.mimeType` is not in the allowed raster image MIME list) on `GET` responses.
   - **Verification:** Add/run unit tests for malformed `fileId` rejection and response headers.

3. **Evaluate Nonce-Based Content Security Policy (`F-01`)**
   - **Target:** `next.config.mjs` (and Next.js `proxy.js` / `middleware.js` if adopting dynamic nonces)
   - **Action:** Assess migrating `script-src 'self' 'unsafe-inline'` to a per-request nonce-based CSP, or document accepted residual risk if static caching (`cacheComponents: true`) prevents per-request nonces on public pages.
   - **Verification:** Full production build (`npm run build`) and browser console verification on public and `/admin` routes to confirm zero CSP violations.

---

### Priority 2 (P2 — Low Severity: Defense-in-Depth & Documentation)

4. **Add CSRF Origin Check & Bounded JSON Parsing to Admin Login (`F-04`)**
   - **Target:** `src/app/api/admin/auth/login/route.js` and `src/lib/appwrite/adminLogin.js`
   - **Action:**
     - Call `verifyAdminCsrfOrigin(request)` at the start of `POST /api/admin/auth/login`.
     - Replace `request.json().catch(() => null)` in `handleAdminLogin` with `parseJsonBody(request, { maxBytes: 32 * 1024 })`.
   - **Verification:** Re-run `tests/phase5-5-login-resilience.test.mjs` and add test cases for cross-origin login rejection and oversized payload `413` response.

5. **Add `Content-Disposition` Header to Enquiry Attachment Downloads (`F-06`)**
   - **Target:** `src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js`
   - **Action:** Set `Content-Disposition: inline` for verified raster image MIME types (`image/jpeg`, `image/png`, `image/webp`) and `attachment` otherwise.
   - **Verification:** Unit test verifying `Content-Disposition` and `X-Content-Type-Options: nosniff`.

6. **Add Server-Side Gate for `/admin/*` UI Routes (`F-05`)**
   - **Target:** `src/proxy.js` (or `src/app/admin/layout.js` Server Component check)
   - **Action:** Check for the presence of the `a_session_<projectId>` cookie on `/admin/:path*` (excluding `/admin/login`) and redirect unauthenticated requests server-side to `/admin/login` while keeping `AdminShell` and `requireAdmin()` intact.
   - **Verification:** Verify unauthenticated `GET /admin` returns a redirect to `/admin/login` and authenticated admin sessions load normally.

7. **Sync `.env.example` Documentation (`F-07`)**
   - **Target:** `.env.example`
   - **Action:** Document `APPWRITE_SCHEMA_INSPECTION_KEY=` and `VERCEL_AUTOMATION_BYPASS_SECRET=` with empty values and comments explaining their offline/load-test-only usage.
   - **Verification:** Diff `.env.example` against keys in `.env.local` (names only).

---

### Priority 3 (P3 — Operational Hygiene & External Verification)

8. **Clean Up & Commit Hygiene (`F-10`)**
   - **Action:** Keep `.gitignore` update (`.env.staging-restore`), review untracked files (`reports/production-schema-export.json`, `load-tests/`), and ensure no sensitive local artifacts are staged in future commits.

---

## 2. Manual Verification Checklist (Cloud & Infrastructure)

Because this audit was strictly local and read-only, the following external controls should be manually verified by the repository owner prior to final Phase 8 sign-off:

- [ ] **Vercel Production Environment:** Confirm `NODE_ENV=production`, `NEXT_PUBLIC_SITE_URL` is set to the `https://` production domain, `TRUST_PROXY_FORWARDED_FOR=false`, and `UPSTASH_REDIS_REST_*` / `APPWRITE_API_KEY` are scoped to Production only where appropriate.
- [ ] **Appwrite Cloud Console:** Confirm `APPWRITE_API_KEY` has minimum required scopes (no unnecessary `sessions.write` or project-admin scopes), `APPWRITE_ADMIN_EMAILS` matches verified admin accounts, and `motherwood_media` bucket permissions do not grant public read to `ref-*` files.
- [ ] **GitHub Actions Secrets:** Confirm all secrets in `.github/workflows/backup-appwrite.yml` are populated, `BACKUP_ENCRYPTION_KEY` is backed up securely offline, and Google OAuth refresh token has `drive.file` (least-privilege) scope.
- [ ] **Live Production Smoke Check:** Verify `https://<production-domain>/.env.local`, `/.git/config`, and `/_next/static/.../*.map` return `404`, and confirm all security headers from `next.config.mjs` are present on live responses.

