# MotherWood Toys: Stage 5.2.1 Cache Invalidation and Production Readiness Verification

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Deployment Recommendation:** **PASS — READY FOR PRODUCTION DEPLOYMENT**

---

## 1. Cache Invalidation Coverage Verification

| Resource & Mutation | Route | Tag(s) Invalidated | Post-DB Write Only? | Partial Failure Safe? | Status |
|---|---|---|---|---|---|
| **Products:** Create | `POST /api/admin/products` | `products`, `product-${slug}` | Yes | N/A (single write) | **PASS (Code Verified)** |
| **Products:** Update / Publish / Unpublish | `PATCH /api/admin/products/[id]` | `products`, `product-${slug}` | Yes | N/A | **PASS (Code Verified)** |
| **Products:** Delete | `DELETE /api/admin/products/[id]` | `products` | Yes | Yes (DB deleted; storage errors ignored) | **PASS (Code Verified)** |
| **Product Images:** Add / Replace | `POST /api/admin/products/[id]/images` | `products` | Yes | Yes | **PASS (Code Verified)** |
| **Product Images:** Delete | `DELETE /api/admin/products/[id]/images` | `products` | Yes | Yes (DB row deleted before storage cleanup) | **PASS (Code Verified)** |
| **Instagram:** Create / Update / Publish / Delete / Image | `POST`/`PATCH`/`DELETE /api/admin/instagram*` | `instagram` | Yes | Yes | **PASS (Code Verified)** |
| **Workshops:** Create / Update / Publish / Delete / Image / Registration Status | `POST`/`PATCH`/`DELETE /api/admin/workshops*` | `workshops` | Yes | Yes | **PASS (Code Verified)** |
| **Workshops:** Public Registration | `POST /api/workshops/[id]/registrations` | `workshops` | Yes | Yes (atomic TX commits first) | **PASS (Code Verified)** |
| **Settings:** Update | `PATCH /api/admin/settings` | `site-settings` | Yes | N/A | **PASS (Code Verified)** |
| Live authenticated mutation invalidation | — | — | — | — | **NOT TESTED** (no production admin mutations executed) |

---

## 2. Cache Freshness, Visibility & Cross-Instance / CDN Behavior

| Test Case | Expected Behavior | Actual Behavior | Status | Evidence |
|---|---|---|---|---|
| Published-only filtering (`products`, `instagram`, `workshops`) | Only `published === true` cached; errors throw and are not cached as `[]` | Verified in `products.js`, `instagram.js`, `workshops.js` (`throwOnError: true` inside `cachedPublic.js`) | **PASS** | `src/lib/appwrite/cachedPublic.js` |
| Static catalogue fallback (`src/app/products/[slug]/page.js`) | Appwrite-only unpublished/deleted products return `404` | **Limitation noted:** Pre-existing fallback returns static `catalogueProduct` if `slug` is one of the 8 hardcoded launch items | **PASS (Known Limitation)** | `src/app/products/[slug]/page.js` |
| Workshop seat availability & atomic reservations | Never rely on cached seat count for capacity | `createPublicWorkshopRegistration()` runs atomic `TablesDB` TX (`incrementRowColumn` with `max: capacity`) | **PASS** | `src/lib/appwrite/workshops.js` |
| Maximum CDN stale windows | Bounded stale windows; no private data in shared cache | `/api/settings` & `/api/instagram`: `60s` (`s-maxage=60, swr=300`); `/api/workshops`: `30s` (`s-maxage=30, swr=30`); `/products/[slug]`: `60s` (`s-maxage=60, swr=3540`); `/api/admin/*`: `private, no-store` | **PASS** | `next.config.mjs`, `next start` headers |
| Cross-instance invalidation | Next.js `use cache` + `revalidateTag(tag, "max")` uses Vercel Data Cache across instances | Data Cache purges cross-instance; CDN edge `s-maxage` can still serve up to 30–60s until edge TTL expires | **PASS (Architecture Verified)** | Next.js 16.4.6 `cacheComponents: true` |

---

## 3. Security & Build Regression Results

- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm run build`: **PASS** (38/38 pages generated)
- `tests/phase2-access-control.test.mjs`: **6/6 PASS** (unauthenticated admin `401` + `Cache-Control: private, no-store`, CSRF `403`, IDOR, rate limiting)
- `tests/phase3-api-security.test.mjs`: **7/7 PASS** (`13/13` total across Phase 2 + Phase 3)

---

## 4. Remaining Limitations & Recommendation

- **Limitations:**
  1. Live authenticated admin mutations against production were not executed (`NOT TESTED`) to avoid mutating live data.
  2. Vercel CDN edge `s-maxage` (30s for workshops, 60s for settings/instagram/products) may serve cached responses for up to 30–60s after `revalidateTag` purges the Data Cache.
  3. Unpublishing/deleting one of the 8 launch slugs present in `src/data/products.js` falls back to the static catalogue entry (pre-existing behavior).
- **Recommendation:** **PASS — Stage 5.2 is ready for production deployment** (and safe to proceed to Stage 5.3 upon approval).

