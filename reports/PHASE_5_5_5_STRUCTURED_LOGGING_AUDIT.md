# MotherWood Toys — Phase 5 Stage 5.5.5 Initial Logging Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.5 – Centralized Structured Logging and Sensitive Information Protection  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Baseline Commit:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b` (with Stages 5.5.2–5.5.4 local work)  
**Audit Date:** 29 November 2026

---

## 1. Search Scope

Searched all of `src/` and `scripts/` for `console.log`, `console.info`, `console.warn`, `console.error`, `console.debug`, `process.stdout.write`, `process.stderr.write`, `err.message`, and `.stack`.

---

## 2. Audit Findings

| Finding ID | Severity | File(s) | Evidence | Potential Impact | Recommended Remediation |
|---|---|---|---|---|---|
| **P5-13** | **Critical** | `scripts/google-drive-auth.mjs:131` | `console.log(\`GOOGLE_OAUTH_REFRESH_TOKEN=\${tokens.refresh_token}\`)` when `process.stdout.isTTY` | Prints live Google OAuth2 refresh token to terminal stdout / scrollback | Never print refresh token, access token, or client secret; print safe completion guidance |
| **P5-14** | **Medium** | `scripts/google-drive-auth.mjs:142` | `console.error("OAuth setup failed:", err.message)` | Raw OAuth/HTTP error message could contain query/token details | Replace with sanitized error classification via centralized logger |
| **P5-15** | **Low** | `src/app/api/**`, `src/lib/rateLimit.js`, `src/lib/appwrite/readTimeout.js`, `src/lib/appwrite/adminLogin.js`, `src/lib/appwrite/health.js`, `src/lib/appwrite/storage.js`, `src/lib/backup/googleDrive.mjs`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs` | Ad-hoc `console.log` / `console.warn` / `console.error` calls without uniform JSON schema, ISO-8601 `timestamp`, `event`, or strict field allowlist | Inconsistent log format; harder correlation across Appwrite, Upstash, and Drive operations | Introduce dependency-free `src/lib/logger.js` with strict allowlist, error sanitizer, circular/crash isolation, and environment-aware debug policy |
| **P5-16** | **Informational** | `src/app/api/**`, `src/lib/rateLimit.js` | Existing error logs already restrict output to `{ code, type }` / `{ policy, name }` | Zero customer PII, passwords, cookies, JWTs, or API keys observed in `src/` logs | Migrate key resilience/auth/rate-limit/backup log sites to `logger` while preserving existing safety |

