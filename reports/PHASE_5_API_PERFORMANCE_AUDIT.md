# Phase 5: API Performance and Latency Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Read-only latency baseline and bottleneck analysis across `src/app/api/**` and public SSR routes.

---

## 1. Measured Production Baseline (`https://motherwood-toys.vercel.app`)

Measured via 5 sequential read-only `GET` requests per endpoint (no load testing; admin endpoints not timed with authenticated sessions):

| Endpoint / Route | Status | Payload (Bytes) | Avg (ms) | P50 (ms) | P95 (ms) | DB Calls / Request |
|---|---|---|---|---|---|---|
| `/` (Homepage SSR/Static) | `200` | `151,136` | `204` | `100` | `613` | `0` when cached (`getCachedPublicSettings`) |
| `/products/koala-swing` | `200` | `86,799` | `1,954` | `1,251` | `4,975` | `2` sequential (`products` + `product_images`) |
| `/api/workshops` | `200` | `26` | `1,008` | `685` | `1,957` | `1`–`2` (`workshops` + `workshop_registrations`) |
| `/api/instagram` | `200` | `22` | `696` | `553` | `1,263` | `1` (`instagram_posts`) |
| `/api/settings` | `200` | `1,837` | `566` | `568` | `588` | `1` (`site_settings`, uncached) |
| `/api/health/appwrite` | `200` | `32` | `334` | `101` | `1,257` | `0` when warm (15s TTL cache), `1` on cold |
| `/api/admin/*` | `401` (unauth) | — | **NOT AVAILABLE** | **NOT AVAILABLE** | **NOT AVAILABLE** | 1–6+ (auth `Account.get()` + table queries) |

*(Note: P99 not separately computed from 5-sample low-volume probes; P95 reflects the slowest of 5 samples.)*

---

## 2. Complete API Route Inventory & Bottleneck Findings

| ID | Finding | Severity | Affected Route(s) | Evidence & Root Cause | Impact |
|---|---|---|---|---|---|
| **P5-01** | Uncached public Appwrite SSR & API reads incur ~550–1,950 ms P50 latency per request | **High** | `/products/[slug]`, `/api/workshops`, `/api/instagram`, `/api/settings` | Vercel (`bom1`) -> Appwrite (`sgp`) incurs ~500 ms per round-trip. `/api/settings` calls uncached `getPublicSettings()` instead of `getCachedPublicSettings()`; workshops, Instagram, and product detail pages have no cache layer. | Slow page loads (1.25s–4.97s on product pages) and unnecessary Appwrite read quota consumption. |
| **P5-02** | Over-fetching in `listImagesForProducts`, `getWorkshopSeatStats`, and `resolveProductsMap` | **Medium** | `src/lib/appwrite/products.js`, `workshops.js`, `enquiries.js` | Queries fetch 100–500 rows across the whole table and filter in JS instead of using `Query.equal("<fk>", ids)`. | Unbounded memory/CPU overhead and silent data truncation past 100/500 rows. |
| **P5-03** | Admin enquiry search & summary count inefficiencies | **Medium** | `src/lib/appwrite/enquiries.js` (`listAdminEnquiries`, `getEnquirySummaryCounts`) | Search fetches `Query.limit(100)` and filters in JS; `getEnquirySummaryCounts` executes 5 `listRows` calls per request. | Incomplete search results above 100 enquiries and 6+ Appwrite calls per admin page load. |
| **P5-04** | Sequential DB lookups in `listAdminWorkshops` & `getAdminEnquiry` | **Low** | `src/lib/appwrite/workshops.js`, `enquiries.js` | `getWorkshopSeatStats` runs after `[allWsRes, regTotalRes]`; `resolveProductsMap` runs after `getRow` (expected when FK isn't known upfront, but over-fetches). | Extra ~500 ms latency on admin requests. |

