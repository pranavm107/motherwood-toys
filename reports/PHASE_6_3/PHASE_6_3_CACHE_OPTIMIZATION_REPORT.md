# Phase 6.3: Cache Optimization Report
## MotherWood Toys | Server-Side Caching, CDN Headers & Invalidation

**Date:** 2026-11-29

---

## 1. Five-Layer Cache Separation

1. **Next.js Data Cache (`"use cache"`):** `cachedSettings.js` (`site-settings`, `minutes`) and `cachedPublic.js` (`products`, `instagram`, `workshops`).
2. **Next.js Route/Prerender Cache:** `/api/settings`, `/api/instagram`, `/privacy-policy`, `/products/[slug]` (`○`/`◐`).
3. **Vercel CDN Cache:** Controlled via `Cache-Control: public, max-age=0, s-maxage=..., stale-while-revalidate=...`.
4. **Browser Cache:** `max-age=0` on public APIs; `private, no-store` on all `/api/admin/*`.
5. **Upstash Redis:** **Not used for application data caching** (rate limiting & 60s deduplication only).

---

## 2. Implemented Cache Improvements

1. **`GET /api/workshops/[id]` (`src/app/api/workshops/[id]/route.js`, `cachedPublic.js`, `workshops.js`):**
   - Added `getCachedPublicWorkshopBySlug(slug)` using `"use cache"`, `cacheTag("workshops", "workshop-" + normalizedSlug)`, `cacheLife({ stale: 30, revalidate: 30, expire: 60 })`, and `withReadTimeout(..., 8000ms)` with `throwOnError: true`.
   - `200` responses emit `Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=30`. `404` and `503` responses emit `Cache-Control: no-store`.
   - **Invalidation:** Existing `revalidateTag("workshops", "max")` in `POST /api/workshops/[id]/registrations` and admin workshop/registration mutations automatically invalidates `getCachedPublicWorkshopBySlug` as well.
   - **Measured Impact:** Local warm P50 dropped from **`107.64 ms` -> `1.66 ms` (-98.5%)** and warm P95 from **`219.87 ms` -> `3.37 ms` (-98.5%)**.
2. **`getCachedPublicSettings()` Resilience (`settings.js`, `cachedSettings.js`, `layout.js`, `privacy-policy/page.js`, `api/settings/route.js`):**
   - Added `{ throwOnError = false }` to `getAllSettings()` / `getPublicSettings()`, and passed `{ throwOnError: true }` inside `getCachedPublicSettings()` wrapped in `withReadTimeout`.
   - Transient Appwrite failures are no longer cached as default settings for `"minutes"`; callers catch errors and gracefully fall back to `getDefaultPublicSettings()` (with `Cache-Control: no-store` on `/api/settings`).

