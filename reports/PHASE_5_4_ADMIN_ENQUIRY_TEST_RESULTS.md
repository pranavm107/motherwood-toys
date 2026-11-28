# MotherWood Toys — Phase 5 Stage 5.4 Test Results

**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Branch:** `main`  
**Date:** 28 November 2026

---

## 1. Lint & Production Build Verification

### 1.1 `npm run lint`

- **Command:** `npm run lint`
- **Result:** Passed (`eslint`, 0 errors, 0 warnings).

### 1.2 `npm run build`

- **Command:** `npm run build`
- **Result:** Passed (`Next.js 16.4.6 (Turbopack)`, compiled successfully in `1510ms`, TypeScript check `13ms`, 38/38 static/partial-prerendered pages generated, dynamic `/api/admin/enquiries` route built cleanly).

---

## 2. Automated Test Suites

**Command:**
```bash
node --env-file=.env.local --test tests/phase2-access-control.test.mjs tests/phase3-api-security.test.mjs tests/phase5-3-database.test.mjs tests/phase5-4-enquiries.test.mjs
```

**Overall Result:** `26 passed, 0 failed, 0 skipped` (`duration_ms: 3195.17ms`).

### 2.1 Stage 5.4 Tests (`tests/phase5-4-enquiries.test.mjs` — 7/7 passed)

| Test Case | Result | Duration |
| --- | --- | --- |
| `createEnquiryFetchController debounces rapid search typing into a single request` | Pass | 82.40ms |
| `createEnquiryFetchController aborts prior request, ignores AbortError, and drops stale responses` | Pass | 0.90ms |
| `createEnquiryFetchController cancelPending clears timer and aborts in-flight fetch` | Pass | 61.25ms |
| `listAdminEnquiries skips summary queries when includeSummary is false and defaults to true` | Pass | 10.94ms |
| `getEnquirySummaryCounts returns null for failed queries and marks partial: true` | Pass | 0.31ms |
| `listAdminEnquiries paginates accurately, clamps out-of-range pages, and normalizes invalid inputs` | Pass | 0.58ms |
| `listAdminEnquiries preserves bounded 1000-record search, truncation flags, filters, and sorting` | Pass | 5.08ms |

### 2.2 Regression Suites (19/19 passed)

- `tests/phase2-access-control.test.mjs`: 6/6 passed (admin auth, CSRF origin, session lifecycle, ownership, rate limit, local production server regression).
- `tests/phase3-api-security.test.mjs`: 7/7 passed (JSON body bounds, enquiry validation, URL XSS checks, upload validation, query/search clamping, rate limiter, local server API contracts).
- `tests/phase5-3-database.test.mjs`: 6/6 passed (`listImagesForProducts`, `getWorkshopSeatStats`, `resolveProductsMap`, `listAdminEnquiries` >100-row cursor search & 1,000-row truncation, `listAdminWorkshops`).

