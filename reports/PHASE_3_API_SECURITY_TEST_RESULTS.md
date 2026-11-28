# MotherWood Toys: Phase 3 API Security Test Results

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Test Suites:** `tests/phase2-access-control.test.mjs`, `tests/phase3-api-security.test.mjs`
**Command:** `node --env-file=.env.local --test tests/phase2-access-control.test.mjs tests/phase3-api-security.test.mjs`

---

## 1. Phase 3 Test Matrix

| Test Case | Expected Result | Actual Result | Status | Evidence |
|---|---|---|---|---|
| Missing required fields (`createPublicEnquiry`) | Reject with validation error | Rejected (`/valid name/i`) | **PASS** | `tests/phase3-api-security.test.mjs` |
| Oversized string inputs (`message > 2000`, `email > 254`, JSON `> 32 KB`) | Reject with validation error / `413` | Rejected (`413` on `/api/enquiries`, error in `createPublicEnquiry`) | **PASS** | `tests/phase3-api-security.test.mjs` |
| Invalid email addresses & phone numbers | Reject with validation error | Rejected | **PASS** | `tests/phase3-api-security.test.mjs` |
| Invalid numeric values (`clampPage("Infinity")`, `-5`) | Clamped to `1` | `1` | **PASS** | `tests/phase3-api-security.test.mjs` |
| Invalid resource ID (`/api/workshops/bad$id!/registrations`) | HTTP `400` | HTTP `400` | **PASS** | `tests/phase3-api-security.test.mjs` |
| Unexpected / array JSON body (`["unexpected"]`) | HTTP `400` | HTTP `400` | **PASS** | `tests/phase3-api-security.test.mjs` |
| XSS payload & unsafe URL schemes (`javascript:`, `data:`, `http:`, `//`) | Rejected by URL validators; escaped by React | Rejected (`false` / throws) | **PASS** | `tests/phase3-api-security.test.mjs` |
| Invalid MIME types (`image/svg+xml`), extension mismatch, `> 5 MB`, fake magic bytes | Rejected by `validateMediaFile` / `uploadMediaFile` | Rejected | **PASS** | `tests/phase3-api-security.test.mjs` |
| Private `ref-*` attachment permissions & public URL | Empty `[]` permissions, `null` public URL, `401` unauthenticated | `[]`, `null`, `401` | **PASS** | `tests/phase3-api-security.test.mjs` |
| Public APIs data exposure & CORS (`Origin: https://evil.example`) | No `Access-Control-Allow-Origin`, no `ref-` or secrets | `null` CORS header, no leaks | **PASS** | `tests/phase3-api-security.test.mjs` |
| Query search cap (`normalizeSearchTerm`) | Capped at 120 chars | `length === 120` | **PASS** | `tests/phase3-api-security.test.mjs` |
| Public API rate limiting (`enquiries` policy) | 5 allowed, 6th blocked | 5 allowed, 6th `allowed: false` | **PASS** | `tests/phase3-api-security.test.mjs` |
| Admin API authorization & `Cache-Control: private, no-store` | `401` + `private, no-store` | `401` + `private, no-store` | **PASS** | `tests/phase2-access-control.test.mjs`, `tests/phase3-api-security.test.mjs` |
| Live Appwrite DB enquiry/registration write | Created & cleaned up | Not executed against production DB to avoid mutating live data | **NOT TESTED** | Covered by unit validation + local server contract checks |

---

## 2. Full Regression Results

- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (38/38 pages generated)
- `tests/phase2-access-control.test.mjs`: **6/6 PASS**
- `tests/phase3-api-security.test.mjs`: **7/7 PASS** (`13/13` total across both suites)
- `npm audit`: **0 Critical, 0 High**, 6 Moderate (unchanged transitive `googleapis` -> `gaxios` -> `rimraf` -> `glob`/`minimatch`)
- Backup script syntax checks + AES-256-GCM crypto verification: **PASS**

---

## 3. Temporary Test Data Cleanup Confirmation

- Zero Appwrite rows, storage files, or user accounts were created or modified.
- Rate-limit test used an isolated ephemeral key (`phase3-rl-<timestamp>`) with a 15-minute TTL in Upstash Redis; no real visitor IP or customer data was affected.

