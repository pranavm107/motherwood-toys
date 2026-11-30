# Phase 6.2: Frontend Performance Baseline Report
## MotherWood Toys | Bundle Analysis, Core Web Vitals Lab Baseline & Rendering Audit

**Audit Date:** 2026-11-29  
**Repository:** `/Users/pranavagneesh/motherwood-toys`  
**Framework:** Next.js `16.4.6` (Turbopack, `cacheComponents: true`, `partialPrefetching: true`), React `19.3.0`  
**Status:** Baseline recorded **prior to any Phase 6.2 source-code modifications**.

---

## 1. Initial JavaScript Bundle Analysis

Measured from `npm run build` (`next build`) and rendered route HTML `<script src="/_next/static/chunks/*.js">` tags on local `next start -p 3098`:

### 1.1 Overall Client Chunk Footprint
- **Total `.next/static/chunks/*.js`:** **21** files, **957.96 KB** (`980,948 B` raw)

### 1.2 Per-Route First-Load JavaScript

| Route | Status | HTML Size | Script Chunks | First-Load JS (Raw) | First-Load JS (Gzip) |
|---|---|---:|---:|---:|---:|
| `/` | 200 | 147.03 KB | 12 | **813.25 KB** | **252.66 KB** |
| `/products/koala-swing` | 200 | 74.72 KB | 11 | **764.27 KB** | **240.75 KB** |
| `/privacy-policy` | 200 | 47.25 KB | 10 | **753.47 KB** | **237.35 KB** |

### 1.3 Largest Shared Client Chunks
| Chunk File | Raw Size | Identified Libraries / Purpose |
|---|---:|---|
| `.next/static/chunks/3iz8_hoapa1o_.js` | 223.71 KB | `react-dom` client runtime |
| `.next/static/chunks/2fuxlcqleg9x-.js` | 165.89 KB | Next.js App Router / framework client runtime |
| `.next/static/chunks/2i50lklrp8b1i.js` | **136.06 KB** | **`framer-motion@14.14.0`** (full `motion` + `MotionConfig` imported via `MotionPrimitives.js`) |
| `.next/static/chunks/0cz1d0mv5g_q7.js` | 109.90 KB | Shared React/Next client runtime chunk |
| `.next/static/chunks/1kcwij318h9pe.js` | 50.00 KB | Shared Turbopack/Next runtime chunk |
| `.next/static/chunks/3es_-8uirx7qu.js` | 35.74 KB | `lucide-react` icons & shared UI utilities |

---

## 2. Core Web Vitals Lab Baseline (Lighthouse `12.8.2`)

### 2.1 Test Methodology & Environment
- **Tool:** Lighthouse CLI `12.8.2` against `HeadlessChrome/158.0.0.0`
- **Target:** Local production build (`npx next start -p 3098`)
- **Mobile Preset:** Lighthouse default mobile emulation (Moto G Power, Slow 4G throttling, 4x CPU slowdown)
- **Desktop Preset:** Lighthouse `--preset=desktop` (1350x940, broadband, 1x CPU)
- **Important Distinction:** Lighthouse metrics are **laboratory measurements**, not real-user field Core Web Vitals. **INP** is a field metric and is **unavailable** in lab runs; **TBT** is used as the lab proxy for main-thread blocking.
- **Route Scope:** `/` and `/products/koala-swing` (`/workshops` does not exist as a standalone route; workshops are rendered inside `CustomCreationsSection` on `/`).

### 2.2 Baseline Lab Metrics

| Route & Device | Perf Score | A11y Score | LCP | CLS | FCP | TTFB | TBT | Speed Index |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` (Mobile) | **50** | 100 | **4.9 s** (`4910.86 ms`) | `0.00` | 1.4 s | 6.50 ms | **4,330 ms** (`4334.88 ms`) | 3.9 s |
| `/` (Desktop) | **99** | 96 | 0.9 s (`864.83 ms`) | `0.00` | 0.4 s | 10.40 ms | 0 ms | 0.4 s |
| `/products/koala-swing` (Mobile) | **88** | 96 | **3.9 s** (`3883.40 ms`) | `0.00` | 1.4 s | 6.78 ms | 10 ms | 1.4 s |
| `/products/koala-swing` (Desktop) | **100** | 96 | 0.7 s (`743.32 ms`) | `0.00` | 0.2 s | 2.85 ms | 0 ms | 0.4 s |

- **LCP Elements Observed:**
  - `/`: Hero image `/images/products/montessori-swing/montessori-swing-1.jpg` (`next/image` with `priority`)
  - `/products/koala-swing`: Product image (`next/image` via `sgp.cloud.appwrite.io`)

---

## 3. Rendering & Loading Analysis (Ranked Bottlenecks)

1. **HIGH — Severe Mobile Main-Thread Blocking (`TBT = 4,330 ms` on `/`) & Full `framer-motion` Bundle (`136.06 KB`):**
   - `src/components/MotionPrimitives.js` imports `{ MotionConfig, motion } from "framer-motion"` and wraps `RootLayout` in `<MotionProvider>`, forcing the full `framer-motion` feature set onto every route and hydrating dozens of `motion.div` wrappers across the homepage.
   - Switching to `LazyMotion` + `domAnimation` + `m` reduces Framer Motion's client JS footprint while preserving all animations and `reducedMotion="user"`.
2. **HIGH — Over-Use of `"use client"` (27 of 28 components in `src/components/`):**
   - Static, non-interactive sections (`BrandSections.js`, `CustomCreationsSection.js` static shell, `Footer.js`, etc.) are marked `"use client"`, increasing hydration work on mobile.
3. **MEDIUM — Client-Side Fetch Waterfalls (`InstagramSection.js` & `PublicWorkshopsList.js`):**
   - Both components fetch `/api/instagram` and `/api/workshops` inside `useEffect` on mount rather than receiving initial cached server-side data from `src/app/page.js`.
4. **MEDIUM — Mobile LCP (`4.9 s` on `/`, `3.9 s` on `/products/koala-swing`):**
   - Driven on `/` by main-thread hydration blocking (`4.33 s` TBT) delaying paint/decode under 4x CPU throttling, and on `/products/koala-swing` by `ProductGallery.js` image `priority` / `fetchPriority` configuration.
5. **LOW — Accessibility (`96` on desktop `/` and `/products/koala-swing`):**
   - Minor contrast/aria audit items to inspect during Stage 8 validation without altering brand design.

