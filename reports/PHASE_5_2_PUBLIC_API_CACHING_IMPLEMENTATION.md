# Phase 5 Stage 5.2: Public API and Caching Implementation

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Next.js Version:** `16.4.6` (`cacheComponents: true`)

---

## 1. Files Inspected & Modified

### New File
- `src/lib/appwrite/cachedPublic.js` — `"use cache"` wrappers for published products, Instagram posts, and short-TTL workshops.

### Modified Files
- `src/app/api/settings/route.js` — routed through `getCachedPublicSettings()` + `s-maxage=60, stale-while-revalidate=300`.
- `src/app/api/instagram/route.js` — routed through `getCachedPublicInstagramPosts()` + `s-maxage=60, stale-while-revalidate=300` (with `no-store` fallback on error).
- `src/app/api/workshops/route.js` — routed through `getCachedPublicWorkshops()` + `s-maxage=30, stale-while-revalidate=30` (with `no-store` fallback on error).
- `src/app/products/[slug]/page.js` — routed through `getCachedPublishedProductBySlug(slug)` with fallback to static `catalogueProduct`.
- `src/lib/appwrite/products.js`, `instagram.js`, `workshops.js` — added `{ throwOnError = false }` option so `"use cache"` functions throw on Appwrite failure and never cache transient errors as empty results.
- Admin & registration mutation routes (targeted `revalidateTag(..., "max")` after successful DB write only):
  - `src/app/api/admin/products/route.js` (`POST`)
  - `src/app/api/admin/products/[id]/route.js` (`PATCH`, `DELETE`)
  - `src/app/api/admin/products/[id]/images/route.js` (`POST`, `DELETE`)
  - `src/app/api/admin/instagram/route.js` (`POST`)
  - `src/app/api/admin/instagram/[id]/route.js` (`PATCH`, `DELETE`)
  - `src/app/api/admin/instagram/[id]/image/route.js` (`POST`)
  - `src/app/api/admin/workshops/route.js` (`POST`)
  - `src/app/api/admin/workshops/[id]/route.js` (`PATCH`, `DELETE`)
  - `src/app/api/admin/workshops/[id]/image/route.js` (`POST`)
  - `src/app/api/admin/workshops/[id]/registrations/[registrationId]/route.js` (`PATCH`)
  - `src/app/api/workshops/[id]/registrations/route.js` (`POST`)

---

## 2. Caching Implementation Details, Tags & TTLs

| Function / Route | Directive & Tags | TTL (`cacheLife` / `Cache-Control`) | Error Behavior |
|---|---|---|---|
| `getCachedPublicSettings()` (`/api/settings`) | `"use cache"`, `cacheTag("site-settings")` | `cacheLife("minutes")` + `s-maxage=60, stale-while-revalidate=300` | Returns allowlisted public keys only |
| `getCachedPublishedProductBySlug(slug)` (`/products/[slug]`) | `"use cache"`, `cacheTag("products", "product-${slug}")` | `cacheLife("minutes")` | Throws on Appwrite error so failure is not cached; page falls back to static catalogue |
| `getCachedPublicInstagramPosts()` (`/api/instagram`) | `"use cache"`, `cacheTag("instagram")` | `cacheLife("minutes")` + `s-maxage=60, stale-while-revalidate=300` | Throws on Appwrite error; route returns `[]` with `Cache-Control: no-store` |
| `getCachedPublicWorkshops()` (`/api/workshops`) | `"use cache"`, `cacheTag("workshops")` | `cacheLife({ stale: 30, revalidate: 30, expire: 60 })` + `s-maxage=30, stale-while-revalidate=30` | Throws on Appwrite error; route returns `[]` with `Cache-Control: no-store` |

---

## 3. Public / Private Separation & Workshop Availability Protection

- **Private Data Untouched:** All `/api/admin/**` routes preserve `requireAdmin()`, `verifyAdminCsrfOrigin()`, and `Cache-Control: private, no-store`. Private `enquiries`, `enquiry_notes`, `workshop_registrations`, and `ref-*` files are never cached.
- **Workshop Seat Overselling Protection:** `/api/workshops` uses a short 30s TTL and is invalidated immediately on workshop/registration mutations (`revalidateTag("workshops", "max")`). Authoritative seat reservation in `createPublicWorkshopRegistration()` continues to execute atomically inside an Appwrite `TablesDB` transaction (`incrementRowColumn` with `max: capacity`), so stale UI counts can never cause overselling.

---

## 4. Cross-Instance Invalidation Assessment & Limitations

- **Vercel Deployment:** Next.js `use cache` + `revalidateTag(tag, "max")` integrates with Vercel's distributed Data Cache across serverless instances.
- **Limitations:**
  - Live authenticated admin cache invalidation was not executed against production (verified via code inspection and successful `next build` route compilation).
  - HTTP `s-maxage` CDN responses on `/api/workshops` (30s) and `/api/settings` / `/api/instagram` (60s) may serve stale edge responses for up to 30–60s after `revalidateTag` until the edge TTL expires.

