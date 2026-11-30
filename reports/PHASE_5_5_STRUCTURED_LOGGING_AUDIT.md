# MotherWood Toys — Phase 5 Stage 5.5.1: Structured Logging Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit

---

## 1. Current Logging Inventory

Grep inspection of `console.*` across `src/` and `scripts/` confirms:

- **Application API routes (`src/app/api/**`):** Already log only sanitized metadata (`code`, `type`, `category`) — **zero** API keys, OAuth tokens, customer names, emails, phones, enquiry messages, session cookies, or raw request bodies are logged.
- **Rate limiter (`src/lib/rateLimit.js`):** Logs only `policy` and `error?.name`.
- **CLI Backup/Restore scripts (`scripts/backup-appwrite.mjs:352`, `scripts/restore-appwrite.mjs:249`):** Log `err.message` on failure.
- **Interactive OAuth Setup (`scripts/google-drive-auth.mjs:131,142`):** Prints `GOOGLE_OAUTH_REFRESH_TOKEN` to local terminal stdout during one-time interactive setup (with a tip to clear terminal history) and logs `err.message` on failure.

---

## 2. Findings

### Finding P5-10 — Lack of Uniform Structured JSON Logging & Unsanitized Script Error Messages
- **Severity:** Low
- **Affected Files:** `src/app/api/**`, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs`
- **Evidence:** Application routes use ad-hoc `console.error("...", { code, type })` without `timestamp`, `service`, `operation`, `requestId`, `durationMs`, `outcome`, or `errorCategory`. Backup/restore scripts log raw `err.message`.
- **Potential Impact:** Harder cross-service correlation during incidents; raw HTTP error messages in CLI scripts could include URL query details.
- **Recommended Remediation:** Introduce a zero-dependency `src/lib/logger.js` helper emitting structured JSON with an explicit safe-field allowlist (`timestamp`, `service`, `operation`, `requestId`, `durationMs`, `outcome`, `errorCategory`, `attempt`, `code`) and redaction of tokens/PII/headers. Sanitize backup/restore script failure logs.
- **Implementation Required:** Yes (Stage 5.5.5).
- **Regression Risks:** Minimal.

