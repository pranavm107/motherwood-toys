# MotherWood Toys — Phase 5 Stage 5.4 Performance Comparison

**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Stage:** 5.4 – Admin Enquiry Optimization (P5-03 & P4-03)

---

## 1. Appwrite Database Query Reduction

| User Action | Before Stage 5.4 (Queries per Action) | After Stage 5.4 (Queries per Action) | Reduction |
| --- | --- | --- | --- |
| Initial `/admin/enquiries` load | 6+ (1 data + 5 summary + product lookup) | 6+ (`includeSummary=true`) | 0% (baseline preserved) |
| Pagination (`Prev` / `Next`) | 6+ (1 data + 5 summary) | 1+ (`includeSummary=false`, 0 summary queries) | **-5 summary queries (-83% on non-product pages)** |
| Filter or Sort change | 6+ (1 data + 5 summary) | 1+ (`includeSummary=false`, 0 summary queries) | **-5 summary queries (-83% on non-product pages)** |
| Typing 6-character search query (e.g. `"mother"`) | 6 separate API calls x (scan + 5 summary) = **30+ summary queries + 6 scans** | 1 debounced API call (`300ms`) with `includeSummary=false` = **0 summary queries + 1 scan** | **-100% summary queries; ~83% fewer scans** |
| Admin status mutation (`PATCH`) + refresh | 1 PATCH + 6+ refresh | 1 PATCH + 6+ refresh (`includeSummary=true`, immediate) | Fresh counts preserved |

---

## 2. Correctness & Resilience Improvements

| Area | Before Stage 5.4 | After Stage 5.4 |
| --- | --- | --- |
| Rapid typing race conditions | Concurrent uncancelled `fetch` calls could resolve out of order and overwrite newer results | `AbortController` cancels prior in-flight requests; sequence counter drops any stale response |
| Summary query failure | Failed individual count defaulted to `0` silently | Failed count returns `null` with `partial: true`; UI displays `—` and an unavailability note |
| Out-of-range non-search page | `safePage > totalPages` returned empty rows with `page: safePage` | Clamps to `totalPages` and re-fetches final page when `total > 0` |
| Bounded 1,000-row search | 10 x 100 cursor scan + `searchTruncated` | Preserved unchanged |

