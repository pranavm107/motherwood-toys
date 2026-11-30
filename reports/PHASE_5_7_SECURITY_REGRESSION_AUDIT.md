# MotherWood Toys — Phase 5 Stage 5.7: Security Regression Audit

**Project:** MotherWood Toys  
**Stage:** 5.7 – Assessment (Read-Only)  
**Baseline Commit:** `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51`  
**Audit Date:** 29 November 2026

---

## 1. Security Controls Verified Intact

- **Admin Auth & Authorization:** `requireAdmin()` (`account.get()` + `isAuthorizedAdmin(user)`), `HttpOnly`/`Secure`/`SameSite=Lax` cookies, disabled-user rejection.
- **CSRF & IDOR:** `verifyAdminCsrfOrigin()` on cookie-authenticated unsafe requests; `removeAdminProductImage()` parent `productId` ownership; `enquiryNotes` parent `enquiryId` check.
- **Rate Limiting:** Upstash Redis fail-closed (`503`) in production (`admin_login`, `enquiries`, `enquiry_uploads`, `workshop_registrations`).
- **Uploads & Private Data:** MIME + magic-byte validation (`storage.js`), private `ref-*` files with `[]` permissions and `/api/admin/enquiries/[id]/attachments/[fileId]` proxy.
- **Headers & Caching:** HSTS, CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `poweredByHeader: false`, `Cache-Control: private, no-store` on `/api/admin/:path*`, published-only filters, and `src/lib/logger.js` redaction.

---

## 2. Findings

### Finding P5-22 — Authenticated Production Admin UI Flows Not Covered in Automated Post-Deploy Smoke Checks
- **Severity:** Low
- **Evidence:** [PHASE_5_4_PRODUCTION_DEPLOYMENT_REPORT.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_5_4_PRODUCTION_DEPLOYMENT_REPORT.md) & [PHASE_5_5_PRODUCTION_RELEASE_REPORT.md](file:///Users/pranavagneesh/motherwood-toys/reports/PHASE_5_5_PRODUCTION_RELEASE_REPORT.md).
- **Existing Control:** Unauthenticated `401` + `private, no-store` is verified on production; authenticated login, enquiry debounce, and timeout flows are covered locally by `tests/phase5-4-enquiries.test.mjs` and `tests/phase5-5-login-resilience.test.mjs`.
- **Identified Gap:** Authenticated `/admin/login` and `/admin/enquiries` production UI verification remains manual/NOT TESTED without admin credentials.
- **Recommended Remediation:** Define a safe manual post-release admin verification checklist in the Stage 5.7 operational runbook (no credentials stored in repo).
- **Implementation Risk:** None.
- **Validation Method:** Owner manual sign-in verification after release.
- **Production Changes Necessary:** No.

