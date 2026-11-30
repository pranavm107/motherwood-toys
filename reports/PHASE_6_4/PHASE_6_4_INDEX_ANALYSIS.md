# Phase 6.4: Index Analysis
## MotherWood Toys | 28-Index Alignment & Recommendations

**Audit Date:** 2026-11-29  
**Production Modified:** NO

---

## 1. Index Recommendation Table

| Table | Existing Index | Query Supported | Issue | Recommendation | Risk |
|---|---|---|---|---|---|
| `products` | `slug_unique` (`slug`), `idx_products_slug_pub` (`slug, published`) | `getPublishedProductBySlug()` | None — exact match | Retain | Low |
| `products` | `product_code_unique` (`productcode`), `published_order` (`published, displayOrder`), `category_lookup` (`category`) | Uniqueness & category/published filters | `listAdminProducts()` orders by `$createdAt` desc without a `$createdAt` index | Consider `idx_products_created` (`$createdAt` desc) if >1,000 products | Low |
| `product_images` | `product_lookup` (`productId`), `file_unique` (`fileId`), `product_image_order` (`productId, displayOrder`) | `listImagesForProducts()` | `product_lookup` is a left-prefix of `product_image_order` | Retain `product_image_order`; `product_lookup` is low-cost | Low |
| `enquiries` | `enquiry_status`, `enquiry_type`, `enquiry_created`, `enquiry_phone`, `idx_enq_status_created` (`status asc, $createdAt desc`) | `listAdminEnquiries()`, `getEnquirySummaryCounts()` | Substring search scans up to 1,000 rows; no `[enquiryType, $createdAt]` composite | Add `fulltext` index only if `enquiries` exceeds 1,000 rows | Medium (requires approval) |
| `workshops` | `workshop_slug_unique`, `workshop_published_date` (`published, eventDate`), `workshop_location` | `listPublicWorkshops()`, `getPublicWorkshopBySlug()` | None | Retain | Low |
| `workshop_registrations` | `registration_workshop`, `registration_phone`, `registration_status`, `registration_created`, `idx_wreg_ws_status` (`workshopId, status`) | `getWorkshopSeatStats()`, `listAdminWorkshopRegistrations()` | `registration_workshop` is a left-prefix of `idx_wreg_ws_status` | Retain both until workload grows | Low |
| `instagram_posts` | `instagram_published_order` (`published, displayOrder`), `instagram_featured`, `instagram_content_type` | `listPublicInstagramPosts()`, `listAdminInstagramPosts()` | None | Retain | Low |
| `site_settings` | `setting_key_unique` (`settingKey`) | `upsertAdminSettings()` | None | Retain | Low |
| `enquiry_notes` | `idx_enquiryId`, `idx_authorId`, `idx_notes_enq_created` (`enquiryId, $createdAt`) | `listEnquiryNotes()` | `idx_enquiryId` is a left-prefix of `idx_notes_enq_created` | Retain | Low |

