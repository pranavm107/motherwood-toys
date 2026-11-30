# Production Appwrite Compatibility Assessment

**Project:** MotherWood Toys  
**Report Date:** 2026-11-30  
**Assessment Type:** Read-Only Compatibility & Risk Assessment (No Production Changes)

---

## 1. Executive Summary & Recommendation

**Verdict:** **NOT COMPATIBLE for W3/W4 workshop development — DO NOT connect local W4/W5 development to Production.**

- The local application (`.env.local`) currently targets **Production** (`6b085df30022d4a6755e` / `motherwood_database`), which still runs the **pre-W2 8-table, 61-column, 28-index schema**.
- **Staging** (`motherwood-toys-staging` / `motherwood-database-staging`) runs the **W2 11-table, 131-column, 43-index schema** required by the W3 backend and W4 admin UI.
- **Recommended Next Action:** Point local development (`.env.local`) to **Staging** (`motherwood-toys-staging` / `motherwood-database-staging`) for W4/W5 testing, and keep Production untouched until W5 is complete and production schema provisioning is explicitly approved.

---

## 2. Actual Local Environment Target

Inspected variable names in `.env.local` (no secret values printed):
- Variable names present: `NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, `APPWRITE_DATABASE_ID`, `APPWRITE_PRODUCTS_TABLE_ID`, `APPWRITE_IMAGES_BUCKET_ID`, `APPWRITE_ADMIN_EMAILS`, `APPWRITE_API_KEY`, `APPWRITE_SCHEMA_INSPECTION_KEY`, `BACKUP_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `GOOGLE_DRIVE_BACKUP_FOLDER_ID`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `VERCEL_AUTOMATION_BYPASS_SECRET`.
- **Active Target in `.env.local`:**
  - Endpoint: `https://sgp.cloud.appwrite.io/v1`
  - Project ID: `6b085df30022d4a6755e` (**Production**)
  - Database ID: `motherwood_database` (**Production**)
  - Bucket ID: `motherwood_media`

---

## 3. Production vs. Staging Schema & Live Row Counts

Read-only inspection against `motherwood_database` (`6b085df30022d4a6755e`) compared against [production-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json) and [staging-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/staging-schema-export.json):

| Table | Production Status | Prod Cols / Idxs | Staging Cols / Idxs | Live Prod Row Count |
| --- | --- | --- | --- | --- |
| `products` | Exact match | 13 / 5 | 13 / 5 | `8` |
| `product_images` | Exact match | 5 / 3 | 5 / 3 | `1` |
| `enquiries` | Exact match | 10 / 5 | 10 / 5 | `2` |
| `enquiry_notes` | Exact match | 4 / 3 | 4 / 3 | `0` |
| `instagram_posts` | Exact match | 7 / 3 | 7 / 3 | `0` |
| `site_settings` | Exact match | 3 / 1 | 3 / 1 | `26` |
| `workshops` | **Missing 21 cols / 4 idxs** | **12 / 3** | **33 / 7** | **`3`** |
| `workshop_registrations` | **Missing 16 cols / 2 idxs** | **7 / 5** | **23 / 7** | **`0`** |
| `workshop_batches` | **404 `table_not_found`** | Missing | **13 / 3** | N/A |
| `workshop_pricing_options` | **404 `table_not_found`** | Missing | **13 / 3** | N/A |
| `workshop_images` | **404 `table_not_found`** | Missing | **7 / 3** | N/A |
| **Database Totals** | **8 tables** | **61 cols / 28 idxs** | **11 tables, 131 cols / 43 idxs** | **40 rows total** |

---

## 4. Missing Attributes and Mismatches

### 4.1 `workshops` (Missing 21 Columns & 4 Indexes in Production)
- **Missing Columns:** `shortDescription` (`varchar(300)`), `category` (`varchar(80)`), `venueName` (`varchar(150)`), `fullAddress` (`varchar(500)`), `city` (`varchar(80)`), `state` (`varchar(80)`), `googleMapsUrl` (`varchar(500)`), `venueContactPerson` (`varchar(150)`), `registrationOpenAt` (`datetime`), `registrationCloseAt` (`datetime`), `activitiesIncluded` (`text`), `toolsAndMaterials` (`text`), `takeHomeProject` (`text`), `safetyInformation` (`text`), `refreshmentsIncluded` (`text`), `parentInstructions` (`text`), `itemsToBring` (`text`), `status` (`varchar(30)`), `isFeatured` (`boolean`), `showRegistrationButton` (`boolean`), `displayOnHomepage` (`boolean`).
- **Missing Indexes:** `idx_ws_status_date`, `idx_ws_featured`, `idx_ws_homepage`, `idx_ws_category`.

### 4.2 `workshop_registrations` (Missing 16 Columns & 2 Indexes in Production)
- **Missing Columns:** `batchId`, `childCount`, `adultCount`, `totalParticipants`, `seatsConsumed`, `pricingOptionId`, `pricingTypeSnapshot`, `pricingLabel`, `baseAmountSnapshot`, `discountAmountSnapshot`, `finalAmountSnapshot`, `currency`, `childName`, `childAge`, `participantsSnapshot`, `requestFingerprint`.
- **Missing Indexes:** `idx_wreg_batch`, `idx_wreg_ws_batch`.

### 4.3 Missing Tables in Production
- `workshop_batches` (13 columns, 3 indexes)
- `workshop_pricing_options` (13 columns, 3 indexes)
- `workshop_images` (7 columns, 3 indexes)

### 4.4 Non-Workshop Tables
All 6 non-workshop tables (`products`, `product_images`, `enquiries`, `enquiry_notes`, `instagram_posts`, `site_settings`) are an **exact match** between Production and Staging and are configured correctly.

---

## 5. Production Data-Preservation & Technical Feasibility Assessment

- **Existing Production Data:** Production currently holds **3 live workshops**, **8 products**, **1 product image**, **2 enquiries**, and **26 site settings**. Running local development writes, uploads, or tests against Production risks corrupting or deleting live business data.
- **Can the Workshop API Error Be Fixed Without Modifying Production?**
  - **No, not without disabling W3/W4 functionality.** Appwrite rejects `POST /api/admin/workshops` and `PATCH /api/admin/workshops/[id]` with `Unknown attribute: "shortDescription"` because Production lacks the 70 new W2 columns and 3 new tables. Stripping those fields in application code would silently discard workshop data and break batch, pricing, and gallery features.
- **Is Switching Local Development Technically Possible?**
  - **Yes — switching `.env.local` to Staging (`motherwood-toys-staging` / `motherwood-database-staging`) is immediately possible and safe**, because Staging already has the exact 11-table, 131-column, 43-index schema verified in W2 and W4.1.

---

## 6. Risks & Recommended Next Action

### Risks of Using Production for Local Development
1. **Broken Workshop CRUD:** All W4 create/edit/batch/pricing/image operations fail with `Unknown attribute` or `table_not_found` (404).
2. **Live Data Contamination:** Accidental edits or deletions to the 3 live production workshops, 8 products, or 26 site settings.
3. **Storage Mixing:** Uploading test workshop images (`wrk-*`) into Production's `motherwood_media` bucket.

### Recommended Next Action
1. **Keep Production strictly read-only/untouched** until W5 is complete and production W2 provisioning + default-batch migration are explicitly approved.
2. **Switch `.env.local` to Staging** (`motherwood-toys-staging` / `motherwood-database-staging`) for local W4 interactive testing and upcoming W5 development.

---

*Assessment completed using read-only Production inspection. No production records, schemas, indexes, permissions, Storage files, `.env.local`, or Git history were modified.*

