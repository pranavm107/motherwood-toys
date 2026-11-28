# Phase 5 Stage 5.4: Admin Enquiry Read-Only Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Baseline Commit:** `e08d4e84346beb66beffbd74a3443961756abbd9`
**Audit Mode:** Read-Only (No source files, schemas, or production data modified)

---

## 1. Current Admin Enquiry Architecture

- **API Route:** `GET /api/admin/enquiries` (`src/app/api/admin/enquiries/route.js`) — guarded by `requireAdmin()`, `Cache-Control: private, no-store`.
- **Data Layer:** `listAdminEnquiries()` and `getEnquirySummaryCounts()` in `src/lib/appwrite/enquiries.js` (`node-appwrite@32.3.0`).
- **Frontend:** `AdminEnquiriesClient.js` (`"use client"`) — manages filters (`enquiryType`, `statusFilter`, `sort`, `search`), pagination (`limit=10`), summary cards, and status updates (`PATCH /api/admin/enquiries/[id]`).

---

## 2. Current Query Flow & Volume Analysis

| Action | Backend DB Calls | Notes |
|---|---|---|
| Non-search page load / Next / Prev | `1` (`listRows` with `offset`) + `5` (`getEnquirySummaryCounts`) + `0–1` (`resolveProductsMap`) = **6–7 calls** | Summary counts re-run on every page click even though global counts didn't change |
| Search query (1 keystroke, <=1,000 rows) | `1–10` (`cursorAfter` scan) + `0–1` (peek) + `5` (`getEnquirySummaryCounts`) + `0–1` (`resolveProductsMap`) = **7–17 calls** | `AdminEnquiriesClient` has **no debounce**, firing on every keystroke |
| Status update (`PATCH`) | `1` (`updateRow`) + `0–1` (`resolveProductsMap`) + full reload (`6–7` calls) = **7–9 calls** | Expected to refresh summary counts after status mutation |

---

## 3. Audit Findings

| ID | Finding | Severity | Affected File(s) | Details & Impact |
|---|---|---|---|---|
| **P5-4-01** | Missing search debounce and `AbortController` in `AdminEnquiriesClient.js` | **Medium** | `src/components/AdminEnquiriesClient.js` | `useEffect` fires `GET /api/admin/enquiries` on every keystroke without debouncing or aborting superseded requests. Each keystroke triggers 7–17 Appwrite DB calls. |
| **P5-4-02** | `getEnquirySummaryCounts()` runs 5 Appwrite queries on every pagination, sort, and search request | **Medium** | `src/lib/appwrite/enquiries.js`, `src/app/api/admin/enquiries/route.js`, `src/components/AdminEnquiriesClient.js` | Global status counts only change on initial load or status updates (`PATCH`), not during page navigation or search typing. |
| **P5-4-03** | `getEnquirySummaryCounts()` silently returns `0` when a `Promise.allSettled` count query rejects | **Low** | `src/lib/appwrite/enquiries.js` | A transient Appwrite error causes a status card to display `0` instead of indicating unavailable/null count. |
| **P5-4-04** | Out-of-range `page` in non-search mode returns `enquiries: []` while clamping `pagination.page` to `totalPages` | **Low** | `src/lib/appwrite/enquiries.js` | If `page > totalPages` (e.g., after deletions), `offset` exceeds `total`, returning empty `enquiries` while claiming `page: totalPages`. |
| **P5-4-05** | Appwrite `Query.search` is not substring-equivalent to current JS search | **Informational** | `src/lib/appwrite/enquiries.js` | `node-appwrite@32.3.0` supports `Query.search`, `Query.contains`, and `Query.or`, but `Query.search` requires `fulltext` schema indexes and token-based matching (breaking partial phone/email substring search). Bounded 1,000-row cursor scan with `searchTruncated` remains the safest approach without schema changes. |

---

## 4. Recommended Implementation Strategy (Pending Approval)

1. **Frontend Debounce & Request Cancellation (`AdminEnquiriesClient.js`):**
   - Add a `300ms` debounce for `search` input changes and `AbortController` cancellation for superseded `GET /api/admin/enquiries` requests.
   - Reset `page` to `1` on filter/sort/search changes cleanly.
2. **Optional `includeSummary` Flag (`enquiries.js`, `api/admin/enquiries/route.js`, `AdminEnquiriesClient.js`):**
   - Default `includeSummary = true` (100% backward-compatible for external callers).
   - Pass `includeSummary=false` from `AdminEnquiriesClient` during page navigation, sort changes, and search typing (keeping `includeSummary=true` on initial mount and after `handleStatusChange()`), eliminating 5 Appwrite DB calls per search/pagination action.
3. **Honest Summary Error Handling & Out-of-Range Page Clamp (`enquiries.js`):**
   - Return `null` (with `partial: true`) instead of `0` when an individual count query rejects in `getEnquirySummaryCounts()`.
   - In non-search pagination, if `safePage > totalPages` and `total > 0`, fetch the clamped `totalPages` slice so `enquiries` and `pagination.page` never disagree.
4. **Keep 1,000-Record Bounded Cursor Search & 5 Summary Queries:**
   - Preserve exact substring search, `searchTruncated` / `scannedLimit`, and exact status counts (including `CANCELLED` in `total`) without Appwrite schema changes.

