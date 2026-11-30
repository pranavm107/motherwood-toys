# Production Workshop Schema Migration Report

**Project:** MotherWood Toys  
**Migration Date:** 2026-11-30  
**Target Endpoint:** `https://sgp.cloud.appwrite.io/v1`  
**Target Project ID:** `6b085df30022d4a6755e` (Production)  
**Target Database ID:** `motherwood_database`  
**Reference Staging Project:** `motherwood-toys-staging` (`motherwood-database-staging`)  
**SDK:** `node-appwrite@32.3.0` (`TablesDB`)  
**Migration Type:** Additive, Idempotent Schema-Only Migration (W2/W3 Workshop Schema)

---

## 1. Executive Summary

The W2/W3 workshop schema has been **successfully migrated** from Staging into the Production Appwrite database (`6b085df30022d4a6755e` / `motherwood_database`).

- **Schema Parity Achieved:** Production now matches Staging 100% across all **11 tables**, **131 columns**, and **43 indexes** (`0` schema mismatches, `0` non-`available` columns or indexes).
- **Zero Data or Storage Mutations:** **No production document data or Storage files were modified, created, or deleted.** All 3 existing `workshops` records, all 37 other existing table rows, and both files in `motherwood_media` remain completely intact.
- **Local Environment Preserved:** `.env.local` continues to target Production (`6b085df30022d4a6755e` / `motherwood_database`).

---

## 2. Pre-Migration Schema Snapshot

Verified against live Production (`motherwood_database`) and [production-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json) prior to any changes:

| Table | Pre-Migration Columns | Pre-Migration Indexes | Live Row Count | Status |
| --- | ---: | ---: | ---: | --- |
| `products` | 13 | 5 | 8 | Unchanged (non-workshop) |
| `product_images` | 5 | 3 | 1 | Unchanged (non-workshop) |
| `enquiries` | 10 | 5 | 2 | Unchanged (non-workshop) |
| `enquiry_notes` | 4 | 3 | 0 | Unchanged (non-workshop) |
| `instagram_posts` | 7 | 3 | 0 | Unchanged (non-workshop) |
| `site_settings` | 3 | 1 | 26 | Unchanged (non-workshop) |
| `workshops` | 12 | 3 | 3 | Missing 21 cols / 4 idxs |
| `workshop_registrations` | 7 | 5 | 0 | Missing 16 cols / 2 idxs |
| `workshop_batches` | — | — | — | Table missing |
| `workshop_pricing_options` | — | — | — | Table missing |
| `workshop_images` | — | — | — | Table missing |
| **Total** | **61** | **28** | **40** | **8 tables** |

Pre-migration compatibility checks also confirmed:
- All 21 missing columns on `workshops` and 16 missing columns on `workshop_registrations` are optional (`required: false`) in Staging, so no backfill of existing rows was required.
- Live Staging (`motherwood-database-staging`) matched [staging-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/staging-schema-export.json) 100%.

---

## 3. Pre-Migration Backup Verification

Before any schema mutation, [backup-appwrite.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/backup-appwrite.mjs) was executed against Production (`--upload --out ...`):

- **Outcome:** `backup.completed` (`outcome: "success"`, `durationMs: 12906`)
- **Encrypted Archive:** `motherwood-backup-2026-11-30.enc` (176,503 bytes), uploaded to Google Drive
- **Files Backed Up:** `2` (`motherwood_media` bucket)
- **Manifest Verification:**
  - `plaintextSha256`: `34afe983822dcb7794c5d9b4963129d44186088054d9e950dee0f12d567c5f93`
  - `envelopeSha256`: `9cd44af3451a05b9c7c5ac31a54d6302e57c287d83aeb8da8fd7b60cb5005e35`
  - `tables`: `products: 8`, `product_images: 1`, `enquiries: 2`, `workshops: 3`, `workshop_registrations: 0`, `instagram_posts: 0`, `site_settings: 26`, `enquiry_notes: 0`

---

## 4. Schema Changes Applied

### 4.1 `workshops` — 21 Columns & 4 Indexes Added

**Columns created (all `required: false`, `array: false`, status `available`):**
1. `shortDescription` (`varchar(300)`)
2. `category` (`varchar(80)`)
3. `venueName` (`varchar(150)`)
4. `fullAddress` (`varchar(500)`)
5. `city` (`varchar(80)`)
6. `state` (`varchar(80)`)
7. `googleMapsUrl` (`varchar(500)`)
8. `venueContactPerson` (`varchar(150)`)
9. `registrationOpenAt` (`datetime`)
10. `registrationCloseAt` (`datetime`)
11. `activitiesIncluded` (`text`)
12. `toolsAndMaterials` (`text`)
13. `takeHomeProject` (`text`)
14. `safetyInformation` (`text`)
15. `refreshmentsIncluded` (`text`)
16. `parentInstructions` (`text`)
17. `itemsToBring` (`text`)
18. `status` (`varchar(30)`)
19. `isFeatured` (`boolean`, default `false`)
20. `showRegistrationButton` (`boolean`, default `true`)
21. `displayOnHomepage` (`boolean`, default `false`)

**Indexes created (all `key`, status `available`):**
1. `idx_ws_status_date` (`["status", "eventDate"]`, `["asc", "asc"]`)
2. `idx_ws_featured` (`["isFeatured", "published"]`, `["asc", "asc"]`)
3. `idx_ws_homepage` (`["displayOnHomepage", "published"]`, `["asc", "asc"]`)
4. `idx_ws_category` (`["category"]`, `["asc"]`)

### 4.2 `workshop_registrations` — 16 Columns & 2 Indexes Added

**Columns created (all `required: false`, `array: false`, status `available`):**
1. `batchId` (`varchar(50)`)
2. `childCount` (`integer`, 64-bit signed)
3. `adultCount` (`integer`, 64-bit signed)
4. `totalParticipants` (`integer`, 64-bit signed)
5. `seatsConsumed` (`integer`, 64-bit signed)
6. `pricingOptionId` (`varchar(50)`)
7. `pricingTypeSnapshot` (`varchar(30)`)
8. `pricingLabel` (`varchar(150)`)
9. `baseAmountSnapshot` (`integer`, 64-bit signed)
10. `discountAmountSnapshot` (`integer`, 64-bit signed)
11. `finalAmountSnapshot` (`integer`, 64-bit signed)
12. `currency` (`varchar(10)`, default `"INR"`)
13. `childName` (`varchar(150)`)
14. `childAge` (`integer`, 64-bit signed)
15. `participantsSnapshot` (`text`)
16. `requestFingerprint` (`varchar(64)`)

**Indexes created (all `key`, status `available`):**
1. `idx_wreg_batch` (`["batchId"]`, `["asc"]`)
2. `idx_wreg_ws_batch` (`["workshopId", "batchId"]`, `["asc", "asc"]`)

### 4.3 New Table: `workshop_batches` (13 Columns, 3 Indexes)

- **Settings:** `enabled: true`, `rowSecurity: false`, `$permissions: []`
- **Columns:** `workshopId` (`varchar(50)`, req), `batchName` (`varchar(150)`, req), `eventDate` (`datetime`, req), `startTime` (`varchar(10)`, req), `endTime` (`varchar(10)`), `minimumAge` (`integer`), `maximumAge` (`integer`), `parentParticipation` (`varchar(30)`), `projectActivity` (`varchar(255)`), `capacity` (`integer`, req), `seatsBooked` (`integer`, default `0`), `isActive` (`boolean`, default `true`), `sortOrder` (`integer`, default `0`)
- **Indexes:**
  1. `idx_batch_workshop` (`["workshopId"]`, `["asc"]`)
  2. `idx_batch_ws_active` (`["workshopId", "isActive"]`, `["asc", "asc"]`)
  3. `idx_batch_ws_order` (`["workshopId", "sortOrder"]`, `["asc", "asc"]`)

### 4.4 New Table: `workshop_pricing_options` (13 Columns, 3 Indexes)

- **Settings:** `enabled: true`, `rowSecurity: false`, `$permissions: []`
- **Columns:** `workshopId` (`varchar(50)`, req), `batchId` (`varchar(50)`), `optionName` (`varchar(150)`, req), `pricingType` (`varchar(30)`, req), `amount` (`integer`, req), `earlyBirdAmount` (`integer`), `earlyBirdClosingAt` (`datetime`), `includedChildren` (`integer`, default `1`), `includedAdults` (`integer`, default `0`), `seatsPerUnit` (`integer`, default `1`), `description` (`varchar(500)`), `isActive` (`boolean`, default `true`), `sortOrder` (`integer`, default `0`)
- **Indexes:**
  1. `idx_price_workshop` (`["workshopId"]`, `["asc"]`)
  2. `idx_price_batch` (`["batchId"]`, `["asc"]`)
  3. `idx_price_ws_active` (`["workshopId", "isActive"]`, `["asc", "asc"]`)

### 4.5 New Table: `workshop_images` (7 Columns, 3 Indexes)

- **Settings:** `enabled: true`, `rowSecurity: false`, `$permissions: []`
- **Columns:** `workshopId` (`varchar(50)`, req), `fileId` (`varchar(100)`, req), `imageType` (`varchar(30)`), `altText` (`varchar(200)`), `displayOrder` (`integer`, default `0`), `isPrimary` (`boolean`, default `false`), `cleanupStatus` (`varchar(30)`, default `"active"`)
- **Indexes:**
  1. `idx_wimg_workshop` (`["workshopId"]`, `["asc"]`)
  2. `idx_wimg_file_unique` (`unique`, `["fileId"]`, `["asc"]`)
  3. `idx_wimg_cleanup` (`["cleanupStatus"]`, `["asc"]`)

---

## 5. Incidents, Skipped, and Failed Operations

1. **Initial Missing Write Scopes (Resolved):** The first migration attempt failed cleanly with HTTP `401 general_unauthorized_scope` before modifying any schema because neither key initially held `tables.write` / `columns.write` / `attributes.write`. After `APPWRITE_API_KEY` was granted schema write scopes in Appwrite Cloud Console, schema writes used `APPWRITE_API_KEY` and schema reads used `APPWRITE_SCHEMA_INSPECTION_KEY`.
2. **64-bit Integer Bounds on `workshop_registrations.childCount` (Resolved):** After `workshops` (21 columns, 4 indexes) and `workshop_registrations.batchId` were created, `workshop_registrations.childCount` failed with HTTP `400 general_argument_invalid` because `Number("9223372036854775807")` exceeds `INT64_MAX` in IEEE-754 floating point. Omitting default int64 bounds (`-9223372036854775808` / `9223372036854775807`) resolved the issue.
3. **Idempotent Resume:** Re-running the migration script cleanly skipped the 22 already-created columns and 4 already-created indexes without creating duplicates, then provisioned the remaining 48 columns, 11 indexes, and 3 tables.

---

## 6. Permission Verification

All 11 Production tables were verified post-migration:
- `workshop_batches`, `workshop_pricing_options`, `workshop_images`: `rowSecurity: false`, `enabled: true`, `$permissions: []` (identical to Staging and existing Production tables).
- No public read or public write permissions are granted at the table level; all access is server-side via authenticated Next.js API routes using `APPWRITE_API_KEY` and protected by admin authentication where required.

---

## 7. Post-Migration Verification

Re-read of live Production (`6b085df30022d4a6755e` / `motherwood_database`) vs live Staging (`motherwood-toys-staging` / `motherwood-database-staging`):

| Table | Production Cols | Production Idxs | Expected Cols / Idxs | Row Count | Non-`available` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `workshops` | 33 | 7 | 33 / 7 | 3 | 0 |
| `workshop_registrations` | 23 | 7 | 23 / 7 | 0 | 0 |
| `workshop_batches` | 13 | 3 | 13 / 3 | 0 | 0 |
| `workshop_pricing_options` | 13 | 3 | 13 / 3 | 0 | 0 |
| `workshop_images` | 7 | 3 | 7 / 3 | 0 | 0 |
| `products` | 13 | 5 | 13 / 5 | 8 | 0 |
| `product_images` | 5 | 3 | 5 / 3 | 1 | 0 |
| `enquiries` | 10 | 5 | 10 / 5 | 2 | 0 |
| `enquiry_notes` | 4 | 3 | 4 / 3 | 0 | 0 |
| `instagram_posts` | 7 | 3 | 7 / 3 | 0 | 0 |
| `site_settings` | 3 | 1 | 3 / 1 | 26 | 0 |
| **Total** | **131** | **43** | **131 / 43** | **40** | **0** |

- **Schema Mismatches vs. Staging:** `0`
- **Existing Workshop Records Preserved:**
  - `6b0d49510019047d4431` — `"Hands-On Carpentry Workshop for Kids"` (`hands-on-carpentry-workshop-tiruppur`)
  - `6b0d49c6001e7a356178` — `"Woodworking Workshop for Kids and Parents"` (`woodworking-workshop-erode-november-2026`)
  - `6b0d4a54003aa87ede6c` — `"Kids Carpentry Workshop, Erode"` (`kids-carpentry-workshop-lila-erode`)
- **Storage (`motherwood_media`):** `2` files (unchanged).
- **Local Environment (`.env.local`):** Confirmed targeting `https://sgp.cloud.appwrite.io/v1`, Project ID `6b085df30022d4a6755e`, Database ID `motherwood_database`, Bucket ID `motherwood_media`.

---

## 8. Remaining Application & Operational Notes

1. **Legacy Workshop Data Backfill:** Per schema-only migration rules, no default `workshop_batches` or `workshop_pricing_options` were created for the 3 existing Production workshops. Those 3 workshops will need batches and pricing options configured (via W4 Admin UI or a dedicated data-migration step) if they are to accept W3 batch-based registrations.
2. **Backup Table Registry:** [tableRegistry.mjs](file:///Users/pranavagneesh/motherwood-toys/src/lib/backup/tableRegistry.mjs) currently exports the original 8 tables; when ready, add `workshop_batches`, `workshop_pricing_options`, and `workshop_images` so daily backups include the new workshop tables.
3. **API Key Scope Hygiene:** `APPWRITE_API_KEY` was temporarily granted schema write scopes to execute this migration. Consider revoking schema write scopes from `APPWRITE_API_KEY` in the Appwrite Cloud Console now that migration is complete.
4. **Data & Storage Integrity Statement:** **No production document data or Storage files were modified, created, or deleted during this migration.**

