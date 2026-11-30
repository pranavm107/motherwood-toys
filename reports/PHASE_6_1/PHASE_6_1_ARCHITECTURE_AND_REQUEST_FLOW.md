# Phase 6.1: Architecture and Request Flow
## MotherWood Toys | System Topology, Caching Layers & Bottleneck Map

**Audit Date:** 2026-11-29  
**Source Verification:** `src/app/**`, `src/components/**`, `src/lib/**`, `next.config.mjs`

---

## 1. Current System Architecture

MotherWood Toys uses a **stateless serverless architecture** on Vercel (`Next.js 16.4.6` App Router, `react@19.3.0`, Turbopack) with two primary managed cloud backends:
1. **Appwrite Cloud (`sgp.cloud.appwrite.io/v1`):** TablesDB (8 tables, 61 columns, 28 indexes), Storage (`motherwood_media` bucket), and Account/Users authentication.
2. **Upstash Redis (REST API):** Distributed sliding-window rate limiting (`@upstash/ratelimit`) and duplicate-submission guards (`SET NX EX`). **Not used for application data caching.**

```mermaid
flowchart TB
    User["Browser / Client"] -->|"HTTPS"| Edge["Vercel Edge Network (CDN)"]
    Edge -->|"Static / Prerendered / Edge-Cached"| Cache["Vercel Edge & Data Cache"]
    Edge -->|"Dynamic SSR / API Routes (30 route files)"| Fn["Vercel Serverless Functions (Node.js)"]
    User -->|"Public Images (prd-, wrk-, igg-)"| AppwriteStorage["Appwrite Storage /v1/storage/.../view"]
    User -->|"Next/Image Optimized"| Edge
    Fn -->|"node-appwrite@32.3.0 (undici.fetch)"| AppwriteDB["Appwrite Cloud TablesDB & Account"]
    Fn -->|"node-appwrite@32.3.0"| AppwriteStorage
    Fn -->|"@upstash/redis (Rate Limit & Dedupe Only)"| Upstash["Upstash Redis"]
    CI["GitHub Actions / Offline CLI"] -->|"AES-256-GCM Backup"| GDrive["Google Drive API (googleapis)"]
    CI -->|"Read/Restore"| AppwriteDB
```

---

## 2. Browser-to-Next.js Request Flow

1. **Security Headers (`next.config.mjs:1-73`):** Every route receives `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` (allowing `sgp.cloud.appwrite.io` and `cloud.appwrite.io` in `img-src` and `connect-src`). All `/api/admin/:path*` routes receive `Cache-Control: private, no-store`.
2. **No `middleware.js` / `proxy.js`:** There is no global edge middleware; all auth/rate-limiting runs inside individual route handlers.
3. **Public Pages:**
   - `/` (`src/app/page.js`): Renders `RootLayout` (calls `getCachedPublicSettings()`), static `PRODUCTS` in `CollectionShowcase` + `ProductCatalogGrid` (no separate `/products` index page), and client-fetched `InstagramSection` (`useEffect` -> `GET /api/instagram`).
   - `/products/[slug]` (`src/app/products/[slug]/page.js`): Uses `generateStaticParams()` for 8 slugs + `<Suspense>` boundary resolving `getCachedPublishedProductBySlug(slug)` with fallback to `src/data/products.js`.
   - `/privacy-policy` (`src/app/privacy-policy/page.js`): Server component reading `getCachedPublicSettings()`.
4. **Admin Pages (`/admin/*`):**
   - `src/app/admin/layout.js` wraps pages in `AdminShell` (`"use client"`).
   - All 6 admin pages export `export const instant = false;` and delegate data fetching to `*Client.js` components.

---

## 3. Caching Architecture: Five Distinct Layers

### A. Next.js Application / Data Cache (`"use cache"`)
- Enabled via `cacheComponents: true` (`next.config.mjs:74`).
- Used in `src/lib/appwrite/cachedSettings.js` (`getCachedPublicSettings`, tag `"site-settings"`, `cacheLife("minutes")`) and `src/lib/appwrite/cachedPublic.js` (`getCachedPublishedProductBySlug` -> `"products"` / `"minutes"`, `getCachedPublicInstagramPosts` -> `"instagram"` / `"minutes"`, `getCachedPublicWorkshops` -> `"workshops"` / `30s`).
- Invalidated on admin/registration mutations via `revalidateTag(..., "max")`.

### B. Next.js Route Response Caching
- **Pages:** `/` and `/products/[slug]` are eligible for static/partial prerendering (`partialPrefetching: true`, `generateStaticParams()`).
- **API Route Handlers:** Route handlers (`src/app/api/**/route.js`) do **not** cache `NextResponse` objects via Next.js route caching; instead, public `GET` routes call `"use cache"` data helpers (`cachedPublic.js`, `cachedSettings.js`) and emit `Cache-Control` headers. Note: static `GET` handlers without dynamic inputs (`/api/settings`, `/api/instagram`) were observed as `x-vercel-cache: PRERENDER` in production probes.

### C. Vercel CDN Caching
- Controlled by `Cache-Control` (`s-maxage`, `stale-while-revalidate`) emitted by origin responses and Vercel build prerendering.
- Observed `x-vercel-cache` values in `smoke-benchmark-2026-11-29T08-55-27-016Z.json`: `PRERENDER`, `HIT`, `MISS` (`REVALIDATED` not observed in that 5-run sample).
- **Important:** An observed `PRERENDER` or `HIT` at the Edge CDN proves the Edge node served a cached response—it does **not** prove every underlying database operation is independently cached on origin misses (e.g., `/api/workshops/[id]` is uncached).

### D. Browser Caching
- Public APIs emit `Cache-Control: public, max-age=0, s-maxage=..., stale-while-revalidate=...` (`max-age=0` forces browser revalidation while allowing CDN reuse).
- `/api/admin/:path*` and private attachment/CSV responses emit `Cache-Control: private, no-store`.
- `/_next/static/*` assets and `next/image` assets use standard Next.js immutable/cacheable headers.

### E. Upstash Redis Caching
- **NO.** Upstash Redis is **not** used for application data caching. It is used exclusively for sliding-window rate limiting (`@upstash/ratelimit`) and 60-second duplicate-submission prevention (`SET NX EX`) in `src/lib/rateLimit.js`.

### Cache Classification Matrix

| Resource | Next.js Data Cache | Route Response Cache | Vercel CDN Cache | Browser Cache | Redis Cache |
|---|---|---|---|---|---|
| **Homepage (`/`)** | **CONDITIONAL** (`getCachedPublicSettings`) | **YES** (Prerendered / `cacheComponents`) | **YES** (`PRERENDER` / `HIT`) | **CONDITIONAL** (`max-age=0, must-revalidate`) | **NO** |
| **Product detail (`/products/[slug]`)** | **YES** (`getCachedPublishedProductBySlug`) | **YES** (`generateStaticParams` + `<Suspense>`) | **YES** (`PRERENDER` / `HIT`) | **CONDITIONAL** (`max-age=0, must-revalidate`) | **NO** |
| **Product catalogue (on `/`, static `PRODUCTS`)** | **NOT APPLICABLE** (Static TS/JS import) | **YES** (Part of `/` prerender) | **YES** (Part of `/`) | **CONDITIONAL** (Part of `/`) | **NO** |
| **Public settings API (`/api/settings`)** | **YES** (`getCachedPublicSettings`) | **CONDITIONAL** (`PRERENDER` observed) | **YES** (`s-maxage=60, swr=300`) | **NO** (`max-age=0`) | **NO** |
| **Instagram API (`/api/instagram`)** | **YES** (`getCachedPublicInstagramPosts`) | **CONDITIONAL** (`PRERENDER` observed) | **YES** (`s-maxage=60, swr=300`) | **NO** (`max-age=0`) | **NO** |
| **Workshops API (`/api/workshops`)** | **YES** (`getCachedPublicWorkshops`, 30s) | **NO** (Dynamic route) | **YES** (`s-maxage=30, swr=30`) | **NO** (`max-age=0`) | **NO** |
| **Workshop detail API (`/api/workshops/[id]`)** | **NO** (Direct Appwrite read) | **NO** | **NO** (No `Cache-Control` header) | **NO** | **NO** |
| **Admin APIs (`/api/admin/*`)** | **NO** | **NO** | **NO** (`private, no-store`) | **NO** (`private, no-store`) | **NO** |
| **Private attachments (`/api/admin/enquiries/[id]/attachments/[fileId]`)** | **NO** | **NO** | **NO** (`private, no-store`) | **NO** (`private, no-store`) | **NO** |

### Security Guarantees Confirmed
- All `/api/admin/*` routes enforce `Cache-Control: private, no-store` (`next.config.mjs:64-71`).
- Customer PII (enquiries, workshop registrations) and private reference attachments (`ref-`) are never publicly cached.

---

## 4. Next.js-to-Appwrite & Upstash Redis Flows

Every server-side Appwrite call invokes `getAppwriteServer()` (`src/lib/appwrite/server.js:4-24`), instantiating `Client`, `TablesDB`, `Storage`, and `Users` per call using `APPWRITE_API_KEY`. `withReadTimeout()` (`src/lib/appwrite/readTimeout.js`) bounds caller wait to `5,000 ms` (session/health) or `8,000 ms` (DB reads) via `Promise.race`, without `AbortSignal` cancellation (`node-appwrite@32.3.0`).

```mermaid
flowchart LR
    Req["POST /api/enquiries or<br/>POST /api/workshops/:id/registrations or<br/>POST /api/admin/auth/login"] --> IP["getTrustedClientIp()"]
    IP --> Hash["SHA-256 Hash (No PII in Redis)"]
    Hash --> RL["enforceRateLimit() -> Upstash Ratelimit"]
    RL -->|"Missing Config or Redis Error/Timeout (Prod)"| Fail503["HTTP 503 Fail-Closed"]
    RL -->|"Limit Exceeded (5 / 15m)"| Fail429["HTTP 429 Too Many Requests"]
    RL -->|"Allowed"| Dedupe["checkDuplicateSubmission() -> SET NX EX 60s"]
    Dedupe -->|"Already Exists"| Fail409["HTTP 409 Conflict"]
    Dedupe -->|"OK"| Appwrite["Proceed to Appwrite Write"]
```

---

## 5. Authentication & Storage Flows

- **Admin Auth:** `POST /api/admin/auth/login` uses Upstash (`admin_login`: 5 / 15m per `IP:email`) + Appwrite `/account/sessions/email` (`8,000 ms` timeout) and sets `HttpOnly`, `SameSite=Lax`, `Secure` cookie `a_session_<projectId>`. `requireAdmin()` (`adminAuth.js:124-224`) verifies CSRF origin (for cookie-auth unsafe methods) and calls `account.get()` (`5,000 ms` timeout) on every admin API request.
- **Storage:** Public images (`prd-`, `wrk-`, `igg-`) are served directly from Appwrite Storage or `next/image`. Private reference files (`ref-`, ≤5 MB) are proxied through authenticated admin routes via `storage.getFileDownload()`.
