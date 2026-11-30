# Phase 6.4: Image and Asset Delivery Report
## MotherWood Toys | Next/Image, Appwrite Storage & Format Optimization

**Audit Date:** 2026-11-29  
**Source Inspected:** `next.config.mjs`, `src/lib/appwrite/storage.js`, `src/components/HeroSection.js`, `src/components/ProductCard.js`, `src/components/ProductGallery.js`

---

## 1. Current Delivery Architecture
- **`next.config.mjs:43-56`:** Configures `remotePatterns` for `https://sgp.cloud.appwrite.io/v1/storage/buckets/**` and `https://cloud.appwrite.io/v1/storage/buckets/**`. Uses Next.js default `formats: ['image/webp']` (AVIF not enabled).
- **LCP Prioritization:** `HeroSection.js:36,52` and `ProductGallery.js:19` set `priority` on above-the-fold LCP images.
- **Thumbnail Sizing:** `ProductGallery.js:44` sets `sizes="80px"` (added in Phase 6.2).
- **Private Attachments:** Proxied through `/api/admin/enquiries/[id]/attachments/[fileId]` (never passed through `next/image` public optimizer).

---

## 2. Recommendations (Stage C — Require Approval Before Production Change)
1. **Enable AVIF + WebP in `next.config.mjs`:** Add `formats: ['image/avif', 'image/webp']` under `images` to reduce image transfer sizes by ~15–30% for modern browsers (especially impactful for Mobile Slow 4G LCP).
2. **Avoid Duplicate Transformations:** Keep Appwrite Storage `/view` URLs as source for `next/image` rather than chaining Appwrite preview resizing + Next.js optimization.

