# Phase 1: Security Audit and Environment Protection

**Project:** MotherWood Toys  
**Production URL:** `https://motherwood-toys.vercel.app`  
**Repository:** `https://github.com/pranavm107/motherwood-toys`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Read-only security audit of source code, configuration, Git history, dependencies, frontend bundles, GitHub Actions, backup/restore scripts, and safe read-only production HTTP headers/endpoints.

---

## Section 1: Executive Summary

### Overall Security Assessment
The MotherWood Toys codebase demonstrates **strong foundational security practices** in its core architecture:
- Server-only secrets (`APPWRITE_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `BACKUP_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`) are isolated from `"use client"` components and absent from `.next/static/` client bundles.
- Rate limiting (`src/lib/rateLimit.js`) fails closed in production when Upstash Redis is unconfigured or unreachable, and hashes identifiers with SHA-256 before storing keys.
- Customer reference uploads (`ref-*` prefix) are stored with empty Appwrite permissions (`[]`) and served only through an authenticated admin endpoint that verifies attachment ownership.
- Backups use authenticated AES-256-GCM encryption with SHA-256 integrity manifests, and restore scripts refuse production targets unless explicitly overridden.
- Git history contains no committed `.env` files, credentials, or backup archives.

However, **several hardening gaps and configuration issues** were identified that should be addressed in subsequent remediation phases:
1. **Missing HTTP Security Headers & Server Fingerprinting (Medium):** Production responses lack `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy`, and disclose `X-Powered-By: Next.js`.
2. **Moderate Dependency Vulnerabilities (Medium):** `npm audit` reports 6 moderate-severity vulnerabilities in `glob` and `minimatch` (pulled in transitively via `googleapis`).
3. **Unauthenticated Health Endpoint Triggers Live DB Reads (Low):** `GET /api/health/appwrite` executes an uncached `tablesDB.listRows` call on every request and reflects Appwrite error status codes.
4. **Unused Dependency & Packaging Drift (Low):** `@supabase/supabase-js` is present in `dependencies` with zero codebase references; `googleapis` is listed in `devDependencies` despite being imported by `src/lib/backup/googleDrive.mjs`.
5. **Configuration & Environment Validation Gaps (Low):** `src/lib/appwrite.js` hardcodes the Appwrite project ID instead of reading `NEXT_PUBLIC_APPWRITE_PROJECT_ID`; `.env.example` omits `APPWRITE_ENQUIRY_NOTES_TABLE_ID`; `NEXT_PUBLIC_SITE_URL` is missing from `.env.local`; and `experimental.agentFeedback` is enabled in `next.config.mjs`.

### Findings Summary by Severity
| Severity | Count |
|---|---|
| Critical | 0 |
| High | 0 |
| Medium | 3 |
| Low | 6 |
| Informational | 3 |
| **Total** | **12** |

### Phase 2 Readiness
**Yes — safe to proceed to Phase 2** after reviewing this report. No critical or high-severity credential exposures or active compromise indicators were found.

---

## Section 2: Architecture Review

### Current Application Architecture
MotherWood Toys is a full-stack Next.js App Router application (JavaScript, React 19, Next.js 16.4.6, Tailwind CSS 4) deployed on Vercel:
- **Frontend:** Server Components (`src/app/layout.js`, `src/app/page.js`, `src/app/products/[slug]/page.js`, `src/app/privacy-policy/page.js`) and Client Components (`src/components/*`).
- **Backend API:** Route Handlers under `src/app/api/` covering public endpoints (`/api/enquiries`, `/api/workshops`, `/api/workshops/[id]/registrations`, `/api/instagram`, `/api/settings`, `/api/health/appwrite`) and admin endpoints (`/api/admin/*`).
- **Database, Auth & Storage:** Appwrite Cloud (`node-appwrite` on server, `appwrite` on client).
- **Rate Limiting & Deduplication:** Upstash Redis (`@upstash/redis`, `@upstash/ratelimit`) in `src/lib/rateLimit.js`.
- **Encrypted Backups:** Offline/CI scripts (`scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `scripts/google-drive-auth.mjs`) using `src/lib/backup/crypto.mjs` (AES-256-GCM) and `src/lib/backup/googleDrive.mjs` (Google Drive API v3 via OAuth 2.0 `drive.file` scope), orchestrated by `.github/workflows/backup-appwrite.yml`.

### Server-Side and Client-Side Boundaries
- **Server-only modules:** `src/lib/appwrite/server.js`, `src/lib/appwrite/adminAuth.js`, `src/lib/appwrite/storage.js`, `src/lib/rateLimit.js`, `src/lib/requestIp.js`, and `src/lib/backup/*` use `node:crypto`, `node-appwrite`, `@upstash/*`, or `googleapis`.
- **Client-only modules:** `src/lib/appwrite/client.js` (marked `"use client"`), `src/lib/appwrite.js`, and 27 client components under `src/components/`.
- **Boundary check:** Scanning all 28 `"use client"` files confirmed zero imports of server-only modules or references to server-side secrets.

---

## Section 3: Environment Variable Inventory

> **Note:** Secret values were never read or printed during this audit. Only variable names and usage locations were inspected.

| Variable Name | Purpose | Scope | Required / Optional | Classification | Referenced In | Handling Status |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | Appwrite Cloud API endpoint | Client + Server | Required | Public | `src/lib/appwrite/config.js`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure (validated in `validateClientConfig` / `validateServerConfig`) |
| `NEXT_PUBLIC_APPWRITE_PROJECT_ID` | Appwrite project identifier | Client + Server | Required | Public | `src/lib/appwrite/config.js`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure (note: `src/lib/appwrite.js` hardcodes this value instead of reading env) |
| `NEXT_PUBLIC_SITE_URL` | Canonical base URL for metadata | Client + Server | Optional (defaults to `http://localhost:3000`) | Public | `src/app/layout.js` | Minor gap: absent from `.env.local`; ensure set in Vercel Production |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Public business WhatsApp number | Client + Server | Optional (has fallback) | Public | `src/config/site.js`, `src/lib/whatsapp.js` | Secure |
| `APPWRITE_API_KEY` | Appwrite server admin API key | Server-only | Required | **Secret** | `src/lib/appwrite/server.js`, `scripts/backup-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure (checked at runtime in `getAppwriteServer()`) |
| `APPWRITE_DATABASE_ID` | Appwrite database ID | Server-only | Required | Internal Config | `src/lib/appwrite/config.js`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `APPWRITE_PRODUCTS_TABLE_ID` | Products table ID | Server-only | Required | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_PRODUCT_IMAGES_TABLE_ID` | Product images table ID | Server-only | Optional (default `product_images`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_ENQUIRIES_TABLE_ID` / `APPWRITE_ENQUIRY_TABLE_ID` | Enquiries table ID | Server-only | Optional (default `enquiries`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_ENQUIRY_NOTES_TABLE_ID` | Enquiry notes table ID | Server-only | Optional (default `enquiry_notes`) | Internal Config | `src/lib/appwrite/config.js` | Minor gap: missing from `.env.example` |
| `APPWRITE_WORKSHOPS_TABLE_ID` | Workshops table ID | Server-only | Optional (default `workshops`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_WORKSHOP_REGISTRATIONS_TABLE_ID` | Workshop registrations table ID | Server-only | Optional (default `workshop_registrations`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_INSTAGRAM_TABLE_ID` | Instagram posts table ID | Server-only | Optional (default `instagram_posts`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_SETTINGS_TABLE_ID` | Site settings table ID | Server-only | Optional (default `site_settings`) | Internal Config | `src/lib/appwrite/config.js` | Secure |
| `APPWRITE_IMAGES_BUCKET_ID` | Appwrite storage bucket ID | Server-only | Required | Internal Config | `src/lib/appwrite/config.js`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `APPWRITE_ADMIN_EMAILS` | Allowlist of verified admin emails | Server-only | Optional (fallback to `admin` label) | Internal Config | `src/lib/appwrite/adminAuth.js` | Secure (requires `emailVerification === true`) |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST endpoint | Server-only | Required in Prod | **Secret** | `src/lib/rateLimit.js` | Secure (fails closed in production if missing) |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST auth token | Server-only | Required in Prod | **Secret** | `src/lib/rateLimit.js` | Secure (fails closed in production if missing) |
| `TRUST_PROXY_FORWARDED_FOR` | Trust rightmost `X-Forwarded-For` | Server-only | Optional (`false` on Vercel) | Internal Config | `src/lib/requestIp.js` | Secure |
| `BACKUP_ENCRYPTION_KEY` | 32-byte AES-256-GCM backup key | CLI / GitHub Actions | Required for backup/restore | **Secret** | `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`, `.github/workflows/backup-appwrite.yml` | Secure (validated for 32-byte length) |
| `GOOGLE_OAUTH_CLIENT_ID` | Google OAuth 2.0 client ID | CLI / GitHub Actions | Required for Drive backup | Internal Config / Credential | `src/lib/backup/googleDrive.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Google OAuth 2.0 client secret | CLI / GitHub Actions | Required for Drive backup | **Secret** | `src/lib/backup/googleDrive.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | Google OAuth 2.0 refresh token | CLI / GitHub Actions | Required for Drive backup | **Secret** | `src/lib/backup/googleDrive.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `GOOGLE_DRIVE_BACKUP_FOLDER_ID` | Target Google Drive folder ID | CLI / GitHub Actions | Required for Drive backup | Internal Config | `src/lib/backup/googleDrive.mjs`, `.github/workflows/backup-appwrite.yml` | Secure |
| `RESTORE_APPWRITE_ENDPOINT` | Staging Appwrite endpoint | CLI (Restore only) | Optional | Internal Config | `scripts/restore-appwrite.mjs` | Secure |
| `RESTORE_APPWRITE_PROJECT_ID` | Staging Appwrite project ID | CLI (Restore only) | Required for live restore | Internal Config | `scripts/restore-appwrite.mjs` | Secure |
| `RESTORE_APPWRITE_API_KEY` | Staging Appwrite API key | CLI (Restore only) | Required for live restore | **Secret** | `scripts/restore-appwrite.mjs` | Secure |
| `RESTORE_APPWRITE_DATABASE_ID` | Staging Appwrite database ID | CLI (Restore only) | Optional | Internal Config | `scripts/restore-appwrite.mjs` | Secure |
| `RESTORE_APPWRITE_BUCKET_ID` | Staging Appwrite bucket ID | CLI (Restore only) | Optional | Internal Config | `scripts/restore-appwrite.mjs` | Secure |

---

## Section 4: Git and Secret Scanning

### Current Git Protection
- `.gitignore` excludes `.env*` (with `!.env.example`), `.env.local*`, `/backups`, `*.enc`, `*.manifest.json`, `*.pem`, `/.next/`, `/.vercel`, and `node_modules/`.
- `.env.example` contains only empty placeholders and non-sensitive defaults (`http://localhost:3000`, public WhatsApp number, default table names).

### Git History Scan Results
- Repository has 5 commits on `main` (`9f0483a` through `2476f3e`).
- `gitleaks` is not installed in the local environment; manual Git history searches were executed across all commits for:
  - Sensitive filenames (`*.env*`, `*.enc`, `*.pem`, `*.key`, `*secret*`, `*credential*`, `backups/*`)
  - Secret assignment patterns (`APPWRITE_API_KEY=`, `BACKUP_ENCRYPTION_KEY=`, `GOOGLE_OAUTH_CLIENT_SECRET=`, `UPSTASH_REDIS_REST_TOKEN=`, `BEGIN PRIVATE KEY`, `AIzaSy`)
- **Result:** Only `.env.example` (in commit `bba9d00`) matched. **No secrets, `.env.local` files, private keys, or backup archives were found in Git history.**

---

## Section 5: Frontend Exposure

- **Client Component Inspection:** All 28 `"use client"` files were audited. None import `src/lib/appwrite/server.js`, `adminAuth.js`, `rateLimit.js`, `requestIp.js`, `node-appwrite`, `@upstash/*`, `googleapis`, or `node:crypto`.
- **Production Build Bundle Inspection (`.next/static/`):** Searched generated client chunks for `APPWRITE_API_KEY`, `BACKUP_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `UPSTASH_REDIS_REST_TOKEN`, `UPSTASH_REDIS_REST_URL`, and `RESTORE_APPWRITE_API_KEY`. **Zero matches found.**
- **Source Maps:** No `.map` files were found in `.next/static/`, and `productionBrowserSourceMaps` is not enabled in `next.config.mjs`.
- **Hardcoded Public ID:** `src/lib/appwrite.js` hardcodes `APPWRITE_PROJECT_ID = "6b085df30022d4a6755e"` (used only by `src/components/AppwritePing.js`). While Project ID is public, it should read from `NEXT_PUBLIC_APPWRITE_PROJECT_ID` via `appwriteClientConfig` for consistency.

---

## Section 6: Sensitive File Exposure

### Public Directory Review (`public/`)
All files in `public/` are legitimate static assets:
- `public/brand/logo.png`, `public/images/brand/logo.png`
- `public/catalogue/MotherWoodCatalogue.pdf`
- `public/images/products/**` (product photography)
- `public/images/hero/`, `public/images/gallery/`
- Default Next.js SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`)

No `.env` files, backup archives, database exports, logs, or customer attachments exist in `public/`.

### Safe Production HTTP Exposure Check (`https://motherwood-toys.vercel.app`)
Read-only `GET` requests (with `redirect: "manual"`) returned:
- `/.env` -> `HTTP 404`
- `/.env.local` -> `HTTP 404`
- `/.git/HEAD` -> `HTTP 404`
- `/package.json` -> `HTTP 404`
- `/api/admin/overview` -> `HTTP 401`
- `/api/health/appwrite` -> `HTTP 200`
- `/admin/login` -> `HTTP 200`

### Security Headers on Production (`GET /`)
- `Strict-Transport-Security`: `max-age=63072000; includeSubDomains; preload` (present)
- `X-Frame-Options`: **Missing (`null`)**
- `X-Content-Type-Options`: **Missing (`null`)**
- `Content-Security-Policy`: **Missing (`null`)**
- `Referrer-Policy`: **Missing (`null`)**
- `Permissions-Policy`: **Missing (`null`)**
- `X-Powered-By`: `Next.js` (**Exposed**)

---

## Section 7: Dependency Audit

### `npm audit` Results
`npm audit` reported **6 moderate severity vulnerabilities** (0 critical, 0 high, 0 low):

| Package | Vulnerable Range | Advisory | Severity | Dependency Path |
|---|---|---|---|---|
| `glob` | `9.0.0 - 14.0.1` | `GHSA-3g3m-2fjr-6pw4` (AbortSignal cancellation bypass) | Moderate | `googleapis` -> `googleapis-common` / `gcp-metadata` -> `gaxios` -> `rimraf` -> `glob` |
| `minimatch` | `7.0.0 - 11.0.0` | `GHSA-g3hv-75wg-m249` (ReDoS / globparts amplification) | Moderate | `glob` -> `minimatch` |

### Unused / Misplaced Packages in `package.json`
- **Unused dependency:** `@supabase/supabase-js` (`^2.109.0`) is listed in `dependencies` but has **0 references** in `src/` or `scripts/`.
- **Misplaced dependency:** `googleapis` (`^178.0.0`) is listed under `devDependencies`, even though `src/lib/backup/googleDrive.mjs` and `scripts/backup-appwrite.mjs` import it.

---

## Section 8: Production Configuration

- **Debug & Source Maps:** `productionBrowserSourceMaps` is not enabled; no debug routes exist in `src/app/api/`.
- **Next.js Config (`next.config.mjs`):**
  - `poweredByHeader: false` is not configured, causing `X-Powered-By: Next.js` to be sent.
  - `headers()` is not configured to emit security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`).
  - `experimental.agentFeedback: true` is enabled in `next.config.mjs`.
- **Error Handling & Logging:**
  - Server-side `console.error` calls in `src/app/api/` and `src/lib/rateLimit.js` consistently log structured metadata (`code`, `type`, `name`) rather than raw request bodies or credentials.
  - Some admin routes (`src/app/api/admin/media/route.js`) pass `error.message` directly in `400`/`500` JSON responses if an unexpected error occurs.
  - `src/app/api/admin/media/[fileId]/route.js` omits `X-Content-Type-Options: nosniff` on `GET`, unlike `src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js`.
- **Health Endpoint (`src/app/api/health/appwrite/route.js`):** Publicly accessible without authentication, caching, or rate limiting; executes a live Appwrite `tablesDB.listRows` call per request and forwards Appwrite HTTP status codes.

---

## Section 9: GitHub Actions and Backup Security

- **Workflow (`.github/workflows/backup-appwrite.yml`):**
  - Triggers: `workflow_dispatch` only (`schedule` is commented out). No `pull_request` or `pull_request_target` triggers that could expose secrets to untrusted PRs.
  - Permissions: `contents: read` (least privilege).
  - Secrets: All 10 sensitive/config values are injected via `${{ secrets.* }}` at the backup step.
  - Action pinning: `actions/checkout@v4` and `actions/setup-node@v4` use major version tags rather than immutable commit SHAs.
- **Encryption & Integrity (`src/lib/backup/crypto.mjs`, `scripts/backup-appwrite.mjs`):**
  - Uses AES-256-GCM with random 12-byte IV, 16-byte auth tag, gzip compression, and SHA-256 checksums for plaintext, envelope, tables, and files.
  - Enforces empty permissions (`[]`) on `ref-*` customer reference files during export and verifies this during restore.
- **Restore Safety (`scripts/restore-appwrite.mjs`):**
  - Supports `--dry-run` and refuses to restore into `NEXT_PUBLIC_APPWRITE_PROJECT_ID` unless both `--allow-production` and `--confirm-project-id=<id>` are explicitly supplied.
- **OAuth Setup (`scripts/google-drive-auth.mjs`):**
  - Uses CSRF `state` validation and scoped `https://www.googleapis.com/auth/drive.file` access.
  - Prints `GOOGLE_OAUTH_REFRESH_TOKEN` only when `process.stdout.isTTY` is true.

---

## Section 10: Vulnerability Register

| ID | Finding | Severity | Affected file/service | Impact | Recommended fix |
|---|---|---|---|---|---|
| P1-01 | Missing HTTP security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`) | Medium | `next.config.mjs` / Vercel deployment | Increases clickjacking, MIME-sniffing, and XSS blast-radius risk | Configure `headers()` in `next.config.mjs` (or middleware) with baseline security headers and CSP |
| P1-02 | 6 moderate vulnerabilities in transitive dependencies (`glob`, `minimatch` via `googleapis`) | Medium | `package.json`, `package-lock.json` | Potential ReDoS / AbortSignal bypass in backup/CLI dependency tree | Evaluate `npm audit fix` in a staging branch and verify backup scripts still pass |
| P1-03 | `X-Powered-By: Next.js` header exposed in production | Medium | `next.config.mjs` | Discloses framework technology to automated scanners | Set `poweredByHeader: false` in `next.config.mjs` |
| P1-04 | Unauthenticated `/api/health/appwrite` triggers live Appwrite DB query per request | Low | `src/app/api/health/appwrite/route.js` | Minor Appwrite quota/DoS amplification and error status leakage | Add short-TTL caching or rate limiting, and return generic `503` on failure |
| P1-05 | Unused dependency `@supabase/supabase-js` in `dependencies` | Low | `package.json` | Unnecessary bundle/supply-chain surface | Remove `@supabase/supabase-js` from `package.json` |
| P1-06 | `googleapis` listed under `devDependencies` instead of `dependencies` | Low | `package.json`, `src/lib/backup/googleDrive.mjs` | `npm ci --omit=dev` would break backup scripts | Move `googleapis` to `dependencies` or `optionalDependencies` |
| P1-07 | Hardcoded `APPWRITE_PROJECT_ID` in `src/lib/appwrite.js` | Low | `src/lib/appwrite.js`, `src/components/AppwritePing.js` | Environment drift between staging and production | Read from `appwriteClientConfig` / `NEXT_PUBLIC_APPWRITE_PROJECT_ID` |
| P1-08 | `GET /api/admin/media/[fileId]` lacks `X-Content-Type-Options: nosniff` and `/api/admin/media` can surface raw `error.message` on 500 | Low | `src/app/api/admin/media/[fileId]/route.js`, `src/app/api/admin/media/route.js` | Minor MIME-sniffing / internal error detail exposure to admin client | Add `X-Content-Type-Options: nosniff` and sanitize 500 error messages |
| P1-09 | GitHub Actions uses mutable `@v4` tags instead of commit SHAs | Low | `.github/workflows/backup-appwrite.yml` | Supply-chain risk if upstream tag is compromised | Pin `actions/checkout` and `actions/setup-node` to full commit SHAs |
| P1-10 | `NEXT_PUBLIC_SITE_URL` missing from `.env.local` (falls back to `http://localhost:3000`) | Informational | `src/app/layout.js`, `.env.local` | Incorrect canonical/OG metadata URLs if omitted in Vercel | Verify `NEXT_PUBLIC_SITE_URL` is set in Vercel Production & add to `.env.local` |
| P1-11 | `APPWRITE_ENQUIRY_NOTES_TABLE_ID` missing from `.env.example` | Informational | `.env.example`, `src/lib/appwrite/config.js` | Incomplete environment template | Document `APPWRITE_ENQUIRY_NOTES_TABLE_ID=enquiry_notes` in `.env.example` |
| P1-12 | `experimental.agentFeedback: true` enabled in `next.config.mjs` | Informational | `next.config.mjs` | Experimental dev flag active in production config | Review whether needed in production |

---

## Section 11: Remediation Priority

1. **Immediate Critical Fixes:** None required (0 Critical findings).
2. **High-Priority Fixes:** None required (0 High findings).
3. **Medium-Priority Improvements:**
   - Configure `poweredByHeader: false` and security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) in `next.config.mjs` (P1-01, P1-03).
   - Address `glob` / `minimatch` advisories via `npm audit fix` and verify backup scripts (P1-02).
4. **Low-Priority Hardening:**
   - Harden `/api/health/appwrite` against uncached DB amplification (P1-04).
   - Clean up `@supabase/supabase-js` and `googleapis` placement in `package.json` (P1-05, P1-06).
   - Unify `src/lib/appwrite.js` to use `NEXT_PUBLIC_APPWRITE_PROJECT_ID` (P1-07).
   - Add `nosniff` and sanitize 500 error responses in `/api/admin/media` routes (P1-08).
   - Pin GitHub Actions to commit SHAs and align `.env.example` / `NEXT_PUBLIC_SITE_URL` (P1-09, P1-10, P1-11, P1-12).

---

## Section 12: Final Assessment

- **Total findings:** 12
- **Critical findings:** 0
- **High findings:** 0
- **Medium findings:** 3
- **Low findings:** 6
- **Informational findings:** 3

### Tests Performed
- Static inspection of `src/`, `scripts/`, `.github/workflows/`, `public/`, `.gitignore`, `.env.example`, `package.json`, `next.config.mjs`.
- Key-name-only inspection of `.env.local` (no secret values accessed or printed).
- Client/server boundary audit across all 28 `"use client"` files.
- Production build chunk inspection in `.next/static/` for server secret names and `.map` files.
- Git history scan across all 5 commits for sensitive filenames and secret patterns.
- `npm audit` dependency vulnerability scan.
- Safe, read-only `GET` requests against `https://motherwood-toys.vercel.app` for sensitive paths and HTTP response headers.

### Tests Not Performed
- `gitleaks` CLI scan (`gitleaks` is not installed in the local environment).
- Live Vercel Dashboard environment variable inspection and GitHub Repository Secrets inspection (not accessible from local workspace).
- Live Appwrite Console permission/collection ACL inspection and destructive/auth penetration testing (reserved for Phase 2+ / staging).

### Remaining Uncertainties
- Whether `NEXT_PUBLIC_SITE_URL` and all production-only environment variables (`UPSTASH_REDIS_REST_*`, `APPWRITE_ADMIN_EMAILS`, etc.) are correctly configured in Vercel Production Settings.
- Whether GitHub Repository Secrets for `.github/workflows/backup-appwrite.yml` are populated and tested.

### Phase 2 Readiness Recommendation
**Proceed to Phase 2** upon project owner approval.

