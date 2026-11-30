# Phase 6.4: Data Growth and Retention Report
## MotherWood Toys | Table Growth Modelling & Retention Recommendations

**Audit Date:** 2026-11-29  
**Current Staging Dataset:** 3 total records (`1` product, `1` product_image, `1` enquiry).

---

## 1. Projected Growth Scenarios (Assumptions Explicitly Noted)

| Table | Current (Staging) | Moderate Growth (12 mo est.) | High Growth (12 mo est.) | Primary Scaling Risk |
|---|---:|---:|---:|---|
| `products` | 1 | 50–150 | 500–2,000 | Resolved for admin listing in Phase 6.3 (`offset`/`limit`); search capped at 1,000-row scan |
| `product_images` | 1 | 200–600 | 2,000–8,000 | Well-indexed (`product_image_order`); batch size 100 |
| `enquiries` | 1 | 500–2,000 | 10,000–50,000 | Substring search scans max 1,000 rows; 5 summary queries on initial load |
| `workshops` | 0 | 20–50 | 200–500 | Low row count; seat contention on popular workshops |
| `workshop_registrations` | 0 | 300–1,500 | 5,000–25,000 | `getWorkshopSeatStats` scans up to 2,000 rows per 100-workshop chunk |
| `instagram_posts` | 0 | 24–100 | 200–500 | Public query capped at `limit(24)` |
| `site_settings` | 0 | 15–30 | 30–50 | Static key-value table (`limit(100)`) |
| `enquiry_notes` | 0 | 500–2,000 | 10,000–50,000 | Scoped by `enquiryId` (`idx_notes_enq_created`) |

---

## 2. Recommended Retention Policies (Advisory Only — No Auto-Deletion Implemented)

- **`enquiries` & `enquiry_notes` & `ref-` files:** Retain active/recent records for 12–24 months; archive or purge `CANCELLED`/`COMPLETED` records >24 months old only after encrypted Google Drive backup verification.
- **`workshop_registrations` & past `workshops`:** Retain for 12 months post-`eventDate` for attendance/audit history; archive older records before pruning.
- **`product_images` & unused media:** Run periodic orphan-file audits comparing `motherwood_media` against `product_images`, `workshops.imageFileId`, `instagram_posts.imageFileId`, and `enquiries.referenceFileId`.

