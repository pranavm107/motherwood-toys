# W1.2: Data Integrity and Edge-Case Refinement

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Backend:** Appwrite Cloud (`sgp.cloud.appwrite.io/v1`)  
**Database:** `motherwood_database`  
**SDK:** `node-appwrite@32.3.0`  
**Framework:** Next.js 16 App Router  
**Report Date:** 2026-11-30  
**Report Type:** Read-Only Data Integrity & Edge-Case Refinement  
**Phase:** W1.2 (Supersedes/Extends W1.1 Where Specified — No Code, Schema, or Data Changes)

---

## 1. Executive Summary

This report resolves six data-integrity and concurrency edge cases identified during review of [WORKSHOP_SCHEMA_ANALYSIS_W1.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_ANALYSIS_W1.md) and [WORKSHOP_SCHEMA_REFINEMENT_W1_1.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_REFINEMENT_W1_1.md), while **preserving the approved five-table architecture** (`workshops`, `workshop_batches`, `workshop_pricing_options`, `workshop_registrations`, `workshop_images`).

### Key W1.2 Resolutions

1. **Package-Driven Participant & Seat Accounting:** Defines the exact deterministic formulas linking `quantity`, `childCount`, `adultCount`, `totalParticipants`, and `seatsConsumed` for all four required booking scenarios (`1 child`, `1 child + 1 parent`, `2 children + 1 parent`, `2 children + 2 parents`).
2. **Multiple Child Records Without a 6th Table:** Resolves the single `childName`/`childAge` limitation by adding a server-validated `participantsSnapshot` (`text`) JSON array column on `workshop_registrations`, while keeping `childName` and `childAge` for backward compatibility.
3. **Concurrent Idempotency & Post-Commit Timeout Recovery:** Upgrades the W1.1 idempotency flow so a `409` duplicate-row conflict inside a transaction rolls back the seat increment and falls back to `getRow(rowId)` to return `idempotentReplay: true` without double-incrementing `seatsBooked`.
4. **Safe Capacity Reduction Policy:** Because Appwrite Cloud `updateRow` lacks an atomic cross-column `capacity >= seatsBooked` precondition, capacity reductions on active, booked batches are **prohibited** until the batch is paused (`isActive = false`) and reconciled.
5. **Retry-Safe Image Lifecycle:** Aligns `workshop_images` deletion with [products.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js) (delete Storage file *before* DB row) and adds `cleanupStatus` (`"active"` / `"pending_delete"`) so failed Storage cleanups are discoverable and retryable. Documents public Storage URL visibility for unpublished workshops.
6. **Schema Reconciliation:** Corrects W1's `workshops` column count (12 existing, not 11) and reconciles all 5 tables, column defaults, nullability, and 15 new indexes (43 total database indexes).

---

## 2. Updated Data Model Decisions

| # | Area | W1.1 State | W1.2 Decision | Architecture Impact |
| --- | --- | --- | --- | --- |
| 1 | Participant & seat math | `seatsPerUnit`, `includedChildren`, `includedAdults` | Strict package-driven multiplication: `childCount = includedChildren * quantity`, `adultCount = includedAdults * quantity`, `seatsConsumed = seatsPerUnit * quantity` | Zero schema change; enforced in server validation |
| 2 | Multiple child records | Only `childName` + `childAge` | Add `participantsSnapshot` (`text`, optional) on `workshop_registrations` storing validated JSON `[{ name, age }]`; retain `childName`/`childAge` (first child) | Preserves 5-table architecture; +1 optional column |
| 3 | Concurrent idempotency | Pre-check `getRow` only; 409 inside tx threw error | On 409 `createRow` conflict, rollback tx and `getRow(rowId)` to return `idempotentReplay: true` | Zero schema change |
| 4 | Capacity reduction | API check `newCapacity < seatsBooked` | Prohibit capacity reductions while `isActive === true && seatsBooked > 0`; require pausing batch first | Zero schema change; operational safety rule |
| 5 | Image cleanup discoverability | Delete DB row first, then Storage file | Add `cleanupStatus` (`varchar(30)`, default `"active"`) on `workshop_images`; mark `"pending_delete"` -> delete Storage -> delete DB row | +1 column & +1 index on `workshop_images` |

---

## 3. Participant and Seat Accounting

### 3.1 Exact Variable Definitions

- **`quantity`** (request input, integer `>= 1`, default `1`): Number of units of the selected `workshop_pricing_options` package.
- **`includedChildren`** (on `workshop_pricing_options`, integer `>= 0`, default `1`): Children included in 1 unit of the package.
- **`includedAdults`** (on `workshop_pricing_options`, integer `>= 0`, default `0`): Accompanying adults included in 1 unit of the package.
- **`seatsPerUnit`** (on `workshop_pricing_options`, integer `>= 1`, default `1`): Physical seats consumed per 1 unit of the package.
- **`childCount`** (stored on `workshop_registrations`): `includedChildren * quantity`.
- **`adultCount`** (stored on `workshop_registrations`): `includedAdults * quantity`.
- **`totalParticipants`** (stored on `workshop_registrations`): `childCount + adultCount`.
- **`seatsConsumed`** (stored on `workshop_registrations`): `seatsPerUnit * quantity` (also written to `numberOfParticipants` for legacy compatibility).

### 3.2 Server-Side Validation Rules

1. **Never trust client counts:** Client may send `pricingOptionId`, `quantity`, and `children: [{ name, age }]` (and optionally `childCount`/`adultCount` for UI sanity-check). The server **always** computes `childCount`, `adultCount`, `totalParticipants`, `seatsConsumed`, and all monetary snapshots from the database `workshop_pricing_options` row.
2. **Participant array validation:** If `childCount > 0` and `children` is supplied, `children.length` must equal `childCount` (HTTP 400 otherwise).
3. **Seat bounds:** Server enforces `1 <= seatsConsumed <= 20` per registration (consistent with existing `src/lib/appwrite/workshops.js:675`).
4. **Why unpriced extra adults/children are disallowed:** Allowing arbitrary `adultCount` without a matching pricing option would create unpriced seats. All combinations must be represented by a configured pricing option (`per_child`, `child_parent_combo`, `multi_pass`, etc.) and `quantity`.

### 3.3 Participant & Seat Calculation Examples

| Scenario | Pricing Option (`includedChildren` / `includedAdults` / `seatsPerUnit`) | `quantity` | `childCount` | `adultCount` | `totalParticipants` | `seatsConsumed` |
| --- | --- | --- | --- | --- | --- | --- |
| **1. One child** | `per_child` (`1` / `0` / `1`, ₹750) | `1` | `1` | `0` | `1` | `1` |
| **2. One child + one parent** | `child_parent_combo` (`1` / `1` / `2`, ₹1,200) | `1` | `1` | `1` | `2` | `2` |
| **3. Two children + one parent** | `multi_pass` Family 2C+1P (`2` / `1` / `3`, ₹1,800) | `1` | `2` | `1` | `3` | `3` |
| **4. Two children + two parents** | `child_parent_combo` (`1` / `1` / `2`, ₹1,200) | `2` | `2` | `2` | `4` | `4` |

*(If a workshop offers a standing/observer parent option that does not occupy a physical chair, the admin can configure `includedChildren: 1, includedAdults: 1, seatsPerUnit: 1`; otherwise `seatsPerUnit = includedChildren + includedAdults`.)*

---

## 4. Multiple Child Records

### 4.1 Evaluation: JSON Snapshot vs. 6th Table

| Approach | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| **6th Table (`workshop_registration_participants`)** | Normalized per-child rows | Breaks 5-table architecture; Appwrite has no multi-table cascade or verified 3-table atomic rollback if child insert fails | ❌ Rejected |
| **`participantsSnapshot` (`text`) on `workshop_registrations`** | Preserves 5-table architecture; atomic with registration `createRow`; zero extra tables/indexes | Not directly indexed by child name/age (acceptable for admin roster & CSV) | ✅ **Recommended** |

### 4.2 `participantsSnapshot` Format & Validation

- **Column:** `participantsSnapshot` (`text`, `required: false`, `default: null`).
- **Stored JSON format:**
  ```json
  [
    { "name": "Aarav Sharma", "age": 5 },
    { "name": "Diya Sharma", "age": 8 }
  ]
  ```
- **Server validation:**
  - Each item must have trimmed `name` (1–120 chars) and integer `age` (1–18).
  - If `batch.minimumAge !== null`, validate `age >= batch.minimumAge`; if `batch.maximumAge !== null`, validate `age <= batch.maximumAge` (or return clear validation error).
  - Legacy compatibility: Populate `childName = children[0]?.name ?? null` and `childAge = children[0]?.age ?? null`.

---

## 5. Registration Idempotency

### 5.1 Idempotency Key Generation & Lifetime

- **Generation:** Client generates a UUID v4 per checkout attempt when the registration form/modal opens and resets it only when `workshopId`, `batchId`, `pricingOptionId`, or `quantity` changes, or after a confirmed non-retryable error.
- **Deterministic Row ID:**
  `rowId = "reg-" + sha256(workshopId + ":" + batchId + ":" + cleanIdem).slice(0, 24)` (28 chars, valid Appwrite ID).
- **Lifetime:**
  - Short-term (60s): `checkDuplicateSubmission` in Upstash Redis ([route.js:69](file:///Users/pranavagneesh/motherwood-toys/src/app/api/workshops/[id]/registrations/route.js#L69)).
  - Permanent: The `workshop_registrations.$id` itself prevents duplicate creation for the lifetime of the record.

### 5.2 Concurrent Duplicate & Timeout Recovery Sequence

```text
Request A (idemKey = K)                     Request B (concurrent, same idemKey = K)
─────────────────────────                   ────────────────────────────────────────
1. getRow(rowId) -> 404                     1. getRow(rowId) -> 404
2. createTransaction() -> txA               2. createTransaction() -> txB
3. incrementRowColumn(seatsBooked, txA)     3. incrementRowColumn(seatsBooked, txB)
4. createRow(rowId, txA)                    4. createRow(rowId, txB)
5. updateTransaction(txA, commit: true)     5. updateTransaction(txB, commit: true)
   -> SUCCEEDS (201 Created)                   -> FAILS with 409 (duplicate rowId)
                                            6. updateTransaction(txB, rollback: true)
                                               (reverses txB's seat increment)
                                            7. getRow(rowId) -> FOUND!
                                            8. Verify workshopId & batchId match
                                            9. Return existing registration
                                               ({ ...existing, idempotentReplay: true })
```

- **Request Timeout After Commit:** If Request A commits on Appwrite Cloud but the HTTP response times out before reaching the client, the client retries with `idemKey = K`. Step 1 (`getRow(rowId)`) immediately finds the committed row and returns `idempotentReplay: true` without opening a transaction or incrementing `seatsBooked`.
- **Protection Against Double Seat Increments:** `txB` never commits when `createRow(rowId)` hits the primary-key uniqueness constraint; `rollback: true` discards `txB`'s staged `incrementRowColumn`. *(Staging load-test verification required to confirm Appwrite Cloud behavior under concurrent same-key commits.)*

---

## 6. Capacity Reduction Safety Sequence

### 6.1 Appwrite Cloud Limitation

Appwrite TablesDB `updateRow` does **not** support a conditional update precondition (`WHERE seatsBooked <= newCapacity`). If an admin reduces `capacity` while a concurrent registration is in flight, a race window exists where `seatsBooked` could end up greater than `newCapacity`.

### 6.2 Safe Capacity-Change Policy

1. **Capacity Increases (`newCapacity > oldCapacity`):** Always safe; allowed immediately on active batches.
2. **Capacity Reductions (`newCapacity < oldCapacity`):**
   - **Recommended Policy:** **Prohibit capacity reductions on active, booked batches (`isActive === true && seatsBooked > 0`)** at the API layer (HTTP 409: *"Pause this batch (`isActive = false`) before reducing capacity."*).
   - **Safe Reduction Sequence (when paused):**
     1. Admin sets `batch.isActive = false` (blocks new registrations).
     2. Server runs `backfillBatchSeatsBooked(batchId)` to reconcile `seatsBooked` against all non-`CANCELLED` registrations (`SUM(seatsConsumed ?? numberOfParticipants)`).
     3. Server checks `newCapacity >= authoritativeSeatsBooked`; if less, reject with HTTP 409.
     4. Server updates `batch.capacity = newCapacity`.
     5. Admin re-enables `batch.isActive = true`.

---

## 7. Image Lifecycle and Recovery Sequence

### 7.1 Retry-Safe Deletion & Cleanup Discoverability

Extending the verified pattern in [products.js:556-595](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/products.js#L556-L595): **delete the Storage file before deleting the `workshop_images` row**, combined with a `cleanupStatus` column (`"active"` | `"pending_delete"`).

```text
Delete Image (or Replace Old Image):
1. updateRow(workshop_images, oldImgId, { cleanupStatus: "pending_delete" })
   -> Immediately hidden from public/admin queries.
2. await deleteMediaFile(oldImg.fileId)
   -> If succeeds (or 404): deleteRow(workshop_images, oldImgId).
   -> If fails (network/5xx): log warning and return partial-cleanup status;
      row remains in DB with cleanupStatus = "pending_delete" for retry!
```

### 7.2 Public Visibility of Appwrite Storage Files

- **Verified Existing Behavior ([storage.js:93-102](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/storage.js#L93-L102)):** Workshop images (`wrk-...`) are stored in `appwriteConfig.imagesBucketId` with `[Permission.read(Role.any())]`.
- **Implication:** Anyone with the exact `fileId` can view the image via Appwrite's `/view` URL even if the workshop is `Draft` (`published: false`).
- **Risk Mitigation:** `fileId` uses 12 random bytes (96-bit entropy) via `crypto.randomBytes(12)`, and public APIs never emit `fileId`s for unpublished workshops. Private/sensitive documents must never be uploaded with the `"workshop"` media category.

---

## 8. Reconciled Schema Consistency (All 5 Tables)

### 8.1 Table & Column Count Summary

| Table | Existing Cols | New Cols | Total Custom Cols | Existing Indexes | New Indexes | Total Indexes |
| --- | --- | --- | --- | --- | --- | --- |
| `workshops` | **12** *(W1 header said 11; 12 actual)* | **21** | **33** | 3 | 4 | **7** |
| `workshop_batches` | 0 | **13** | **13** | 0 | 3 | **3** |
| `workshop_pricing_options` | 0 | **13** | **13** | 0 | 3 | **3** |
| `workshop_registrations` | **7** | **15** | **22** | 5 | 2 | **7** |
| `workshop_images` | 0 | **7** | **7** | 0 | 3 | **3** |
| **Workshop Subsystem Totals** | **19** | **69** | **88** | **8** | **15** | **23** |

*(Across the full `motherwood_database`: 8 existing tables + 3 new = **11 tables**; 28 existing indexes + 15 new = **43 indexes**.)*

### 8.2 W1.2 Column Additions / Corrections

| Table | Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| `workshop_registrations` | `participantsSnapshot` | `text` | — | ❌ | `null` | Server-validated JSON array of `[{ name, age }]` for multi-child bookings |
| `workshop_images` | `cleanupStatus` | `varchar` | 30 | ❌ | `"active"` | `"active"` or `"pending_delete"` for retry-safe Storage cleanup discovery |

### 8.3 W1.2 Index Addition

| Table | Key | Type | Columns | Priority | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshop_images` | `idx_wimg_cleanup` | key | `workshopId`, `cleanupStatus` | P1 | Filter active images and discover pending Storage deletions |

---

## 9. Migration Implications

1. **Historical `participantsSnapshot`:** Existing registrations remain valid with `participantsSnapshot: null`. If `childName` is later backfilled or entered, `participantsSnapshot` can remain `null` until edited.
2. **`cleanupStatus` on `workshop_images`:** All newly created `workshop_images` rows default to `"active"`; queries filter `cleanupStatus !== "pending_delete"` (or `Equal("cleanupStatus", "active")` once backfilled).
3. **Default-Batch Migration (W3/W5):** Unchanged from W1.1 — existing registrations receive `batchId = defaultBatch.$id`, `seatsConsumed = numberOfParticipants`, `totalParticipants = numberOfParticipants`, and optional pricing snapshots.

---

## 10. Remaining Appwrite Cloud Assumptions (Staging Verification Required)

1. **Concurrent Same-Key Idempotency Rollback:** Verify in staging that when two parallel transactions stage `incrementRowColumn` + `createRow(sameRowId)`, the loser's `rollback: true` cleanly reverses its `seatsBooked` increment.
2. **Parallel Capacity Enforcement:** Run a 20-request parallel burst against a 5-seat batch on staging to confirm zero overselling.
3. **Database Plan Quotas:** Confirm Appwrite Cloud plan supports 11 tables, 33 columns on `workshops`, and 43 total indexes in `motherwood_database`.

---

## 11. Final W2 Readiness Checklist

- [ ] Approve the 5 unresolved product decisions from W1.1 Section 13.2.
- [ ] Approve W1.2 additions (`participantsSnapshot` on `workshop_registrations`, `cleanupStatus` + `idx_wimg_cleanup` on `workshop_images`, and paused-batch requirement for capacity reductions).
- [ ] Provision W2 schema changes on **staging first** (`workshops` +21 cols/+4 indexes, `workshop_registrations` +15 cols/+2 indexes, `workshop_batches`, `workshop_pricing_options`, `workshop_images`).
- [ ] Verify all 69 new columns and 15 new indexes reach `available` status.
- [ ] Update `scripts/recreate-staging-schema.mjs`, `reports/production-schema-export.json`, and `src/lib/backup/tableRegistry.mjs` during W2/W3.

---

*End of Phase W1.2 Report. No application code, database schemas, or Storage files were modified. Awaiting explicit approval before proceeding to Phase W2.*

