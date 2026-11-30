# Phase 6.4: Implementation Report
## MotherWood Toys | Stage A/B/C Execution & Production Recommendations

**Audit Date:** 2026-11-29

---

## 1. Stage A & Stage B Scope
- **Application Source Code Changes in Phase 6.4:** **None.** Phase 6.3 already implemented the verified query-efficiency improvements (`Query.limit(1)` in `health.js`, server-side pagination in `listAdminProducts()`, singleton client reuse in `server.js`, and caching for `GET /api/workshops/[id]`).
- **Staging Validation:** Executed read-only restore verification (`verify-staging-restore.mjs`), bucket inspection (`storage.getBucket()`), and a 100-row synthetic database + storage benchmark against `motherwood-toys-staging` with full cleanup.

---

## 2. Stage C Production Recommendations (Pending Explicit Approval)

| # | Target | Problem & Evidence | Proposed Change | Risk / Rollback |
|---|---|---|---|---|
| **1** | `motherwood_media_staging` (and verify `motherwood_media` prod) | Staging bucket has `fileSecurity: false`, causing anonymous `GET` to public `prd-*` files to return `401` | Enable `fileSecurity: true` on `motherwood_media_staging` (and confirm `true` on prod) | Low; toggle in Appwrite Console |
| **2** | `next.config.mjs` (`images`) | Uses default `['image/webp']` without AVIF | Add `formats: ['image/avif', 'image/webp']` | Low; revert 1-line config |
| **3** | `products` table | `listAdminProducts()` orders by `$createdAt` desc without `$createdAt` index | Add `idx_products_created` (`$createdAt desc`) if catalogue exceeds 1,000 items | Low; drop index in Appwrite |
| **4** | `enquiries` table | Substring search caps at 1,000-row scan | Add `fulltext` indexes + `Query.search` if enquiries exceed 1,000 rows | Medium; requires schema migration |

