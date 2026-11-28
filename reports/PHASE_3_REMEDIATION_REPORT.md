# MotherWood Toys: Phase 3 Remediation Report

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Reference Audit:** `reports/PHASE_3_API_SECURITY_AUDIT.md`

---

## 1. Remediations Implemented

| ID | Severity | Root Cause | Affected Files | Fix Implemented |
|---|---|---|---|---|
| P3-01 | **Medium** | Public JSON routes lacked byte-size limits before parsing; `createPublicEnquiry()` lacked explicit max lengths for `email` and `message`; JSON object checks accepted arrays (`typeof [] === "object"`). | `src/lib/requestValidation.js` (new), `src/app/api/enquiries/route.js`, `src/app/api/workshops/[id]/registrations/route.js`, `src/lib/appwrite/enquiries.js`, `src/lib/appwrite/workshops.js`, `src/app/api/admin/products/route.js`, `src/app/api/admin/products/[id]/route.js`, `src/app/api/admin/workshops/route.js`, `src/app/api/admin/workshops/[id]/route.js`, `src/app/api/admin/instagram/route.js` | Added `parseJsonBody()` enforcing 32 KB / 16 KB limits (`413`) and rejecting non-object/array JSON (`400`). Enforced `email <= 254` chars and `message <= 2000` chars in `createPublicEnquiry()`, `email <= 254` in `createPublicWorkshopRegistration()`, and `!Array.isArray(body)` in admin `POST`/`PATCH` routes. |
| P3-02 | **Low** | Admin list helpers accepted unbounded `search` strings and non-finite `page` values (`Infinity`). | `src/lib/requestValidation.js`, `src/lib/appwrite/enquiries.js`, `src/lib/appwrite/products.js`, `src/lib/appwrite/workshops.js`, `src/lib/appwrite/instagram.js` | Added `normalizeSearchTerm()` (120-char cap) and `clampPage()` (finite integer `>= 1`) across all four admin list helpers. |
| P3-03 | **Low** | Several admin mutation routes returned `error?.message` on `500` responses instead of generic messages. | `src/app/api/admin/enquiries/[id]/route.js`, `src/app/api/admin/products/route.js`, `src/app/api/admin/products/[id]/route.js`, `src/app/api/admin/workshops/route.js`, `src/app/api/admin/workshops/[id]/route.js`, `src/app/api/admin/instagram/route.js` | Normalized `status >= 500` responses to return generic `"Unable to ..."` messages while preserving `400`/`404` validation messages. |

---

## 2. Residual Risks & Manual Actions

- **Residual Risks:**
  - `npm audit` continues to report 6 moderate transitive advisories (`glob`/`minimatch` under `googleapis` -> `gaxios` -> `rimraf`, unreachable at runtime and used only in backup scripts).
  - Live end-to-end Appwrite writes for public enquiry / workshop registration submission were not executed to avoid creating production records (validated via unit tests and local `next start` contract tests).
- **Manual Actions Required:**
  - Commit and deploy Phase 2, Phase 2.1, and Phase 3 changes to Vercel when ready.
  - No Appwrite schema or dashboard changes are required.

