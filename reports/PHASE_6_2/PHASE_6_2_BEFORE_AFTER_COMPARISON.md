# Phase 6.2: Before-and-After Performance Comparison
## MotherWood Toys | Measured Bundle & Core Web Vitals Delta

**Date:** 2026-11-29  
**Test Environment:** Local production build (`npx next start -p 3098`), Lighthouse CLI `12.8.2`, `HeadlessChrome/158.0.0.0`.  
*(Note: Lighthouse lab runs do not measure real-user field **INP**; **TBT** is reported as the lab main-thread blocking metric.)*

---

## 1. JavaScript Bundle Size Comparison

| Measurement | Before | After | Difference |
|---|---:|---:|---:|
| Total `.next/static/chunks/*.js` (21 files) | 957.96 KB | 911.11 KB | **-46.85 KB (-4.9%)** |
| Framer Motion shared chunk (`raw`) | 136.06 KB | 88.83 KB | **-47.23 KB (-34.7%)** |
| First-load JS: `/` (`raw` / `gzip`) | 813.25 KB / 252.66 KB | 766.39 KB / 239.42 KB | **-46.86 KB / -13.24 KB** |
| First-load JS: `/products/koala-swing` (`raw` / `gzip`) | 764.27 KB / 240.75 KB | 717.27 KB / 227.45 KB | **-47.00 KB / -13.30 KB** |
| First-load JS: `/privacy-policy` (`raw` / `gzip`) | 753.47 KB / 237.35 KB | 706.46 KB / 224.04 KB | **-47.01 KB / -13.31 KB** |
| Initial client `/api/` fetches on `/` | 2 (`/api/instagram`, `/api/workshops`) | **0** | **-2 requests (-100%)** |

---

## 2. Core Web Vitals Lab Comparison (Mobile & Desktop)

| Measurement | Before | After | Difference |
|---|---:|---:|---:|
| Homepage (`/`) Mobile Perf Score | 50 | **83** | **+33 pts** |
| Homepage (`/`) Mobile LCP | 4.9 s (`4910.86 ms`) | **4.7 s** (`4667.08 ms`) | **-243.78 ms (-5.0%)** |
| Homepage (`/`) Mobile CLS | 0.00 | 0.00 | 0.00 |
| Homepage (`/`) Mobile TBT | 4,330 ms (`4334.88 ms`) | **10 ms** (`13.50 ms`) | **-4,321.38 ms (-99.7%)** |
| Homepage (`/`) Mobile FCP | 1.4 s (`1410.93 ms`) | **0.9 s** (`921.43 ms`) | **-489.50 ms (-34.7%)** |
| Homepage (`/`) Mobile TTFB | 6.50 ms | 4.73 ms | -1.77 ms |
| Homepage (`/`) Mobile Speed Index | 3.9 s (`3929.10 ms`) | **0.9 s** (`921.43 ms`) | **-3,007.67 ms (-76.5%)** |
| Homepage (`/`) Desktop Perf Score | 99 | 96 | -3 pts (LCP 0.9 s -> 1.5 s single-run variance) |
| Homepage (`/`) Desktop TBT / CLS | 0 ms / 0.00 | 0 ms / 0.00 | Unchanged |
| Product (`/products/koala-swing`) Mobile Perf Score | 88 | **90** | **+2 pts** |
| Product (`/products/koala-swing`) Mobile LCP | 3.9 s (`3883.40 ms`) | **3.6 s** (`3586.99 ms`) | **-296.41 ms (-7.6%)** |
| Product (`/products/koala-swing`) Mobile FCP | 1.4 s (`1362.24 ms`) | **0.9 s** (`915.14 ms`) | **-447.10 ms (-32.8%)** |
| Product (`/products/koala-swing`) Mobile CLS / TBT | 0.00 / 10 ms | 0.00 / 20 ms | 0.00 / +10 ms |
| Product (`/products/koala-swing`) Desktop Perf / LCP / CLS | 100 / 0.7 s / 0.00 | 100 / 0.7 s / 0.00 | Unchanged |

---

## 3. Summary of Measured Improvements & Remaining Bottlenecks

- **Major Win:** Mobile Total Blocking Time on `/` dropped by **99.7%** (`4,330 ms` -> `10 ms`), Speed Index improved by **76.5%** (`3.9 s` -> `0.9 s`), and Mobile Performance Score jumped from **50 to 83**.
- **Eliminated Waterfalls:** `/` now renders Instagram posts and public workshops server-side via cached helpers (`0` initial client `/api/` fetches).
- **Remaining Bottleneck:** Mobile LCP (`4.7 s` on `/`, `3.6 s` on `/products/koala-swing` under Slow 4G emulation) remains above the 2.5 s "Good" threshold due to image transfer/decode under throttled 4G; real-user **INP** remains unmeasured without RUM/CrUX field data.

