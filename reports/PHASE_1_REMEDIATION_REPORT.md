# Phase 1 Remediation Report: Security Hardening

**Project:** MotherWood Toys
**Reference Audit:** `reports/PHASE_1_SECURITY_AUDIT.md`
**Date:** 2026-11-28
**Scope:** Remediation of all 12 findings from Phase 1 without modifying `.env.local`, rotating credentials, altering Appwrite schemas, pushing commits, or deploying automatically.

---

## 1. Findings Remediation Status

| ID | Finding | Severity | Status | Summary of Action Taken |
|---|---|---|---|---|
| P1-01 | Missing HTTP security headers | Medium | **Remediated** | Added `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` via `headers()` in `next.config.mjs` |
| P1-02 | 6 moderate vulnerabilities in `glob` / `minimatch` | Medium | **Partially Remediated / Accepted Risk** | Ran `npm audit fix` (no breaking major upgrades). Remaining 6 moderate advisories are transitive under `googleapis` -> `googleapis-common`/`gcp-metadata` -> `gaxios` -> `rimraf@5.0.10` -> `glob@10.5.0` (backup CLI only; not in Next.js web runtime) |
| P1-03 | `X-Powered-By: Next.js` header exposed | Medium | **Remediated** | Set `poweredByHeader: false` in `next.config.mjs` |
| P1-04 | Unauthenticated `/api/health/appwrite` triggers live DB query per request | Low | **Remediated** | Added in-memory TTL cache (15s healthy / 5s error), `Cache-Control` headers, and generic `503` error response without leaking Appwrite error codes |
| P1-05 | Unused dependency `@supabase/supabase-js` | Low | **Remediated** | Removed `@supabase/supabase-js` from `package.json` and regenerated `package-lock.json` |
| P1-06 | `googleapis` listed under `devDependencies` | Low | **Remediated** | Moved `googleapis` (`^178.0.0`) from `devDependencies` to `dependencies` in `package.json` |
| P1-07 | Hardcoded `APPWRITE_PROJECT_ID` in `src/lib/appwrite.js` | Low | **Remediated** | Replaced hardcoded project ID/endpoint with `appwriteClientConfig` and `validateClientConfig()` from `src/lib/appwrite/config.js` |
| P1-08 | Missing `nosniff` on `/api/admin/media/[fileId]` and raw `error.message` on `/api/admin/media` 500s | Low | **Remediated** | Added `X-Content-Type-Options: nosniff` to `GET /api/admin/media/[fileId]` and sanitized non-validation errors in `GET`/`POST /api/admin/media` |
| P1-09 | Mutable `@v4` tags in GitHub Actions | Low | **Remediated** | Pinned `actions/checkout` and `actions/setup-node` to verified full commit SHAs in `.github/workflows/backup-appwrite.yml` |
| P1-10 | `NEXT_PUBLIC_SITE_URL` missing from `.env.local` | Informational | **Documented / Dashboard Action** | Documented production requirement in `.env.example`; `.env.local` left untouched per restrictions. Verify in Vercel Production settings |
| P1-11 | `APPWRITE_ENQUIRY_NOTES_TABLE_ID` missing from `.env.example` | Informational | **Remediated** | Added `APPWRITE_ENQUIRY_NOTES_TABLE_ID=enquiry_notes` to `.env.example` |
| P1-12 | `experimental.agentFeedback: true` enabled in `next.config.mjs` | Informational | **Remediated** | Removed `experimental.agentFeedback` from `next.config.mjs` |

---

## 2. Files Modified

- `next.config.mjs`
- `package.json`
- `package-lock.json`
- `src/lib/appwrite.js`
- `src/app/api/health/appwrite/route.js`
- `src/app/api/admin/media/[fileId]/route.js`
- `src/app/api/admin/media/route.js`
- `.github/workflows/backup-appwrite.yml`
- `.env.example`

---

## 3. Dependency Changes

- **Removed:** `@supabase/supabase-js` (`^2.109.0`) after confirming 0 references in `src/` and `scripts/`.
- **Moved:** `googleapis` (`^178.0.0`) from `devDependencies` to `dependencies`.
- **Lockfile:** Updated `package-lock.json` via `npm install` (removed 13 unused packages; 467 packages audited) and ran `npm audit fix`.

### `npm audit` Results
- **Critical:** 0
- **High:** 0
- **Moderate:** 6 (`glob` `9.0.0 - 14.0.1` via `GHSA-3g3m-2fjr-6pw4`, `minimatch` `7.0.0 - 11.0.0` via `GHSA-g3hv-75wg-m249`)
- **Low:** 0
- **Note:** `npm audit fix` without `--force` does not upgrade `glob@10.5.0` because `rimraf@5.0.10` (a transitive dependency of `googleapis` -> `googleapis-common` / `gcp-metadata` -> `gaxios@7.1.3`) constrains `glob@^10.3.7`. `googleapis` is only executed by offline/CI backup scripts and is not bundled into the Next.js web application.

---

## 4. Security Header Configuration

Configured in `next.config.mjs` for `/(.*)` with `poweredByHeader: false`:

- `Strict-Transport-Security`: `max-age=63072000; includeSubDomains; preload`
- `X-Content-Type-Options`: `nosniff`
- `X-Frame-Options`: `DENY`
- `Referrer-Policy`: `strict-origin-when-cross-origin`
- `Permissions-Policy`: `camera=(), microphone=(), geolocation=(), browsing-topics=()`
- `Content-Security-Policy`:
  ```text
  default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://sgp.cloud.appwrite.io https://cloud.appwrite.io; font-src 'self' data:; connect-src 'self' https://sgp.cloud.appwrite.io https://cloud.appwrite.io; upgrade-insecure-requests
  ```

### CSP Compatibility & Regression Verification
Verified against a local production server (`npx next start -p 3099`):
- `GET /` -> `200 OK` (all 6 security headers present, `X-Powered-By` absent)
- `GET /products/koala-swing` -> `200 OK`
- `GET /privacy-policy` -> `200 OK`
- `GET /admin/login` -> `200 OK`
- Note: `script-src 'self' 'unsafe-inline'` and `style-src 'self' 'unsafe-inline'` are retained for Next.js App Router hydration and Tailwind inline styles without requiring dynamic middleware nonces. If stricter nonce-based CSP is desired later, it can be staged with `Content-Security-Policy-Report-Only`.

---

## 5. Build, Lint, and Endpoint Verification Results

| Check | Command / Target | Result |
|---|---|---|
| ESLint | `npm run lint` | **PASS** (0 errors, 0 warnings) |
| Production Build | `npm run build` | **PASS** (38/38 static/partial-prerender pages generated) |
| Backup Script Syntax | `node --check scripts/backup-appwrite.mjs`, `restore-appwrite.mjs`, `google-drive-auth.mjs` | **PASS** |
| Backup Crypto & Integrity | In-memory AES-256-GCM encrypt/decrypt, SHA-256 verification, tamper rejection, `verifyBundleIntegrity()` | **PASS** |
| Restore Dry-Run (Local `.enc`) | Local `backups/` directory check | **Not Executed** — no local `.enc` backup file exists, and Google Drive was not queried to avoid touching production/external OAuth state |
| Health Endpoint | `GET /api/health/appwrite` (local `next start`) | **PASS** (`200 {"ok":true,"status":"connected"}`, `Cache-Control: public, max-age=0, s-maxage=15`) |
| Admin Auth Guard | `GET /api/admin/overview`, `/api/admin/auth/session` (unauthenticated) | **PASS** (`401`) |
| Admin Media Guard | `GET /api/admin/media`, `/api/admin/media/test-id`, `/api/admin/enquiries/test-id/attachments/ref-test` (unauthenticated) | **PASS** (`401`) |

---

## 6. Actions Requiring Vercel or GitHub Dashboard

1. **Vercel Production Environment Variables:** Verify `NEXT_PUBLIC_SITE_URL` is set to `https://motherwood-toys.vercel.app` in Vercel Project Settings -> Environment Variables (Production) so Open Graph and canonical metadata URLs do not fall back to `http://localhost:3000`.
2. **GitHub Actions Secrets:** Confirm all 10 secrets referenced in `.github/workflows/backup-appwrite.yml` are populated in GitHub Repository Settings -> Secrets and variables -> Actions before enabling the daily cron schedule.
3. **Deployment:** Commit and deploy these changes when ready (not performed automatically per Phase 1 restrictions).
