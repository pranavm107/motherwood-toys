# MotherWood Toys — Phase 5.5 Controlled Production Release Report

**Project:** MotherWood Toys  
**Release Scope:** Phase 5.5 (Stages 5.5.2, 5.5.3, 5.5.4, and 5.5.5)  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**GitHub Remote:** `https://github.com/pranavm107/motherwood-toys.git`  
**Production URL:** https://motherwood-toys.vercel.app  
**Previous Production Baseline SHA:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b`  
**Release Commit SHA:** `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`  
**Deployment Date:** 29 November 2026  
**Deployment Status:** **Ready / Verified** *(non-destructive production smoke tests passed; live authenticated admin login & live outage/backup execution not performed per release restrictions)*

---

## 1. Release Scope & Exact Files Committed (25 Files)

Commit `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51` (`security: complete Phase 5.5 reliability and logging hardening`, `+2990 / -581`):

- **Modified (16):**
  - `scripts/backup-appwrite.mjs`
  - `scripts/google-drive-auth.mjs`
  - `scripts/restore-appwrite.mjs`
  - `src/app/api/admin/auth/login/route.js`
  - `src/app/api/health/appwrite/route.js`
  - `src/components/AdminLoginClient.js`
  - `src/lib/appwrite/adminAuth.js`
  - `src/lib/appwrite/cachedPublic.js`
  - `src/lib/appwrite/enquiries.js`
  - `src/lib/appwrite/enquiryNotes.js`
  - `src/lib/appwrite/instagram.js`
  - `src/lib/appwrite/products.js`
  - `src/lib/appwrite/storage.js`
  - `src/lib/appwrite/workshops.js`
  - `src/lib/backup/googleDrive.mjs`
  - `src/lib/rateLimit.js`
- **Created (9):**
  - `src/lib/logger.js`
  - `src/lib/adminLoginClient.js`
  - `src/lib/appwrite/adminLogin.js`
  - `src/lib/appwrite/health.js`
  - `src/lib/appwrite/readTimeout.js`
  - `tests/phase5-5-login-resilience.test.mjs`
  - `tests/phase5-5-appwrite-resilience.test.mjs`
  - `tests/phase5-5-google-drive-resilience.test.mjs`
  - `tests/phase5-5-structured-logging.test.mjs`

---

## 2. Pre-Commit Validation & GitHub Push Verification

- **`git diff --cached --check`:** Passed (0 whitespace/conflict issues).
- **`npm run lint`:** Passed (`eslint`, 0 errors, 0 warnings).
- **`npm run build`:** Passed (`Next.js 16.4.6 (Turbopack)`, 38/38 static/partial-prerendered pages generated).
- **Test Suites (`node --env-file=.env.local --test`):** **60 passed, 0 failed, 0 skipped** (`3032.11ms`) across all 8 suites.
- **GitHub Push:** Pushed cleanly (`14e7a1e..4e8cc0c  main -> main`); `git ls-remote origin refs/heads/main` confirmed `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`.

---

## 3. Vercel Production Smoke-Test Results (`https://motherwood-toys.vercel.app`)

| Check | Target | HTTP Status | Verification Notes |
|---|---|---:|---|
| 1. Homepage | `/` | `200` | `x-vercel-id: bom1::tgfk8-1795896182761-6c95b591bee3`; HSTS, CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` present; `X-Powered-By` absent; no error markers |
| 2. Product detail page | `/products/koala-swing` | `200` | `x-vercel-id: bom1::xj8wx-1795896184366-0bd43753cc30`; security headers present; no error markers |
| 3. Public product API | N/A (SSR/cached) | — | Public products are served via Server Components (`/`, `/products/[slug]`) rather than a separate `/api/products` route |
| 4. Workshops API | `/api/workshops` | `200` | `Access-Control-Allow-Origin` absent for `https://evil.example`; no `ref-`, `APPWRITE_API_KEY`, or private enquiry data |
| 5. Instagram API | `/api/instagram` | `200` | No `ref-`, `APPWRITE_API_KEY`, or private enquiry data |
| 6. Settings API | `/api/settings` | `200` | No `ref-`, `APPWRITE_API_KEY`, or private enquiry data |
| 7. Appwrite health endpoint | `/api/health/appwrite` | `200` | `{"ok":true,"status":"connected"}`; `Access-Control-Allow-Origin` absent |
| 8–9. Unauthenticated admin APIs & `Cache-Control` | `/api/admin/enquiries`, `/api/admin/workshops`, `/api/admin/products`, `/api/admin/overview`, `/api/admin/media/ref-...`, `/api/admin/enquiries/nonexistent/attachments/ref-...` | `401` | All 6 returned `401`, `Cache-Control: private, no-store`, `Access-Control-Allow-Origin` absent, `X-Powered-By` absent |
| 14. Admin login page | `/admin/login` | `200` | `x-vercel-id: bom1::vxh6x-1795896185126-c2a5851c1f64`; renders cleanly with security headers and no error markers |

---

## 4. Untested Production Checks & Accepted Limitations

- **Untested in Production (per safety restrictions):** Credential-based admin login, live Appwrite/Drive outage injection, and live Google Drive backup/restore execution.
- **Accepted Limitations:** `node-appwrite@32.3.0` (`withReadTimeout`) and `oauth2Client.getAccessToken()` (`Promise.race`) bound caller waiting rather than cancelling underlying sockets on stall.

---

## 5. Configuration & Rollback Reference

- **Configuration Confirmation:** Backup schedules (`0 20 * * *`), daily/monthly retention settings (`30` / `12`), AES-256-GCM encryption format, `BACKUP_ENCRYPTION_KEY`, `.env.local`, and production environment variables were **not** modified.
- **Rollback Reference:**
  - Previous baseline SHA: `14e7a1e77007a5b273e2a33ff1216f60bf484e9b`
  - Current release SHA: `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`
  - Rollback command (requires owner confirmation): `git revert 4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51 && git push origin main`

