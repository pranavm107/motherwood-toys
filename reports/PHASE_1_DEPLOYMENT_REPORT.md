# MotherWood Toys: Phase 1 Deployment Report

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Production URL:** `https://motherwood-toys.vercel.app`
**Final Status:** **DEPLOYED AND VERIFIED**

---

## 1. Files Committed

11 files committed in `security: complete Phase 1 security hardening`:
- `.env.example`
- `.github/workflows/backup-appwrite.yml`
- `next.config.mjs`
- `package.json`
- `package-lock.json`
- `reports/PHASE_1_FINAL_VERIFICATION.md`
- `reports/PHASE_1_REMEDIATION_REPORT.md`
- `src/app/api/admin/media/[fileId]/route.js`
- `src/app/api/admin/media/route.js`
- `src/app/api/health/appwrite/route.js`
- `src/lib/appwrite.js`

*(Confirmed `.env.local` is ignored by `.gitignore` and was never staged or committed.)*

---

## 2. Commit Hash

- **Commit:** `49e63ecdfe27d50bde221633e43736bc28e48cef` (`49e63ec`)
- **Message:** `security: complete Phase 1 security hardening`
- **Parent:** `5d339b5` (`Enable scheduled backup for Appwrite workflow`)

---

## 3. Push Result

- **Remote:** `https://github.com/pranavm107/motherwood-toys.git`
- **Result:** `5d339b5..49e63ec main -> main` (fast-forward push after clean rebase onto `origin/main`).

---

## 4. Vercel Deployment Status and URL

- **URL:** `https://motherwood-toys.vercel.app`
- **Status:** Live and serving commit `49e63ec` (confirmed via `x-vercel-id: bom1::5pkbn-1795809195861-30a94959f1f6` and live Phase 1 headers/CSP).
- **Public Route Checks:**
  - `GET /` -> `200 OK`
  - `GET /products/koala-swing` -> `200 OK`
  - `GET /privacy-policy` -> `200 OK`
  - `GET /admin/login` -> `200 OK`
- **Health Endpoint:**
  - `GET /api/health/appwrite` -> `200 OK` (`{"ok":true,"status":"connected"}`, `Cache-Control: public, max-age=0`)
- **Sensitive Path Checks:**
  - `/.env`, `/.env.local`, `/.git/HEAD`, `/package.json` -> `404 Not Found`
- **Live Browser CSP & Console Verification:**
  - Verified `/`, `/products/koala-swing`, and `/admin/login` in an isolated browser context: **0 CSP violations**, **0 JS runtime errors**, all static/font/Appwrite `/_next/image` assets loaded `200`/`304`.

---

## 5. Production Security-Header Results

Verified on `GET https://motherwood-toys.vercel.app/`:

| Header | Expected | Live Production Result | Status |
|---|---|---|---|
| `Strict-Transport-Security` | Present | `max-age=63072000; includeSubDomains; preload` | **PASS** |
| `X-Content-Type-Options` | `nosniff` | `nosniff` | **PASS** |
| `X-Frame-Options` | `DENY` | `DENY` | **PASS** |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` | **PASS** |
| `Permissions-Policy` | Present | `camera=(), microphone=(), geolocation=(), browsing-topics=()` | **PASS** |
| `Content-Security-Policy` | Present | `default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://sgp.cloud.appwrite.io https://cloud.appwrite.io; font-src 'self' data:; connect-src 'self' https://sgp.cloud.appwrite.io https://cloud.appwrite.io; upgrade-insecure-requests` | **PASS** |
| `X-Powered-By` | Absent | `null` (absent) | **PASS** |

---

## 6. Metadata Verification

Verified on `GET https://motherwood-toys.vercel.app/`:
- `og:image`: `https://motherwood-toys.vercel.app/brand/logo.png` (**PASS**)
- `twitter:image`: `https://motherwood-toys.vercel.app/brand/logo.png` (**PASS**)

---

## 7. Admin Access-Control Results

Unauthenticated requests to `https://motherwood-toys.vercel.app`:
- `GET /api/admin/auth/session` -> `401 Unauthorized` (**PASS**)
- `GET /api/admin/overview` -> `401 Unauthorized` (**PASS**)
- `GET /api/admin/media` -> `401 Unauthorized` (**PASS**)
- `GET /api/admin/media/test-id` -> `401 Unauthorized` (**PASS**)
- `GET /api/admin/enquiries/test-id/attachments/ref-test` -> `401 Unauthorized` (**PASS**)

---

## 8. Backup Workflow Status

Verified in `.github/workflows/backup-appwrite.yml`:
- Daily schedule remains enabled (`cron: "0 20 * * *"` — 20:00 UTC / 01:30 AM IST), alongside `workflow_dispatch`.
- `permissions: contents: read` (least privilege).
- `actions/checkout` pinned to `11d5960a326750d5838078e36cf38b85af677262 # v4`.
- `actions/setup-node` pinned to `49933ea5288caeca8642d1e84afbd3f7d6820020 # v4`.

---

## 9. Remaining Accepted Risks

- **6 Moderate Transitive Dependency Advisories (`glob@10.5.0`, `minimatch@9.0.9`, `rimraf@5.0.10`, `gaxios@7.1.3`, `gcp-metadata`, `googleapis-common`):**
  - Pulled in by `googleapis@178.0.0` (used only by offline/CI backup scripts, not bundled into Next.js web routes).
  - `rimraf` is not imported or invoked in `gaxios/build/`, so `glob`/`minimatch` are unreachable at runtime.
  - No non-breaking `npm audit fix` update is currently available without forcing a major `glob` upgrade.

---

## 10. Final Status

**DEPLOYED AND VERIFIED** — Phase 1 is complete. Stopping here for review before beginning Phase 2.

