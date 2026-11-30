# Phase 8.1: Final Security Audit Report

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Audit Date:** 2026-11-30  
**Audit Mode:** Read-Only Static, Configuration, Dependency, and Git History Audit  
**Status:** Complete (No application, configuration, dependency, or infrastructure changes made)

---

## 1. Executive Summary

A comprehensive, read-only security audit of the MotherWood Toys codebase, environment configuration, Git history, build artifacts, dependencies, admin/public API routes, and security headers was completed prior to Phase 8 remediation.

Overall, the application demonstrates **strong foundational security controls** from prior hardening phases (Phases 1–5.5):
- **Zero Critical or High** confirmed vulnerabilities were identified in the repository.
- **No secrets** were found in tracked files, Git commit history (17 commits), or client-side Next.js build bundles (`.next/static/`).
- **All 21 protected `/api/admin/*` routes** enforce `requireAdmin(request)` (Appwrite session/JWT verification, admin label/email allowlist, and same-origin CSRF checks for cookie-authenticated unsafe methods).
- **Production rate limiting** (`src/lib/rateLimit.js`) fails closed on Upstash Redis unavailability and hashes identifiers with SHA-256.
- **Security headers** (`next.config.mjs`) enforce HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`, and `Cache-Control: private, no-store` on `/api/admin/:path*`.

The audit identified **3 Medium**, **4 Low**, and **3 Informational** findings—primarily around transitive dependency advisories (`npm audit`), CSP `'unsafe-inline'` directives, missing `fileId` format validation and `Content-Disposition` on `/api/admin/media/[fileId]`, missing CSRF origin check on `POST /api/admin/auth/login`, unbounded JSON parsing on admin login, and client-only page gating for `/admin/*` routes. Several external/cloud controls (Vercel environment variables, Appwrite Cloud API key scopes, GitHub Actions Secrets, and live production headers) remain **unverified** due to the read-only, offline nature of this audit.

---

## 2. Findings Summary Table

| Finding ID | Affected File / Component | Evidence | Severity | Potential Impact | Recommended Remediation | Manual Verification Required |
| --- | --- | --- | --- | --- | --- | --- |
| **F-01** | `next.config.mjs` (CSP Header) | `script-src 'self' 'unsafe-inline'` and `style-src 'self' 'unsafe-inline'` | **Medium** | Weakens XSS defense-in-depth if an injection vector were ever introduced | Evaluate migrating to nonce-based CSP via Next.js middleware/proxy; keep `object-src 'none'` and `base-uri 'self'` | Yes (test hydration & Framer Motion/Tailwind compatibility) |
| **F-02** | `package-lock.json` / `googleapis` transitive tree | `npm audit` reports 6 moderate vulnerabilities in `glob`, `minimatch`, `rimraf`, `gaxios`, `gcp-metadata`, `googleapis-common` | **Medium** | ReDoS / AbortSignal traversal in transitive CLI/backup dependencies (not in Next.js web runtime) | Run `npm audit fix` (non-breaking) and re-run `npm audit` & backup tests | No (automated via `npm audit` + test suite) |
| **F-03** | `src/app/api/admin/media/[fileId]/route.js` | `fileId` is not validated against `VALID_ID_REGEX` before `getMediaFile`/`deleteMediaFile`, and `GET` omits `Content-Disposition` | **Medium** | Malformed IDs reach Appwrite SDK; if non-raster MIME types ever existed in bucket, inline rendering could occur | Validate `fileId` with `VALID_ID_REGEX` (`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$`) and add `Content-Disposition: inline` / restrict non-image MIME types | No (unit/API test) |
| **F-04** | `src/app/api/admin/auth/login/route.js` & `src/lib/appwrite/adminLogin.js` | `POST /api/admin/auth/login` does not call `verifyAdminCsrfOrigin(request)` and uses unbounded `request.json()` instead of `parseJsonBody()` | **Low** | Potential Login CSRF and unbounded JSON body parsing on login endpoint | Call `verifyAdminCsrfOrigin(request)` and `parseJsonBody(request, { maxBytes: 32 * 1024 })` in login route/handler | No (unit/API test) |
| **F-05** | `src/app/admin/layout.js` & `src/components/AdminShell.js` | Admin pages rely on client-side `AdminShell` session fetch; no server-side `middleware.js`/`proxy.js` gate | **Low** | Unauthenticated users can load `/admin/*` client shell JS/HTML (no sensitive data, as APIs are gated by `requireAdmin`) | Add server-side session gate (e.g., `proxy.js` or server layout check) redirecting unauthenticated `/admin/*` requests to `/admin/login` | Yes (verify login redirect flow) |
| **F-06** | `src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js` | `GET` sets `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store` but omits `Content-Disposition` | **Low** | Defense-in-depth gap if an unexpected MIME type were stored | Add `Content-Disposition: inline` (or `attachment` for non-images) and enforce raster image MIME allowlist on response | No (unit/API test) |
| **F-07** | `.env.example` vs `.env.local` | `.env.local` defines `APPWRITE_SCHEMA_INSPECTION_KEY` and `VERCEL_AUTOMATION_BYPASS_SECRET`, which are undocumented in `.env.example` | **Low** | Developer/operator confusion during environment setup or key rotation | Document optional/tooling keys (`APPWRITE_SCHEMA_INSPECTION_KEY`, `VERCEL_AUTOMATION_BYPASS_SECRET`) in `.env.example` with empty values | No |
| **F-08** | `.next/server/**/*.js.map` | Server-side source maps exist in `.next/server/` from local build; `.next/static/` has 0 `.map` files | **Informational** | Low risk on Vercel (server artifacts are not publicly served); confirm `productionBrowserSourceMaps` remains `false` | Keep `productionBrowserSourceMaps` unset/`false` in `next.config.mjs`; verify `.map` 404s on deployed URL | Yes (verify in production smoke check) |
| **F-09** | `src/lib/appwrite/adminAuth.js` (`getAllowedOrigins`) | Uses `x-forwarded-host` / `host` and `NEXT_PUBLIC_SITE_URL` to build allowed CSRF origins | **Informational** | Safe on Vercel (edge overwrites forwarded host headers), but unsafe if deployed behind an untrusted reverse proxy | Ensure `NEXT_PUBLIC_SITE_URL` is set in production and deploy only behind trusted edge (Vercel) | Yes (confirm `NEXT_PUBLIC_SITE_URL` in Vercel) |
| **F-10** | Untracked local files (`reports/production-schema-export.json`, `load-tests/`) | Untracked artifacts exist in working tree; `.gitignore` was updated locally to include `.env.staging-restore` | **Informational** | Risk of accidental commit of local operational outputs if `git add .` is used | Keep `.gitignore` changes, avoid committing sensitive local outputs, and review `git status` before commits | No |

---

## 3. Detailed Audit Findings by Severity

### Medium Severity

#### F-01: Content Security Policy Allows `'unsafe-inline'` for Scripts and Styles
- **Affected File:** `next.config.mjs` (lines 30–31)
- **Evidence:** `script-src 'self' 'unsafe-inline'` and `style-src 'self' 'unsafe-inline'` are configured in `securityHeaders`.
- **Classification:** Potential Risk (standard Next.js App Router baseline without per-request nonces).
- **Potential Impact:** If an XSS injection sink were introduced, `'unsafe-inline'` permits inline script execution, reducing CSP's effectiveness as a secondary XSS barrier.
- **Recommended Remediation:** Evaluate adopting Next.js nonce-based CSP for `script-src` (and `strict-dynamic` where compatible) while preserving `object-src 'none'`, `base-uri 'self'`, and `frame-ancestors 'none'`.
- **Manual Verification Required:** Yes — verify all client hydration, inline scripts, and Framer Motion / Tailwind styles work without CSP violations.

#### F-02: Moderate-Severity Transitive Vulnerabilities in `googleapis` Dependency Tree
- **Affected File:** `package.json`, `package-lock.json` (`googleapis` `^178.0.0`)
- **Evidence:** `npm audit` reported 6 moderate-severity vulnerabilities across `glob` (`9.0.0 - 14.0.1`, GHSA-3g3m-2fjr-6pw4), `minimatch` (`7.0.0 - 11.0.0`, GHSA-g3hv-75wg-m249), `rimraf`, `gaxios`, `gcp-metadata`, and `googleapis-common`.
- **Classification:** Confirmed Dependency Vulnerability (transitive, non-runtime for Next.js web server; used by offline/CI backup scripts).
- **Potential Impact:** Potential ReDoS or AbortSignal cancellation bypass in `glob`/`minimatch` during filesystem operations if untrusted patterns were ever passed.
- **Recommended Remediation:** Run `npm audit fix` to update `glob`/`minimatch` in `package-lock.json` and re-run backup/restore test suites.
- **Manual Verification Required:** No.

#### F-03: Missing `fileId` Format Validation and `Content-Disposition` on Admin Media Endpoint
- **Affected File:** `src/app/api/admin/media/[fileId]/route.js` (lines 12–22, 39–41)
- **Evidence:** Unlike `src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js`, `media/[fileId]/route.js` passes `fileId` directly to `getMediaFile(fileId)` and `deleteMediaFile(fileId)` without validating against `VALID_ID_REGEX`, and `GET` returns raw file bytes without `Content-Disposition`.
- **Classification:** Confirmed Gap (low exploitability because `requireAdmin` gates the route and `storage.js` restricts uploads to JPEG/PNG/WebP).
- **Potential Impact:** Malformed IDs reach Appwrite SDK; if non-raster content were ever uploaded directly to the bucket out-of-band, inline serving could occur.
- **Recommended Remediation:** Validate `fileId` against `/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/` and set `Content-Disposition: inline` (or `attachment` for non-raster MIME types).
- **Manual Verification Required:** No.

---

### Low Severity

#### F-04: Admin Login Route Lacks CSRF Origin Check and Bounded JSON Body Parser
- **Affected File:** `src/app/api/admin/auth/login/route.js`, `src/lib/appwrite/adminLogin.js` (line 76)
- **Evidence:** `handleAdminLogin` calls `request.json().catch(() => null)` directly instead of `parseJsonBody(request, { maxBytes: 32 * 1024 })`, and `POST /api/admin/auth/login` does not call `verifyAdminCsrfOrigin(request)` (unlike `POST /api/admin/auth/logout`).
- **Classification:** Confirmed Defense-in-Depth Gap.
- **Potential Impact:** Allows cross-origin login form/fetch submissions (Login CSRF) and lacks explicit 32 KB JSON payload enforcement.
- **Recommended Remediation:** Enforce `verifyAdminCsrfOrigin(request)` and `parseJsonBody(request, { maxBytes: 32 * 1024 })` on `POST /api/admin/auth/login`.
- **Manual Verification Required:** No.

#### F-05: Admin UI Routes Rely on Client-Side Session Guard Only
- **Affected File:** `src/app/admin/layout.js`, `src/components/AdminShell.js` (lines 40–70)
- **Evidence:** `AdminLayout` renders the `"use client"` `AdminShell`, which checks `/api/admin/auth/session` inside `useEffect`. No `middleware.js` / `proxy.js` or Server Component redirect protects `/admin/*`.
- **Classification:** Confirmed Defense-in-Depth Gap (data remains protected by `requireAdmin` on all `/api/admin/*` endpoints).
- **Potential Impact:** Unauthenticated users requesting `/admin/*` receive the admin UI shell HTML/JS before being redirected client-side to `/admin/login`.
- **Recommended Remediation:** Add a server-side session cookie presence/validity gate in `proxy.js` or Server Component layout for `/admin/*` (excluding `/admin/login`).
- **Manual Verification Required:** Yes.

#### F-06: Missing `Content-Disposition` Header on Enquiry Attachment Download
- **Affected File:** `src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js` (lines 40–47)
- **Evidence:** `GET` sets `Content-Type`, `Cache-Control: private, no-store`, and `X-Content-Type-Options: nosniff`, but omits `Content-Disposition`.
- **Classification:** Potential Risk (mitigated by `storage.js` upload allowlist of `image/jpeg`, `image/png`, `image/webp` and `nosniff`).
- **Recommended Remediation:** Add `Content-Disposition: inline` (or `attachment` if MIME type is not in the raster image allowlist).
- **Manual Verification Required:** No.

#### F-07: Undocumented Environment Variables in `.env.example`
- **Affected File:** `.env.example`, `.env.local`
- **Evidence:** `.env.local` contains `APPWRITE_SCHEMA_INSPECTION_KEY` and `VERCEL_AUTOMATION_BYPASS_SECRET` (names verified without inspecting values), which are not listed in `.env.example`.
- **Classification:** Confirmed Documentation Drift.
- **Recommended Remediation:** Add both variable names (with empty values and clear comments) to `.env.example`.
- **Manual Verification Required:** No.

---

### Informational

- **F-08 (Server Source Maps):** `.next/server/` contains `.js.map` files from local builds; `.next/static/` contains **0** `.map` files and `productionBrowserSourceMaps` is not enabled in `next.config.mjs`.
- **F-09 (`getAllowedOrigins` Trust Boundary):** `src/lib/appwrite/adminAuth.js` trusts `x-forwarded-host`/`host` headers, which is safe on Vercel's edge network but requires `NEXT_PUBLIC_SITE_URL` and trusted proxy enforcement if ever self-hosted.
- **F-10 (Untracked Operational Files):** `load-tests/`, `reports/production-schema-export.json`, and `reports/smoke-benchmark-*.json` are untracked in the working tree; `.gitignore` has an uncommitted addition for `.env.staging-restore`.

---

## 4. Confirmed Security Controls

| Scope Area | Control Verified | Evidence |
| --- | --- | --- |
| **1. Env & Secret Management** | Client/server env separation enforced | `src/lib/appwrite/config.js` separates `appwriteClientConfig` (`NEXT_PUBLIC_*`) from `appwriteConfig`; no `"use client"` file imports `server.js` or server secrets |
| **2. `.gitignore` & Env Files** | `.env*` and `.env.staging-restore` ignored; only `.env.example` tracked | `.gitignore` lines 34–38; `git ls-files` confirms `.env.local` and `.env.staging-restore` are untracked |
| **3. Git History** | Zero real secrets in all 17 commits | Pattern scan across `git log --all -p` found only dummy test fixtures in `tests/phase5-5-structured-logging.test.mjs` |
| **4. Frontend Bundle Exposure** | Zero server secret identifiers in `.next/static/` | `grep` across `.next/static/` found 0 matches for `APPWRITE_API_KEY`, `UPSTASH_REDIS`, `BACKUP_ENCRYPTION`, `GOOGLE_OAUTH`, `standard_`, `GOCSPX-` |
| **5. Client/Server Separation** | `node-appwrite` and `googleapis` restricted to server/scripts | `grep` across `"use client"` components returned 0 matches for server-only modules/env vars |
| **6. Public Accessibility** | `public/` contains only brand/product images, SVGs, and `MotherWoodCatalogue.pdf` | `find public -type f` confirmed no `.env`, `.sql`, `.json`, `.enc`, `.bak`, or `.map` files; 0 client `.map` files in `.next/static/` |
| **7. Production Debug Config** | Debug logging disabled in production; sanitized JSON logger | `src/lib/logger.js` disables `debug` logs when `NODE_ENV === "production"` and redacts credentials/PII; `isValidSafeExternalUrl` disables `http://localhost` in production |
| **8. Dependency Audit** | 0 Critical, 0 High vulnerabilities | `npm audit` reported 6 moderate transitive issues only |
| **9. Admin API Protection** | All 21 `/api/admin/*` operational & session routes enforce `requireAdmin` | `requireAdmin` verifies Appwrite JWT/session, `admin` label or verified `APPWRITE_ADMIN_EMAILS`, and `verifyAdminCsrfOrigin` on cookie-auth unsafe methods; `logout` enforces `verifyAdminCsrfOrigin` |
| **10. Security Headers & Rate Limiting** | Comprehensive headers + fail-closed Redis rate limiting | `next.config.mjs` sets HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP, `poweredByHeader: false`, and `private, no-store` on `/api/admin/*`; `rateLimit.js` fails closed in production |

---

## 5. Unverified Controls (Out of Scope for Local Read-Only Audit)

1. **Vercel Production Environment Variables:** Exact values, environment scoping (Production vs Preview), and `NEXT_PUBLIC_SITE_URL` configuration in Vercel Dashboard.
2. **Appwrite Cloud Console Configuration:** Exact scopes on `APPWRITE_API_KEY`, `APPWRITE_SCHEMA_INSPECTION_KEY`, collection/bucket-level permissions, and admin user `labels`/`emailVerification` state in production.
3. **GitHub Actions Secrets:** Presence, rotation age, and least-privilege OAuth scopes for `GOOGLE_OAUTH_*` and `BACKUP_ENCRYPTION_KEY` in repository settings.
4. **Live Production HTTP Responses:** Live verification that `/.env`, `/.git`, and `/*.map` return 404 and that Vercel serves all `next.config.mjs` security headers on the production domain.
5. **Upstash Redis Configuration:** TLS enforcement, eviction policy, and token rotation in Upstash Console.

