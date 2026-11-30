# W1: Workshop Schema Analysis and Data Model Design

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Backend:** Appwrite Cloud (`sgp.cloud.appwrite.io/v1`)  
**SDK:** `node-appwrite@32.3.0`  
**Framework:** Next.js 16 App Router  
**Report Date:** 2026-11-30  
**Report Type:** Read-Only Schema Analysis and Proposed Data Model Design  
**Batch:** W1 (Analysis Only — No Code or Database Changes)

---

## 1. Executive Summary

This report provides a complete analysis of the existing MotherWood Toys workshop database architecture and proposes a backward-compatible data model for the upcoming advanced Workshop Management System supporting multiple batches, flexible pricing options, and batch-level registration with transactional capacity enforcement.

### Key Findings

1. **Existing Schema:** 2 workshop tables (`workshops` with 11 columns/3 indexes, `workshop_registrations` with 7 columns/5 indexes) with a working atomic transaction system (Path 2A) using `incrementRowColumn(max)` + `createRow` within Appwrite TablesDB transactions.

2. **Proposed Additions:** 2 new tables (`workshop_batches`, `workshop_pricing_options`) to support multi-batch scheduling and flexible pricing, while preserving full backward compatibility with existing data.

3. **Transaction Architecture:** Batch-level `seatsBooked` atomic counters using the proven `incrementRowColumn(max)` / `decrementRowColumn(min)` pattern within TablesDB transactions can safely support per-batch capacity enforcement, extending the existing workshop-level pattern.

4. **Migration Strategy:** Existing workshops receive an auto-generated "default batch" that inherits the workshop's current time, price, and capacity. Historical registrations are linked to this default batch. No data loss.

5. **Risk Assessment:** The primary risk is Appwrite's undocumented transaction isolation level. The existing codebase already mitigates this with deterministic idempotency keys and post-insert verification. The same patterns extend cleanly to batch-level operations.

---

## 2. Initial Git Status

| Property | Value |
| --- | --- |
| **Branch** | `main` |
| **HEAD Commit** | `0f1123e` (`fix: log admin authentication rejections`) |
| **Working Tree** | 42 modified files, 61 untracked files |
| **Uncommitted Changes** | Preserved — includes Phase 8.1/8.2 remediations and reports |

All pre-existing uncommitted changes have been preserved. No files were modified, stashed, or discarded during this analysis.

---

## 3. Existing Schema Inventory

### Database: `motherwood_database`

| Table ID | Name | Columns | Indexes | Bytes Used |
| --- | --- | --- | --- | --- |
| `products` | Products | 13 | 5 | 6,635 |
| `product_images` | Product Images | 5 | 3 | 2,599 |
| `enquiries` | Enquiries | 10 | 5 | 3,616 |
| `workshops` | Workshops | 11 | 3 | 3,825 |
| `workshop_registrations` | Workshop Registrations | 7 | 5 | 2,700 |
| `instagram_posts` | Instagram Posts | 7 | 3 | 3,581 |
| `site_settings` | Site Settings | 3 | 1 | 2,509 |
| `enquiry_notes` | Enquiry Notes | 4 | 3 | 10,272 |
| **Totals** | | **61** | **28** | — |

### Reusable Patterns from Other Tables

| Pattern | Source | Reusable For |
| --- | --- | --- |
| `slug` + unique index | `products`, `workshops` | Workshop slug enforcement |
| `published` boolean + composite index | `products`, `instagram_posts` | Workshop publishing |
| `displayOrder` integer | `products`, `product_images`, `instagram_posts` | Batch/pricing sort order |
| `imageFileId` varchar(100) | `workshops`, `instagram_posts` | Media references |
| Deterministic row IDs | `workshop_registrations` | Idempotent registration |
| `incrementRowColumn(max)` transaction | `workshops.seatsBooked` | Batch-level seat counters |

---

## 4. Existing Workshop Architecture

### 4.1 `workshops` Table

| Column | Type | Size | Required | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `title` | varchar | 150 | ✅ | — | Workshop display title |
| `slug` | varchar | 150 | ✅ | — | URL-safe unique identifier |
| `description` | text | — | ✅ | — | Full workshop description |
| `location` | varchar | 255 | ✅ | — | Venue/location string |
| `eventDate` | datetime | — | ✅ | — | Date of the workshop event |
| `startTime` | varchar | 10 | ✅ | — | Display start time (e.g., "10:00 AM") |
| `endTime` | varchar | 10 | ✅ | — | Display end time (e.g., "12:00 PM") |
| `price` | integer | — | ✅ | — | Workshop price in ₹ |
| `capacity` | integer | — | ✅ | — | Maximum seats available |
| `published` | boolean | — | ✅ | — | Whether visible on public website |
| `imageFileId` | varchar | 100 | ❌ | null | Storage file ID for cover image |
| `seatsBooked` | integer | — | ❌ | null | Atomic counter: seats currently reserved |

**Indexes:**

| Key | Type | Columns |
| --- | --- | --- |
| `workshop_slug_unique` | unique | `slug` |
| `workshop_published_date` | key | `published`, `eventDate` |
| `workshop_location` | key | `location` |

**Status Representation:** Binary `published` boolean (true = published, false = draft). No additional status enum. Past/future derived from `eventDate` comparison in application code (`isWorkshopPast()`).

**Seat Tracking:** `seatsBooked` is an atomic counter managed via `incrementRowColumn(max: capacity)` within Appwrite TablesDB transactions. The authoritative seat count is also independently computed from registrations via `getWorkshopSeatStats()` (cursor-paginated SUM of `numberOfParticipants` where `status !== "CANCELLED"`). The backfill function `backfillWorkshopSeatsBooked()` reconciles the counter against the authoritative registration records.

### 4.2 `workshop_registrations` Table

| Column | Type | Size | Required | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `customerName` | varchar | 150 | ✅ | — | Participant or parent name |
| `phone` | varchar | 20 | ✅ | — | Phone/WhatsApp number |
| `email` | varchar | 150 | ❌ | null | Email address |
| `numberOfParticipants` | integer | — | ✅ | — | Seats reserved (1–20) |
| `message` | text | — | ❌ | null | Optional message/child age |
| `status` | varchar | 30 | ✅ | — | CONFIRMED, PENDING, ATTENDED, CANCELLED |

**Indexes:**

| Key | Type | Columns |
| --- | --- | --- |
| `registration_workshop` | key | `workshopId` |
| `registration_phone` | key | `phone` |
| `registration_status` | key | `status` |
| `registration_created` | key | `$createdAt` |
| `idx_wreg_ws_status` | key | `workshopId`, `status` |

**Capacity Logic:** Statuses `CONFIRMED`, `PENDING`, and `ATTENDED` consume capacity. `CANCELLED` does not. The function `isCapacityConsumingStatus()` encapsulates this rule.

**Duplicate Protection:** Deterministic row ID (`reg-{sha256(workshopId:idempotencyKey).slice(0,24)}`) when client supplies an idempotency key. Before creating, checks if that exact row ID already exists; if so, returns existing registration as an idempotent replay.

**Batch-Related Fields:** None. The current schema has no `batchId` column. All registrations are workshop-level.

---

## 5. Proposed Database Tables

### 5.1 Architecture Options Evaluated

#### Option A: Extend Existing Tables Only (No New Tables)

Encode batch and pricing data as JSON strings in new varchar/text columns on `workshops`.

| Advantage | Disadvantage |
| --- | --- |
| No new tables; simplest migration | JSON in Appwrite TablesDB cannot be indexed or queried |
| Fewest schema changes | Cannot atomically enforce per-batch capacity with `incrementRowColumn` |
| | Registration records cannot reference a specific batch via foreign key |
| | Pricing history not preserved when workshop is edited |

**Verdict:** ❌ Rejected. JSON-in-string prevents the atomic batch-level capacity enforcement that is the core requirement.

#### Option B: 4-Table Design (workshops + batches + pricing + registrations)

Add `workshop_batches` and `workshop_pricing_options` as first-class tables.

| Advantage | Disadvantage |
| --- | --- |
| Atomic `seatsBooked` per batch using proven `incrementRowColumn(max)` | 2 new tables increase total to 10 |
| Pricing history preserved by snapshot at registration time | Additional queries on detail pages |
| Clean foreign keys: registration → batch → workshop | Migration script needed for existing data |
| Each batch has its own age range, timing, capacity | Additional Appwrite attribute/index slots consumed |
| Supports workshop-level OR batch-level pricing | |

**Verdict:** ✅ Recommended. This is the minimum design that supports atomic per-batch capacity.

#### Option C: 3-Table Design (batches + pricing merged)

Combine pricing into the batches table as additional columns.

| Advantage | Disadvantage |
| --- | --- |
| One fewer table | Cannot support multiple pricing options per batch (e.g., child-only vs. child+parent combo) |
| | Inflexible; would require schema changes to add pricing tiers later |

**Verdict:** ❌ Rejected. The requirement explicitly needs multiple pricing options per workshop/batch.

### 5.2 Recommended Design: Option B (4-Table Architecture)

```
workshops (existing, extended)
  ├── workshop_batches (new)
  │     └── seatsBooked atomic counter per batch
  ├── workshop_pricing_options (new)
  │     └── optional batchId for batch-level pricing
  └── workshop_registrations (existing, extended)
        ├── batchId (new, optional for backward compatibility)
        └── pricingSnapshot (new, preserves historical pricing)
```

---

## 6. Attribute Specification

### 6.1 `workshops` Table — Extended

**Existing columns retained unchanged (11):** `title`, `slug`, `description`, `location`, `eventDate`, `startTime`, `endTime`, `price`, `capacity`, `published`, `imageFileId`, `seatsBooked`.

**Proposed new columns:**

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `shortDescription` | varchar | 300 | ❌ | null | Card-level summary (distinct from full `description`) |
| `category` | varchar | 80 | ❌ | null | Workshop category (e.g., "Woodworking", "Art & Craft") |
| `featuredImageId` | varchar | 100 | ❌ | null | Poster/hero image (alias of existing `imageFileId` for new workshops) |
| `galleryImageIds` | varchar | 2000 | ❌ | null | Comma-separated storage file IDs for gallery |
| `venueName` | varchar | 150 | ❌ | null | Named venue (e.g., "MotherWood Studio") |
| `fullAddress` | varchar | 500 | ❌ | null | Complete postal address |
| `city` | varchar | 80 | ❌ | null | City for filtering |
| `state` | varchar | 80 | ❌ | null | State for filtering |
| `googleMapsUrl` | varchar | 500 | ❌ | null | Google Maps link |
| `venueContactPerson` | varchar | 150 | ❌ | null | On-site contact |
| `registrationOpenAt` | datetime | — | ❌ | null | When registration opens |
| `registrationCloseAt` | datetime | — | ❌ | null | When registration closes |
| `activitiesIncluded` | text | — | ❌ | null | Activities description |
| `toolsAndMaterials` | text | — | ❌ | null | Tools/materials provided |
| `takeHomeProject` | text | — | ❌ | null | What participants take home |
| `safetyInformation` | text | — | ❌ | null | Safety guidelines |
| `refreshmentsIncluded` | text | — | ❌ | null | Refreshments description |
| `parentInstructions` | text | — | ❌ | null | Instructions for parents |
| `itemsToBring` | text | — | ❌ | null | Items participants should bring |
| `status` | varchar | 30 | ❌ | "draft" | Enum: draft, published, cancelled, completed |
| `isFeatured` | boolean | — | ❌ | false | Show in featured sections |
| `showRegistrationButton` | boolean | — | ❌ | true | Control registration button visibility |
| `displayOnHomepage` | boolean | — | ❌ | false | Show on home page |

> [!IMPORTANT]
> All new columns are **optional** (required: false) with null defaults. This ensures existing workshop rows remain valid without migration. The existing `published` boolean is preserved; the new `status` varchar provides richer lifecycle states for new workshops. Application code should treat `published === true` as equivalent to `status === "published"` during the transition.

**Backward Compatibility:**
- Existing `imageFileId` remains as-is. New `featuredImageId` is an alias used by new creation forms. For existing rows, `featuredImageId` is null and `imageFileId` continues serving the cover image.
- Existing `price`, `capacity`, `seatsBooked` remain on the workshop for backward compatibility and serve as the "default" pricing/capacity for workshops without explicit batches.
- Existing `startTime`, `endTime` remain as the workshop's default display times.

**Appwrite Column Budget:** Current workshops table uses 11 columns + system columns. Adding 23 new columns brings the total to 34. Appwrite's per-table column limit varies by plan but is generally ≥ 100, so this is well within limits.

### 6.2 `workshop_batches` Table (New)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `batchName` | varchar | 150 | ✅ | — | Display name (e.g., "Morning Batch – Ages 4–6") |
| `startTime` | varchar | 10 | ✅ | — | Batch start time (e.g., "10:00 AM") |
| `endTime` | varchar | 10 | ✅ | — | Batch end time (e.g., "12:00 PM") |
| `minimumAge` | integer | — | ❌ | null | Minimum participant age in years |
| `maximumAge` | integer | — | ❌ | null | Maximum participant age in years |
| `parentParticipation` | varchar | 30 | ❌ | null | "required", "optional", "not_applicable" |
| `projectActivity` | varchar | 255 | ❌ | null | Specific activity for this batch |
| `capacity` | integer | — | ✅ | — | Maximum seats for this batch |
| `seatsBooked` | integer | — | ❌ | 0 | Atomic counter: seats reserved in this batch |
| `isActive` | boolean | — | ✅ | true | Whether batch is open for registration |
| `sortOrder` | integer | — | ❌ | 0 | Display ordering |

**Proposed Indexes:**

| Key | Type | Columns | Purpose |
| --- | --- | --- | --- |
| `idx_batch_workshop` | key | `workshopId` | Look up all batches for a workshop |
| `idx_batch_ws_active` | key | `workshopId`, `isActive` | Filter active batches for a workshop |
| `idx_batch_ws_order` | key | `workshopId`, `sortOrder` | Ordered batch listing |

### 6.3 `workshop_pricing_options` Table (New)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `batchId` | varchar | 50 | ❌ | null | References `workshop_batches.$id` (null = workshop-level pricing) |
| `optionName` | varchar | 150 | ✅ | — | Display name (e.g., "Kids' Entry", "Child + Adult Combo") |
| `pricingType` | varchar | 30 | ✅ | — | "per_child", "per_session", "combo", "multi_pass" |
| `amount` | integer | — | ✅ | — | Price in ₹ (paise not used; integer rupees) |
| `earlyBirdAmount` | integer | — | ❌ | null | Early bird price in ₹ |
| `earlyBirdClosingAt` | datetime | — | ❌ | null | When early bird pricing ends |
| `description` | varchar | 500 | ❌ | null | Pricing option description |
| `isActive` | boolean | — | ✅ | true | Whether this option is available |
| `sortOrder` | integer | — | ❌ | 0 | Display ordering |

**Proposed Indexes:**

| Key | Type | Columns | Purpose |
| --- | --- | --- | --- |
| `idx_price_workshop` | key | `workshopId` | All pricing for a workshop |
| `idx_price_batch` | key | `batchId` | Pricing for a specific batch |
| `idx_price_ws_active` | key | `workshopId`, `isActive` | Active pricing options |

**Pricing Examples:**

| `optionName` | `pricingType` | `amount` | `earlyBirdAmount` | `description` |
| --- | --- | --- | --- | --- |
| Kids' Entry | per_child | 750 | 599 | One child participant |
| Kids' Combo | per_session | 1200 | 999 | Includes materials + refreshments |
| Child + Adult Combo | combo | 1500 | 1299 | One child + one parent |

**Historical Pricing Preservation:** When a registration is created, the selected pricing option's `amount` and `optionName` are snapshot into the registration record as `pricingOptionId`, `pricedAmount`, and `pricingLabel`. This ensures that subsequent admin edits to pricing options never alter historical registration records.

### 6.4 `workshop_registrations` Table — Extended

**Existing columns retained unchanged (7):** `workshopId`, `customerName`, `phone`, `email`, `numberOfParticipants`, `message`, `status`.

**Proposed new columns:**

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `batchId` | varchar | 50 | ❌ | null | References `workshop_batches.$id` |
| `pricingOptionId` | varchar | 50 | ❌ | null | References `workshop_pricing_options.$id` at time of registration |
| `pricedAmount` | integer | — | ❌ | null | Snapshot of the price charged at registration time |
| `pricingLabel` | varchar | 150 | ❌ | null | Snapshot of the pricing option name |
| `childName` | varchar | 150 | ❌ | null | Child participant name |
| `childAge` | integer | — | ❌ | null | Child age at time of registration |

> [!IMPORTANT]
> `batchId` is **optional** (required: false). Existing registrations without a batchId are valid and will be treated as "default batch" registrations in the UI. This ensures zero disruption to existing production data.

**Proposed New Indexes:**

| Key | Type | Columns | Purpose |
| --- | --- | --- | --- |
| `idx_wreg_batch` | key | `batchId` | Look up registrations for a specific batch |
| `idx_wreg_ws_batch` | key | `workshopId`, `batchId` | Composite lookup |

---

## 7. Batch Architecture — seatsBooked Strategy

### 7.1 Atomic Counter vs. Derived Count

| Approach | Pros | Cons |
| --- | --- | --- |
| **Atomic `seatsBooked` counter on batch** | Server-side bounded increment/decrement; proven in existing workshop-level implementation; O(1) capacity check | Counter can drift if writes fail between increment and row create; requires backfill reconciliation |
| **Derived from SUM(registrations)** | Always consistent; no counter drift | No atomic capacity enforcement; race condition window between read and create; O(N) per check |

**Recommended: Atomic counter (`seatsBooked`) on `workshop_batches` with periodic reconciliation.**

This directly extends the proven `workshops.seatsBooked` pattern. The existing `backfillWorkshopSeatsBooked()` function provides the template for a `backfillBatchSeatsBooked()` reconciliation function.

### 7.2 Consistency Strategy

```
                       Appwrite TablesDB Transaction
                    ┌──────────────────────────────────┐
                    │                                  │
  1. createTransaction({})                             │
                    │                                  │
  2. incrementRowColumn({                              │
       tableId: "workshop_batches",                    │
       rowId: batchId,                                 │
       column: "seatsBooked",                          │
       value: participants,                            │
       max: batchCapacity,          ← ATOMIC BOUND     │
       transactionId: tx.$id                           │
     })                                                │
                    │                                  │
  3. createRow({                                       │
       tableId: "workshop_registrations",              │
       rowId: deterministicId,      ← IDEMPOTENT       │
       data: { workshopId, batchId, ... },             │
       transactionId: tx.$id                           │
     })                                                │
                    │                                  │
  4. updateTransaction({                               │
       transactionId: tx.$id,                          │
       commit: true                 ← ALL-OR-NOTHING   │
     })                                                │
                    └──────────────────────────────────┘
                              ON ERROR:
  5. updateTransaction({ transactionId: tx.$id, rollback: true })
```

### 7.3 Transaction Guarantees (per requirement)

| # | Requirement | How Addressed |
| --- | --- | --- |
| 1 | Batch cannot exceed capacity | `incrementRowColumn(max: batchCapacity)` rejects if `seatsBooked + value > max` |
| 2 | Concurrent registrations cannot oversell | Appwrite server-side `incrementRowColumn` is atomic at the row level; two concurrent increments that would exceed `max` → one succeeds, one fails |
| 3 | Registration creation + seat reservation are atomic | Both operations within same `transactionId`; committed together |
| 4 | Failed creation rolls back seat reservation | `rollback: true` on the transaction reverses the increment |
| 5 | Duplicate requests don't consume seats | Deterministic row ID via `reg-{sha256(workshopId:batchId:idempotencyKey)}`. If row exists, return existing registration as idempotent replay (checked before transaction) |
| 6 | Cancelled registrations release seats | `decrementRowColumn(min: 0)` within a transaction when status changes to `CANCELLED` |
| 7 | Changing batches doesn't create inconsistent counters | Batch change = transaction with: decrement old batch → increment new batch → update registration's `batchId`. All within single transaction. |
| 8 | Capacity cannot be reduced below confirmed registrations | Admin capacity-edit endpoint reads current `seatsBooked`, rejects if `newCapacity < seatsBooked` |

### 7.4 Transaction Steps — Registration Creation

```javascript
// Step 1: Validate inputs, check workshop published, check batch active
// Step 2: Check idempotency (deterministic row ID lookup)
// Step 3: Begin transaction
const tx = await tablesDB.createTransaction({});
try {
  // Step 4: Atomically reserve seats on the BATCH
  await tablesDB.incrementRowColumn({
    databaseId, tableId: "workshop_batches", rowId: batchId,
    column: "seatsBooked", value: participants,
    max: batchCapacity, transactionId: tx.$id,
  });
  
  // Step 5: Create registration row
  await tablesDB.createRow({
    databaseId, tableId: "workshop_registrations",
    rowId: deterministicRowId,
    data: { workshopId, batchId, customerName, phone, ... },
    transactionId: tx.$id,
  });
  
  // Step 6: Commit
  await tablesDB.updateTransaction({
    transactionId: tx.$id, commit: true,
  });
  
  return { success: true };
} catch (error) {
  // Step 7: Rollback
  await tablesDB.updateTransaction({
    transactionId: tx.$id, rollback: true,
  }).catch(() => {});
  
  // Step 8: Classify error
  if (isCapacityExceeded(error)) throw capacityError;
  if (isDuplicateRow(error)) throw duplicateError;
  throw error;
}
```

### 7.5 Transaction Steps — Cancellation (Seat Release)

```javascript
const tx = await tablesDB.createTransaction({});
try {
  await tablesDB.decrementRowColumn({
    databaseId, tableId: "workshop_batches", rowId: batchId,
    column: "seatsBooked", value: participants,
    min: 0, transactionId: tx.$id,
  });
  
  await tablesDB.updateRow({
    databaseId, tableId: "workshop_registrations",
    rowId: registrationId,
    data: { status: "CANCELLED" },
    transactionId: tx.$id,
  });
  
  await tablesDB.updateTransaction({
    transactionId: tx.$id, commit: true,
  });
} catch (error) {
  await tablesDB.updateTransaction({
    transactionId: tx.$id, rollback: true,
  }).catch(() => {});
  throw error;
}
```

---

## 8. Pricing Architecture

### 8.1 Pricing Lifecycle

```
Admin creates pricing option
       ↓
Option stored in workshop_pricing_options
       ↓
Public user selects option during registration
       ↓
Registration row snapshots: pricingOptionId, pricedAmount, pricingLabel
       ↓
Admin edits pricing option (future registrations see new price)
       ↓
Existing registration records retain original snapshot ✅
```

### 8.2 Workshop-Level vs. Batch-Level Pricing

| Scenario | `batchId` on pricing option | Behavior |
| --- | --- | --- |
| All batches share same pricing | null | Public page shows pricing once; applies to all batch selections |
| Batches have different pricing | set to specific batch | Public page shows pricing under each batch; user selects batch first, then sees applicable pricing |
| Mixed | some null, some batch-specific | Workshop-level options shown for all batches; batch-specific options shown only for their batch |

### 8.3 Early Bird Pricing

When `earlyBirdAmount` is set and `earlyBirdClosingAt` is in the future, the registration form displays the early bird price. At registration time:
- If `now < earlyBirdClosingAt`: `pricedAmount = earlyBirdAmount`
- If `now >= earlyBirdClosingAt` or no early bird configured: `pricedAmount = amount`

This logic runs server-side during registration creation to prevent client-side manipulation.

---

## 9. Concurrency and Consistency Analysis

### 9.1 Appwrite TablesDB Transaction Semantics

**SDK-Supported (verified in `node-appwrite@32.3.0`):**

| Method | Parameters | Verified |
| --- | --- | --- |
| `createTransaction` | `{ ttl? }` | ✅ SDK source inspected |
| `updateTransaction` | `{ transactionId, commit?, rollback? }` | ✅ SDK source inspected |
| `deleteTransaction` | `{ transactionId }` | ✅ SDK source inspected |
| `incrementRowColumn` | `{ databaseId, tableId, rowId, column, value?, max?, transactionId? }` | ✅ SDK source inspected, used in production |
| `decrementRowColumn` | `{ databaseId, tableId, rowId, column, value?, min?, transactionId? }` | ✅ SDK source inspected, used in production |
| `createRow` | `{ ..., transactionId? }` | ✅ SDK source inspected, used in production |
| `updateRow` | `{ ..., transactionId? }` | ✅ SDK source inspected, used in production |
| `deleteRow` | `{ ..., transactionId? }` | ✅ SDK source inspected |

**Verified Implementation Behavior (from existing codebase):**

- `incrementRowColumn(max)` correctly enforces upper bound — when `seatsBooked + value > max`, the operation fails and the transaction can be rolled back. This is confirmed by the existing `createPublicWorkshopRegistration` Path 2A implementation.
- Transaction commit is all-or-nothing — if any operation within the transaction fails, `rollback: true` reverses all buffered operations.
- Transaction rollback is best-effort idempotent — the existing code wraps `rollback` in `.catch(() => {})`.

**Appwrite Cloud Semantics — NOT Independently Verified:**

| Semantic | Assumption | Risk |
| --- | --- | --- |
| Transaction isolation level | Assumed serializable for operations on the same row | Medium — Appwrite documentation does not specify isolation level |
| Transaction TTL behavior | Assumed auto-rollback after TTL expiry | Low — TTL parameter exists but timeout behavior undocumented |
| Cross-table transaction atomicity | Assumed atomic (increment on batch table + create on registration table) | Medium — existing code already relies on this for workshop-level transactions |
| `incrementRowColumn` atomicity under concurrent access | Assumed row-level locking or CAS | Low — existing production usage has not reported overselling |

> [!WARNING]
> The transaction isolation level is the primary consistency risk. If Appwrite uses read-committed rather than serializable isolation, two concurrent transactions could both read the same `seatsBooked` value and both succeed. However, `incrementRowColumn(max)` is a server-side atomic operation that should prevent this regardless of isolation level, because the max check and increment are a single atomic operation. The existing production system has operated without reported overselling.

### 9.2 Fallback Path

If `seatsBooked` is not yet provisioned on `workshop_batches` (e.g., during gradual migration), the existing "Path 2B" fallback applies: cursor-paginated read of all registrations → SUM → check capacity → create registration → post-insert verification with deterministic tie-breaking. This path has a theoretical race window but is the proven safe fallback.

---

## 10. Relationship and Index Design

### 10.1 Entity-Relationship Diagram

```mermaid
erDiagram
    workshops ||--o{ workshop_batches : "has batches"
    workshops ||--o{ workshop_pricing_options : "has pricing"
    workshops ||--o{ workshop_registrations : "has registrations"
    workshop_batches ||--o{ workshop_registrations : "batch registrations"
    workshop_batches ||--o{ workshop_pricing_options : "batch-specific pricing"
    workshop_pricing_options ||--o{ workshop_registrations : "selected pricing"

    workshops {
        string id PK
        string title
        string slug UK
        text description
        string shortDescription
        string category
        string location
        string venueName
        string fullAddress
        string city
        string state
        string googleMapsUrl
        string venueContactPerson
        datetime eventDate
        string startTime
        string endTime
        datetime registrationOpenAt
        datetime registrationCloseAt
        integer price
        integer capacity
        integer seatsBooked
        boolean published
        string status
        boolean isFeatured
        boolean showRegistrationButton
        boolean displayOnHomepage
        string imageFileId FK
        string featuredImageId FK
        string galleryImageIds
        text activitiesIncluded
        text toolsAndMaterials
        text takeHomeProject
        text safetyInformation
        text refreshmentsIncluded
        text parentInstructions
        text itemsToBring
    }

    workshop_batches {
        string id PK
        string workshopId FK
        string batchName
        string startTime
        string endTime
        integer minimumAge
        integer maximumAge
        string parentParticipation
        string projectActivity
        integer capacity
        integer seatsBooked
        boolean isActive
        integer sortOrder
    }

    workshop_pricing_options {
        string id PK
        string workshopId FK
        string batchId FK
        string optionName
        string pricingType
        integer amount
        integer earlyBirdAmount
        datetime earlyBirdClosingAt
        string description
        boolean isActive
        integer sortOrder
    }

    workshop_registrations {
        string id PK
        string workshopId FK
        string batchId FK
        string pricingOptionId FK
        string customerName
        string phone
        string email
        integer numberOfParticipants
        text message
        string status
        integer pricedAmount
        string pricingLabel
        string childName
        integer childAge
    }
```

### 10.2 Complete Index Inventory

#### Existing Indexes (Retained)

| Table | Key | Type | Columns |
| --- | --- | --- | --- |
| `workshops` | `workshop_slug_unique` | unique | `slug` |
| `workshops` | `workshop_published_date` | key | `published`, `eventDate` |
| `workshops` | `workshop_location` | key | `location` |
| `workshop_registrations` | `registration_workshop` | key | `workshopId` |
| `workshop_registrations` | `registration_phone` | key | `phone` |
| `workshop_registrations` | `registration_status` | key | `status` |
| `workshop_registrations` | `registration_created` | key | `$createdAt` |
| `workshop_registrations` | `idx_wreg_ws_status` | key | `workshopId`, `status` |

#### Proposed New Indexes

| Table | Key | Type | Columns | Priority |
| --- | --- | --- | --- | --- |
| `workshops` | `idx_ws_status_date` | key | `status`, `eventDate` | P1 |
| `workshops` | `idx_ws_featured` | key | `isFeatured`, `published` | P2 |
| `workshops` | `idx_ws_category` | key | `category` | P3 |
| `workshop_batches` | `idx_batch_workshop` | key | `workshopId` | P1 |
| `workshop_batches` | `idx_batch_ws_active` | key | `workshopId`, `isActive` | P1 |
| `workshop_batches` | `idx_batch_ws_order` | key | `workshopId`, `sortOrder` | P2 |
| `workshop_pricing_options` | `idx_price_workshop` | key | `workshopId` | P1 |
| `workshop_pricing_options` | `idx_price_batch` | key | `batchId` | P2 |
| `workshop_pricing_options` | `idx_price_ws_active` | key | `workshopId`, `isActive` | P2 |
| `workshop_registrations` | `idx_wreg_batch` | key | `batchId` | P1 |
| `workshop_registrations` | `idx_wreg_ws_batch` | key | `workshopId`, `batchId` | P1 |

**Appwrite Index Budget:** Current database uses 28 indexes across 8 tables. Adding 11 new indexes brings the total to 39. Appwrite Cloud's per-database index limit varies by plan. The most critical indexes (P1) should be created first; P2/P3 can be deferred if limits are approached.

---

## 11. Backward-Compatible Migration Plan

### 11.1 Migration Principles

1. **No data loss.** Every existing workshop row and registration row remains accessible.
2. **No breaking changes.** Existing API endpoints and UI continue functioning throughout migration.
3. **Additive only.** New columns are optional; new tables are independent.
4. **Gradual rollout.** Old workshops work as "batchless" workshops; new workshops use the full batch/pricing system.

### 11.2 Migration Steps

#### Phase M1: Schema Extension (W2)

1. Add new optional columns to `workshops` table (all `required: false`).
2. Add new optional columns to `workshop_registrations` table (`batchId`, `pricingOptionId`, `pricedAmount`, `pricingLabel`, `childName`, `childAge` — all `required: false`).
3. Create `workshop_batches` table with all columns and indexes.
4. Create `workshop_pricing_options` table with all columns and indexes.
5. Add new indexes on existing tables.

**Wait for all columns/indexes to reach `available` status before proceeding.**

#### Phase M2: Default Batch Generation (W3)

For each existing workshop:

1. Create a "default batch" row in `workshop_batches`:
   ```json
   {
     "workshopId": "<existing workshop $id>",
     "batchName": "Default Session",
     "startTime": "<workshop.startTime>",
     "endTime": "<workshop.endTime>",
     "capacity": "<workshop.capacity>",
     "seatsBooked": "<workshop.seatsBooked or computed>",
     "isActive": true,
     "sortOrder": 0
   }
   ```

2. Create a "default pricing" row in `workshop_pricing_options`:
   ```json
   {
     "workshopId": "<existing workshop $id>",
     "batchId": null,
     "optionName": "Registration",
     "pricingType": "per_child",
     "amount": "<workshop.price>",
     "isActive": true,
     "sortOrder": 0
   }
   ```

3. Update all existing registrations for this workshop:
   ```json
   {
     "batchId": "<default batch $id>",
     "pricedAmount": "<workshop.price>",
     "pricingLabel": "Registration"
   }
   ```

#### Phase M3: Application Code Update (W4)

1. Update `createPublicWorkshopRegistration` to accept `batchId` and `pricingOptionId`.
2. When `batchId` is provided: use batch-level `incrementRowColumn(max)`.
3. When `batchId` is null: fall back to workshop-level `incrementRowColumn(max)` (existing behavior).
4. Update admin forms to support batch and pricing management.
5. Update public workshop detail pages to display batches and pricing.

#### Phase M4: Verification (W5)

1. Verify all existing registrations have correct `batchId` assignments.
2. Run `backfillBatchSeatsBooked()` to reconcile counters.
3. Verify public and admin pages display correctly for both old and new workshops.

### 11.3 Historical Registration Approach

**Recommended: Assign existing registrations to a legacy "default batch."**

| Approach | Advantage | Disadvantage | Verdict |
| --- | --- | --- | --- |
| Leave `batchId` null on old registrations | Zero migration writes | Query complexity: must handle null batchId everywhere | ❌ |
| Assign to "default batch" | Clean queries; all registrations have a batch; batch `seatsBooked` is accurate | Requires migration write per registration | ✅ Recommended |
| Create "legacy" label batch | Explicitly marks old data | Same as above but with confusing "legacy" label | ❌ |

**Justification:** Assigning to a default batch means:
- `seatsBooked` on the default batch accurately reflects existing reservations.
- Batch-level queries work uniformly without null-handling branches.
- The admin UI can display the default batch as "Default Session" with the workshop's original time/capacity.
- The public UI shows the same information as before (single session).

---

## 12. Public and Admin Compatibility

### 12.1 Admin Operations

| Operation | Current | With New Schema |
| --- | --- | --- |
| Create workshop | Single form with time/price/capacity | Same form, plus optional "Add Batch" and "Add Pricing Option" sections |
| Edit workshop | Inline fields | Same, with batch and pricing sub-sections |
| Add/remove batches | N/A | New batch management panel within workshop edit |
| Add/edit pricing | Single price field | New pricing options panel; supports multiple options |
| Upload poster/gallery | Cover image upload | Same pattern, plus gallery multi-upload |
| Publish/unpublish | Toggle `published` boolean | Same; also supports `status` enum for richer lifecycle |
| View registrations | Flat list per workshop | Grouped by batch with batch-level seat counts |
| View batch availability | N/A | Per-batch `seatsBooked / capacity` display |

### 12.2 Public Website

| Feature | Current | With New Schema |
| --- | --- | --- |
| Workshop cards | Title, date, time, location, price, seats | Same, with optional category badge |
| Workshop detail | Description, single time slot, single price | Multi-batch selection, age group info, multiple pricing options |
| Batch selection | N/A | Batch cards showing time, age range, activity, availability |
| Pricing selection | Fixed price shown | Pricing option radio buttons with early bird display |
| Registration | Name, phone, email, participants, message | Same, plus batchId, pricingOptionId, childName, childAge |
| Availability | `seatsRemaining` per workshop | `seatsRemaining` per batch |
| Past workshops | "Workshop Ended" button | Same |
| Full workshops | "Seats Full" button | Per-batch "Full" badge; other batches may still be available |

### 12.3 Transition Period Compatibility

During migration (between M1 and M4):
- **Existing workshops without batches:** Continue to function exactly as today. The `batchId` on registrations is null; seat tracking uses workshop-level `seatsBooked`.
- **New workshops with batches:** Use batch-level `seatsBooked` for capacity enforcement.
- **Public workshop list API:** Returns all published workshops regardless of batch configuration. Batch details are fetched on the detail page.
- **Admin workshop list API:** Returns all workshops. Batch count is shown in the admin table.

---

## 13. Appwrite Constraints

### 13.1 Verified SDK Capabilities (`node-appwrite@32.3.0`)

| Capability | Status | Evidence |
| --- | --- | --- |
| `createTransaction({})` | ✅ Verified | SDK source; production usage in `workshops.js:734` |
| `updateTransaction({ commit: true })` | ✅ Verified | SDK source; production usage in `workshops.js:762` |
| `updateTransaction({ rollback: true })` | ✅ Verified | SDK source; production usage in `workshops.js:775` |
| `incrementRowColumn({ max, transactionId })` | ✅ Verified | SDK source; production usage in `workshops.js:736` |
| `decrementRowColumn({ min, transactionId })` | ✅ Verified | SDK source; production usage in `workshops.js:1022` |
| `createRow({ transactionId })` | ✅ Verified | SDK source; production usage in `workshops.js:746` |
| `updateRow({ transactionId })` | ✅ Verified | SDK source; production usage in `workshops.js:1043` |
| `deleteRow({ transactionId })` | ✅ Verified | SDK source; not currently used in transactions |
| `upsertRow({})` | ✅ Verified | SDK source; used in backup restore |
| Cross-table operations within single transaction | ✅ In production | `workshops.js` increments `workshops.seatsBooked` and creates `workshop_registrations` row in same transaction |

### 13.2 Appwrite Cloud Semantics — Not Independently Verified

| Semantic | Risk Level | Mitigation |
| --- | --- | --- |
| Transaction isolation level (serializable vs read-committed) | Medium | `incrementRowColumn(max)` is an atomic server-side operation; application-level idempotency keys |
| Transaction TTL auto-rollback | Low | Use explicit `rollback: true` on all error paths |
| Maximum operations per transaction | Low | Current max is 2–3 ops; well within any reasonable limit |
| Transaction timeout under high load | Low | TTL parameter available; use explicit timeout in application |
| Per-table column limit | Low | Adding ~23 columns to `workshops` (34 total); likely well within limit |
| Per-table index limit | Low | Current max 5 indexes on any table; adding 3–4 more per table |
| Per-database table limit | Low | Adding 2 tables (10 total) |

---

## 14. Risks and Unresolved Decisions

### 14.1 Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Transaction isolation level uncertainty | Medium | `incrementRowColumn(max)` provides atomic bound enforcement regardless; post-insert verification as fallback |
| `seatsBooked` counter drift on batches | Low | Scheduled `backfillBatchSeatsBooked()` reconciliation (same pattern as existing `backfillWorkshopSeatsBooked()`) |
| Appwrite attribute limits on `workshops` table | Low | All new columns are optional text/varchar; monitor `bytesUsed` vs `bytesMax` |
| Migration downtime | Low | All schema changes are additive; application code changes are backward-compatible |
| `galleryImageIds` as comma-separated string | Low | Not queryable; acceptable since gallery display is per-workshop |

### 14.2 Unresolved Decisions (For Review)

| Decision | Options | Recommendation |
| --- | --- | --- |
| Should existing `price`, `capacity`, `seatsBooked` on `workshops` be deprecated after migration? | (A) Remove after migration; (B) Keep as workshop-level defaults for batchless workshops; (C) Keep indefinitely | **(B)** — Keep as defaults. Some workshops may never need batches. |
| Should `galleryImageIds` use a separate table (like `product_images`) instead of comma-separated string? | (A) Separate `workshop_images` table; (B) Comma-separated in varchar | **(B)** for now — gallery ordering is simpler with a string; migrate to table if gallery editing becomes complex. |
| Should `status` enum replace `published` boolean? | (A) Both coexist; (B) Deprecate `published` | **(A)** — Coexist during transition. `published === true` ↔ `status === "published"`. Application code normalizes both. |
| Should registration `pricedAmount` be in paise (cents) or rupees? | (A) Paise; (B) Rupees | **(B)** — Consistent with existing `price` integer (whole rupees). |
| Maximum batches per workshop? | (A) Application-enforced limit (e.g., 10); (B) No limit | **(A)** — Enforce 10-batch limit in application code. |

---

## 15. Recommended Implementation Sequence (W2–W5)

| Batch | Scope | Key Deliverables |
| --- | --- | --- |
| **W2** | Schema provisioning | Create `workshop_batches` and `workshop_pricing_options` tables in Appwrite. Add new columns to `workshops` and `workshop_registrations`. Add all new indexes. Verify `available` status. Update `recreate-staging-schema.mjs` and `production-schema-export.json`. |
| **W3** | Backend implementation | Implement batch CRUD API (`/api/admin/workshops/[id]/batches`). Implement pricing CRUD API. Update registration creation for batch-level capacity. Implement batch-level `seatsBooked` transaction. Implement `backfillBatchSeatsBooked()`. Write default-batch migration script (read-only until approved). |
| **W4** | Admin UI | Extend `AdminWorkshopsClient` with batch management panel. Add pricing option editor. Add per-batch registration viewer. Add batch availability display. |
| **W5** | Public UI + migration | Extend `PublicWorkshopsList` with batch selection. Add pricing option selection to registration form. Extend registration modal with batch/pricing/child fields. Execute default-batch migration for existing workshops. Run backfill verification. |

---

## 16. Files Inspected

### Source Files

| File | Lines | Purpose |
| --- | --- | --- |
| `src/lib/appwrite/workshops.js` | 1,144 | Core workshop CRUD, registration, transactions |
| `src/lib/appwrite/config.js` | 53 | Appwrite configuration constants |
| `src/lib/appwrite/server.js` | 36 | Appwrite server client initialization |
| `src/lib/appwrite/storage.js` | 418 | Media file management |
| `src/lib/appwrite/client.js` | — | Client-side Appwrite config |
| `src/lib/appwrite/products.js` | — | Product CRUD (reference pattern) |
| `src/lib/appwrite/enquiries.js` | — | Enquiry CRUD (reference pattern) |
| `src/lib/appwrite/enquiryNotes.js` | — | Enquiry notes (reference pattern) |
| `src/lib/appwrite/instagram.js` | — | Instagram management (reference pattern) |
| `src/lib/appwrite/settings.js` | — | Site settings (reference pattern) |
| `src/lib/adminWorkshopRegistrationsClient.js` | 57 | Client-side registration fetcher |
| `src/lib/backup/tableRegistry.mjs` | 106 | Backup table registry |
| `src/app/api/workshops/route.js` | 25 | Public workshop list API |
| `src/app/api/workshops/[id]/route.js` | 70 | Public workshop detail API |
| `src/app/api/workshops/[id]/registrations/route.js` | 122 | Public registration API |
| `src/app/api/admin/workshops/route.js` | 92 | Admin workshop list/create API |
| `src/app/api/admin/workshops/[id]/route.js` | 83 | Admin workshop CRUD API |
| `src/app/api/admin/workshops/[id]/image/route.js` | — | Workshop image upload API |
| `src/app/api/admin/workshops/[id]/registrations/route.js` | 62 | Admin registrations list/export |
| `src/app/api/admin/workshops/[id]/registrations/[registrationId]/route.js` | 40 | Admin registration status update |
| `src/app/admin/workshops/page.js` | — | Admin workshops page |
| `src/components/AdminWorkshopsClient.js` | 978 | Admin workshop management UI |
| `src/components/PublicWorkshopsList.js` | 377 | Public workshop cards and registration |

### Schema and Configuration Files

| File | Purpose |
| --- | --- |
| `scripts/recreate-staging-schema.mjs` | Staging schema recreation script |
| `reports/production-schema-export.json` | Production schema export (8 tables, 61 columns, 28 indexes) |

### Reports Reviewed

| Report | Purpose |
| --- | --- |
| `reports/PHASE_8/PHASE_8_1_SECURITY_AUDIT.md` | Phase 8.1 security findings |
| `reports/PHASE_8/PHASE_8_2_RELIABILITY_AUDIT.md` | Phase 8.2 reliability findings |
| `reports/PHASE_8/PHASE_8_3_PRODUCTION_READINESS_ASSESSMENT.md` | Phase 8.3 production readiness |

### SDK Inspection

| Artifact | Method |
| --- | --- |
| `node-appwrite@32.3.0` TablesDB class | Runtime method enumeration (82 methods) |
| `createTransaction` function source | Full source code inspection |
| `incrementRowColumn` function source | Full source code inspection |
| `decrementRowColumn` function source | Full source code inspection |

---

## 17. Existing Data Preservation Strategy

| Existing Data | Preserved | Method |
| --- | --- | --- |
| Workshop IDs (`$id`) | ✅ | No modification to existing rows |
| Workshop `$createdAt` / `$updatedAt` | ✅ | Only new optional columns are added |
| Workshop `title`, `slug`, `description` | ✅ | Retained unchanged |
| Workshop `location`, `eventDate`, `startTime`, `endTime` | ✅ | Retained; also copied to default batch |
| Workshop `price`, `capacity`, `seatsBooked` | ✅ | Retained; also copied to default batch and pricing option |
| Workshop `published` boolean | ✅ | Retained; `status` varchar added alongside |
| Workshop `imageFileId` | ✅ | Retained; `featuredImageId` added as optional alias |
| Registration IDs (`$id`) | ✅ | No modification to existing rows |
| Registration `workshopId`, `customerName`, `phone`, `email` | ✅ | Retained unchanged |
| Registration `numberOfParticipants`, `message`, `status` | ✅ | Retained unchanged |
| Registration `$createdAt` | ✅ | Retained unchanged |
| Published workshop pages | ✅ | Existing public API and UI continue functioning |
| Registration idempotency keys | ✅ | Deterministic row ID pattern preserved |

---

## 18. Confirmation: No Code or Database Changes

> [!IMPORTANT]
> **This report is strictly read-only.** The following confirms that no modifications were made during this analysis:
>
> - ❌ No application code was modified
> - ❌ No Appwrite tables were created or deleted
> - ❌ No Appwrite attributes or indexes were modified
> - ❌ No production or staging data was modified
> - ❌ No storage files were uploaded or deleted
> - ❌ No registrations were executed
> - ❌ No migrations were run
> - ❌ No Vercel deployments were triggered
> - ❌ No Upstash configuration was changed
> - ❌ No GitHub pushes were made
> - ❌ No uncommitted changes were discarded
>
> All findings are based on static analysis of source code, schema exports, SDK method inspection, and previous phase reports.

---

*Report generated as part of Batch W1. Awaiting explicit approval before proceeding to Batch W2 (Schema Provisioning).*

