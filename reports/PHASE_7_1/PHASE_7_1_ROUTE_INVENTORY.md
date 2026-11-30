# Phase 7.1: Verified Route Inventory for k6
## MotherWood Toys | Pages & API Endpoints

**Date:** 2026-11-29

- **Public Pages:** `/` (homepage), `/products/[slug]` (8 verified slugs in `src/data/products.js`), `/privacy-policy`.
- **Public Read APIs:** `/api/settings` (`GET`), `/api/instagram` (`GET`), `/api/workshops` (`GET`), `/api/workshops/[id]` (`GET`), `/api/health/appwrite` (`GET`).
- **Public Write APIs (Rate-Limited `5 / 15m` per IP + `SET NX EX 60s`):** `/api/enquiries` (`POST`), `/api/workshops/[id]/registrations` (`POST`).
- **Admin Auth & Read APIs:** `/api/admin/auth/login` (`POST`, `5 / 15m` per `IP:email`), `/api/admin/overview` (`GET`), `/api/admin/products` (`GET`), `/api/admin/enquiries` (`GET`), `/api/admin/workshops` (`GET`).
- **Total Verified API Surface:** 30 `route.js` files, 30 unique URL patterns, 46 HTTP methods.

