# Phase 5: Caching Strategy

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Public vs. private data classification, P4-04 analysis, TTLs, and cache invalidation.

---

## 1. Data Classification & Strict Boundaries

- **Public Cacheable Data:** Published products & product images, published Instagram posts, public site settings (`SETTINGS_DEFINITIONS.public`), published workshop metadata (excluding live seat counts if cached long-term).
- **Strictly Non-Cacheable (Shared/Public Caches Forbidden):**
  - All `/api/admin/**` routes (must preserve `Cache-Control: private, no-store`).
  - `enquiries`, `enquiry_notes`, `workshop_registrations`, and `ref-*` private customer attachments.

---

## 2. Current vs. Recommended Caching Strategy

| Resource / Endpoint | Current Behavior | Recommended Strategy | Recommended TTL | Invalidation Mechanism |
|---|---|---|---|---|
| `site_settings` (`/api/settings`) | `layout.js` uses `getCachedPublicSettings()`, but `GET /api/settings` calls uncached `getPublicSettings()` | Route `GET /api/settings` through `getCachedPublicSettings()` (`"use cache"`, `cacheTag("site-settings")`) | `cacheLife("minutes")` (5–15 min) | Existing `revalidateTag("site-settings", "max")` in `PATCH /api/admin/settings` |
| Published Products (`/products/[slug]`) | Uncached `getPublishedProductBySlug()` (1.25s P50) | Wrap in `use cache` with `cacheTag("products", "product-${slug}")` | `cacheLife("minutes")` (5–15 min) | Call `revalidateTag("products", "max")` on admin product/image create, update, delete |
| Published Instagram (`/api/instagram`) | Uncached `listPublicInstagramPosts()` (553ms P50) | Wrap in `use cache` with `cacheTag("instagram")` + `s-maxage=60, stale-while-revalidate=300` | 1–5 min | Call `revalidateTag("instagram", "max")` on admin Instagram create/update/delete/image |
| Published Workshops (`/api/workshops`) | Uncached `listPublicWorkshops()` (685ms P50) | Cache workshop catalog metadata briefly (e.g. `s-maxage=30, stale-while-revalidate=60` or 60s tag) **OR** keep seat availability fresh on registration modal open | 30–60s max (never long TTL on `seatsRemaining`) | Call `revalidateTag("workshops", "max")` on admin workshop mutations & public registration |
| `/api/health/appwrite` | 15s in-memory TTL cache + `s-maxage=15` | Keep as-is | 15s healthy / 5s error | Automatic TTL expiry |

### Data Consistency & Overselling Safeguard
- **Workshop Seat Availability:** Even if `/api/workshops` is cached for 30–60s, `createPublicWorkshopRegistration()` **always** enforces capacity atomically inside an Appwrite `TablesDB` transaction (`incrementRowColumn` with `max: capacity`), so stale UI seat counts can **never** cause overselling.
- **No Unnecessary Redis Cost:** Using Next.js `"use cache"` / `cacheTag` + `revalidateTag` avoids adding Redis read/write costs for public catalog caching.

