# Phase 6.4: Database Schema Audit
## MotherWood Toys | Appwrite TablesDB Schema Verification

**Audit Date:** 2026-11-29  
**Source Verified:** `reports/production-schema-export.json` (read-only export), `scripts/verify-staging-restore.mjs` (`motherwood-database-staging`)  
**Production Modified:** NO

---

## 1. Schema Verification Summary

- **Tables:** **8 / 8** verified in both production schema export and live `motherwood-database-staging`.
- **Total Columns:** **61**
- **Total Indexes:** **28**

| # | Table ID | Table Name | Columns | Indexes | Primary Query Patterns |
|---|---|---|---:|---:|---|
| 1 | `products` | Products | 13 | 5 | Slug + published lookup, admin pagination/filter, category lookup |
| 2 | `product_images` | Product Images | 5 | 3 | Product ID batch lookup ordered by `displayOrder`, unique `fileId` |
| 3 | `enquiries` | Enquiries | 10 | 5 | Status/type filter + `$createdAt` sort, phone lookup, summary counts |
| 4 | `workshops` | Workshops | 12 | 3 | Slug lookup, published + `eventDate` sort, atomic `seatsBooked` txns |
| 5 | `workshop_registrations` | Workshop Registrations | 7 | 5 | `workshopId` + `status` seat aggregation, admin list, `$createdAt` sort |
| 6 | `instagram_posts` | Instagram Posts | 7 | 3 | Published + `displayOrder` sort, featured/contentType filters |
| 7 | `site_settings` | Site Settings | 3 | 1 | `settingKey` unique lookup, full-table config read (`limit(100)`) |
| 8 | `enquiry_notes` | Enquiry Notes | 4 | 3 | `enquiryId` + `$createdAt` timeline lookup, `authorId` lookup |

---

## 2. Column & Constraint Details

- **`products` (13 cols):** `Name` (`varchar(150)`, req), `slug` (`varchar(150)`, req), `productcode` (`varchar(50)`, req), `category` (`varchar(80)`, req), `price` (`integer`, req), `shortDescription` (`varchar(300)`, req), `description` (`varchar(255)`, opt), `material` (`varchar(150)`, opt), `dimensions` (`varchar(150)`, opt), `ageRecommendation` (`varchar(100)`, opt), `featured` (`boolean`, req), `published` (`boolean`, req), `displayOrder` (`integer`, req).
- **`product_images` (5 cols):** `productId` (`varchar(50)`, req), `fileId` (`varchar(100)`, req), `imageType` (`varchar(30)`, req), `altText` (`varchar(200)`, opt), `displayOrder` (`integer`, req).
- **`enquiries` (10 cols):** `enquiryType` (`varchar(30)`, req), `customerName` (`varchar(150)`, req), `phone` (`varchar(20)`, req), `email` (`varchar(150)`, opt), `message` (`text`, req), `productId` (`varchar(50)`, opt), `budget` (`varchar(50)`, opt), `referenceFileId` (`varchar(100)`, opt), `status` (`varchar(30)`, req), `source` (`varchar(50)`, opt).
- **`workshops` (12 cols):** `title` (`varchar(150)`, req), `slug` (`varchar(150)`, req), `description` (`text`, req), `location` (`varchar(255)`, req), `eventDate` (`datetime`, req), `startTime` (`varchar(10)`, req), `endTime` (`varchar(10)`, req), `price` (`integer`, req), `capacity` (`integer`, req), `published` (`boolean`, req), `imageFileId` (`varchar(100)`, opt), `seatsBooked` (`integer`, opt).
- **`workshop_registrations` (7 cols):** `workshopId` (`varchar(50)`, req), `customerName` (`varchar(150)`, req), `phone` (`varchar(20)`, req), `email` (`varchar(150)`, opt), `numberOfParticipants` (`integer`, req), `message` (`text`, opt), `status` (`varchar(30)`, req).
- **`instagram_posts` (7 cols):** `postUrl` (`varchar(500)`, req), `imageFileId` (`varchar(100)`, opt), `caption` (`text`, opt), `contentType` (`varchar(20)`, req), `displayOrder` (`integer`, req), `published` (`boolean`, req), `featured` (`boolean`, req).
- **`site_settings` (3 cols):** `settingKey` (`varchar(100)`, req), `settingValue` (`text`, req), `description` (`varchar(255)`, opt).
- **`enquiry_notes` (4 cols):** `enquiryId` (`varchar(50)`, req), `authorId` (`varchar(100)`, req), `authorName` (`varchar(150)`, req), `note` (`varchar(2000)`, req).

**Schema Limitation Noted:** Relationships are application-enforced via string IDs (`productId`, `workshopId`, `enquiryId`, `fileId`) rather than Appwrite native foreign-key constraints, requiring cascade cleanup in application code (`deleteAdminProduct`, `deleteAdminWorkshop`).

