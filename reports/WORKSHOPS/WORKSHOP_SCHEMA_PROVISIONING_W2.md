# W2: Staging Schema Provisioning Report

**Project:** MotherWood Toys  
**Staging Project:** `motherwood-toys-staging`  
**Staging Database:** `motherwood-database-staging`  
**Endpoint:** `https://sgp.cloud.appwrite.io/v1`  
**SDK:** `node-appwrite@32.3.0`  
**Report Date:** 2026-11-30  
**Phase:** W2 (Staging Schema Provisioning Only — No Application Code, Data Migration, or Production Changes)

---

## 1. Executive Summary

Phase W2 staging schema provisioning is **complete and verified**. All **70 new columns**, **15 new indexes**, and **3 new tables** defined in [WORKSHOP_SCHEMA_FINAL_W1_4.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_FINAL_W1_4.md) were provisioned in `motherwood-database-staging` and confirmed in `available` status.

- **Production Untouched:** Production project (`6b085df30022d4a6755e`) and production database (`motherwood_database`) were never accessed or modified.
- **Existing Staging Data Preserved:** Existing row counts across all 8 pre-existing tables (`products`: 1, `product_images`: 1, `enquiries`: 1, others: 0) remained unchanged.
- **Application Code Untouched:** No application source files, API routes, UI components, backup scripts, or dependencies were modified.

---

## 2. Pre-Provisioning Verification

Before any write operation, the staging environment was verified against production guards:
- Confirmed `RESTORE_APPWRITE_PROJECT_ID === "motherwood-toys-staging"` (`!== "6b085df30022d4a6755e"`).
- Confirmed `RESTORE_APPWRITE_DATABASE_ID === "motherwood-database-staging"` (`!== "motherwood_database"`).
- Confirmed 8 pre-existing tables (`61` columns, `28` indexes) matching the baseline schema.

---

## 3. Provisioning Results & Schema Verification

### 3.1 Five-Table Workshop Subsystem Verification

| Table | Action | Existing Cols | New Cols | Total Cols | Existing Indexes | New Indexes | Total Indexes | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `workshops` | Extended | 12 | 21 | **33** | 3 | 4 | **7** | All `available` |
| `workshop_registrations` | Extended | 7 | 16 | **23** | 5 | 2 | **7** | All `available` |
| `workshop_batches` | Created | 0 | 13 | **13** | 0 | 3 | **3** | All `available` |
| `workshop_pricing_options` | Created | 0 | 13 | **13** | 0 | 3 | **3** | All `available` |
| `workshop_images` | Created | 0 | 7 | **7** | 0 | 3 | **3** | All `available` |
| **Workshop Totals** | — | **19** | **70** | **89** | **8** | **15** | **23** | **100% `available`** |

### 3.2 Full Staging Database Totals (`motherwood-database-staging`)

- **Total Tables:** `11` (8 existing + 3 new)
- **Total Columns:** `131` (61 existing + 70 new)
- **Total Indexes:** `43` (28 existing + 15 new)
- **Non-`available` Columns/Indexes:** `0`

### 3.3 Quota & Row-Size Checks

| Table | `bytesUsed` | `bytesMax` | Utilization |
| --- | --- | --- | --- |
| `workshops` | 11,474 | 65,535 | 17.5% |
| `workshop_registrations` | 4,807 | 65,535 | 7.3% |
| `workshop_batches` | 3,141 | 65,535 | 4.8% |
| `workshop_pricing_options` | 4,249 | 65,535 | 6.5% |
| `workshop_images` | 2,721 | 65,535 | 4.2% |

All tables are well within Appwrite Cloud's per-table row-byte, column, index, and table limits on staging.

---

## 4. Incidents Encountered & Safe Recovery

1. **Socket Hang on `workshops.safetyInformation`:** The initial provisioning run stalled after creating `takeHomeProject` (13th new column on `workshops`). The task was cancelled, the live staging state was inspected first, and a 20-second per-request timeout was added.
2. **Appwrite `listColumns` Default Limit (25):** Inspection initially showed 25 columns on `workshops` because `db.listColumns()` defaults to `limit(25)` when no `Query.limit(100)` is passed, hiding the newly created 26th column (`safetyInformation`). Resuming without `Query.limit(100)` failed cleanly with Appwrite's duplicate-key error (`409`) without creating duplicates. Adding `Query.limit(100)` to `listColumns`, `listIndexes`, and `listTables` allowed the script to skip all 14 existing new columns and complete the remaining 56 columns and 15 indexes cleanly.
3. **`BigInt` Serialization in Snapshot Export:** `node-appwrite@32.3.0` returns `BigInt` values for integer `min`/`max` bounds (`-9223372036854775808` / `9223372036854775807`). Exporting `reports/staging-schema-export.json` initially failed on `JSON.stringify` until a `BigInt`-to-string replacer was added; the final verification and export succeeded cleanly.

---

## 5. Staging Schema Tracking Artifacts

- **Created/Updated:** [staging-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/staging-schema-export.json) — full verified snapshot of the 11-table, 131-column, 43-index staging schema (no secrets or credentials).
- **Intentionally Preserved Untouched:** [production-schema-export.json](file:///Users/pranavagneesh/motherwood-toys/reports/production-schema-export.json) and [recreate-staging-schema.mjs](file:///Users/pranavagneesh/motherwood-toys/scripts/recreate-staging-schema.mjs) remain unchanged so production schema tracking and production-to-staging restore drills stay accurate until production is provisioned in a later phase.

---

## 6. Remaining Staging-Only Risks (For W3 Verification)

1. **Concurrent Over-Capacity Burst:** Must be load-tested on staging in W3 (e.g., 20 parallel requests for 5 remaining seats) to verify `incrementRowColumn(max)` prevents overselling.
2. **Concurrent Same-Key Idempotency Rollback:** Must be tested on staging in W3 to confirm a losing concurrent `createRow(rowId)` triggers `rollback: true` on `incrementRowColumn` and returns `idempotentReplay: true` via `requestFingerprint`.
3. **Appwrite Transaction TTL:** Must be observed on staging in W3 for stalled/uncommitted transactions.

---

## 7. Scope & Git Verification

- **Application Code Modified:** None.
- **Production Database / Storage Modified:** None.
- **Uncommitted Git Changes:** All pre-existing uncommitted changes preserved intact.

**Stopping after W2 verification as instructed.** Awaiting separate approval before beginning **Phase W3** (backend implementation / staging verification).

