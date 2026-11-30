# W1.1: Workshop Data Model Refinement

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Backend:** Appwrite Cloud (`sgp.cloud.appwrite.io/v1`)  
**Database:** `motherwood_database`  
**SDK:** `node-appwrite@32.3.0`  
**Framework:** Next.js 16 App Router  
**Report Date:** 2026-11-30  
**Report Type:** Read-Only Architecture Refinement (Supersedes W1 Data Model Proposal)  
**Phase:** W1.1 (Architecture Design Only — No Code, Schema, or Data Changes)

---

## 1. Executive Summary

This report refines the Phase W1 workshop architecture ([WORKSHOP_SCHEMA_ANALYSIS_W1.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_ANALYSIS_W1.md)) into a production-ready **five-table architecture** before Phase W2 schema provisioning begins.

### Key Refinements Over W1

1. **Five-Table Architecture:** Adds `workshop_images` as a first-class table (matching the existing `product_images` pattern) instead of a comma-separated `galleryImageIds` string and `featuredImageId` alias on `workshops`.
2. **Multi-Date Batch Scheduling:** Adds `eventDate` to `workshop_batches` so a single workshop can span multiple dates and time slots (e.g., Ages 3–6 with parents 10 AM–1 PM, Ages 7+ independent 2 PM–5 PM, or sessions across different dates), with an application-enforced limit of **10 active batches per workshop**. Registration open/close windows remain at the **workshop level**.
3. **Participant vs. Physical Seat Accounting:** Separates `childCount`, `adultCount`, and `totalParticipants` from `seatsConsumed` on `workshop_registrations` (e.g., 1 child + 1 accompanying adult = 2 physical seats). All seat and price calculations are strictly server-side.
4. **Rich Pricing & Immutable Snapshots:** Extends `workshop_pricing_options` with `includedChildren`, `includedAdults`, and `seatsPerUnit`, and expands `workshop_registrations` with full pricing snapshots (`pricingOptionId`, `pricingTypeSnapshot`, `pricingLabel`, `baseAmountSnapshot`, `discountAmountSnapshot`, `finalAmountSnapshot`, `currency`, `seatsConsumed`) in integer INR.
5. **Lifecycle Status vs. Registration Availability:** Cleanly separates stored workshop lifecycle (`Draft`, `Upcoming`, `Completed`, `Cancelled`) from calculated registration availability (`Not Open`, `Open`, `Fully Booked`, `Closed`), while keeping `workshops.published` synchronized for zero-downtime backward compatibility.
6. **Expanded Transaction & Failure Modeling:** Documents exact Appwrite TablesDB transaction sequences for registration creation, cancellation, batch transfer, quantity updates, and capacity reductions, explicitly distinguishing verified `node-appwrite@32.3.0` SDK behavior from unverified Appwrite Cloud isolation guarantees.

### Evidence Classification Used Throughout This Report

Every claim in this document is tagged or grouped into one of three categories:
- **Verified Existing Behavior:** Directly observed in `src/lib/appwrite/workshops.js`, `src/lib/appwrite/storage.js`, `src/lib/backup/tableRegistry.mjs`, `reports/production-schema-export.json`, or `node_modules/node-appwrite`.
- **Proposed Design Decision:** New schema, business rule, or transaction flow recommended for W2–W5 implementation.
- **Assumption Requiring Staging Verification:** Appwrite Cloud runtime behavior or quota limit that cannot be confirmed from static SDK/code inspection alone.

---

## 2. Final Five-Table Architecture

### 2.1 Table Overview and Responsibilities

| Table ID | Status | Responsibility | Data Ownership |
| --- | --- | --- | --- |
| `workshops` | Existing (extended) | Core workshop metadata, venue, content, publishing flags, registration window, and legacy fallback fields (`price`, `capacity`, `seatsBooked`, `imageFileId`). | Workshop aggregate root; owns lifecycle status and shared content. |
| `workshop_batches` | New | Individual scheduled sessions (date, time window, age bounds, parent participation, activity, capacity, atomic `seatsBooked` counter). | Owned by `workshops` (`workshopId`); owns per-session capacity and scheduling. |
| `workshop_pricing_options` | New | Registration packages (per child, per session, child+parent combo, multi-pass) with optional early-bird and optional batch scoping (`batchId`). | Owned by `workshops` (`workshopId`), optionally scoped to `workshop_batches` (`batchId`). |
| `workshop_registrations` | Existing (extended) | Customer bookings, participant breakdown (`childCount`, `adultCount`), physical `seatsConsumed`, and immutable pricing/label snapshots. | Owned by `workshops` (`workshopId`) and `workshop_batches` (`batchId`); retains historical snapshot even if pricing/batch changes. |
| `workshop_images` | New | Poster, featured, and gallery image references pointing to Appwrite Storage (`imagesBucketId`), with `displayOrder` and `isPrimary`. | Owned by `workshops` (`workshopId`); mirrors `product_images` pattern. |

### 2.2 Why Five Tables Instead of Four (W1)

- **W1 Proposal:** Stored `featuredImageId` and comma-separated `galleryImageIds` on `workshops`.
- **W1.1 Refinement:** Dedicated `workshop_images` table:
  - Avoids `varchar(2000)` truncation and comma-splitting fragility.
  - Supports `imageType` (`poster`, `featured`, `gallery`), `altText` for accessibility/SEO, `displayOrder` for deterministic sorting, and `isPrimary` for hero selection.
  - Matches the proven `product_images` table already in production (`reports/production-schema-export.json`).
  - Reduces column pressure on `workshops`.

---

## 3. Complete Column Specifications

> [!IMPORTANT]
> **Existing Production Columns Preserved:** No existing column on `workshops` or `workshop_registrations` is removed or renamed. All new columns on existing tables are `required: false` with safe `null` or scalar defaults.

### 3.1 `workshops` Table (Existing — Extended)

#### Existing Columns Retained Unchanged (12)

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `title` | varchar | 150 | ✅ | — | Verified in `production-schema-export.json` & `workshops.js` |
| `slug` | varchar | 150 | ✅ | — | Unique index `workshop_slug_unique` |
| `description` | text | — | ✅ | — | Full workshop description |
| `location` | varchar | 255 | ✅ | — | Legacy location summary; retained for compatibility |
| `eventDate` | datetime | — | ✅ | — | Primary/initial event date; fallback for legacy workshops |
| `startTime` | varchar | 10 | ✅ | — | Legacy/default start time |
| `endTime` | varchar | 10 | ✅ | — | Legacy/default end time |
| `price` | integer | — | ✅ | — | Legacy/default price in integer INR |
| `capacity` | integer | — | ✅ | — | Legacy/default capacity |
| `published` | boolean | — | ✅ | — | Public visibility flag; kept synchronized with `status` |
| `imageFileId` | varchar | 100 | ❌ | `null` | Legacy cover image file ID; retained for compatibility |
| `seatsBooked` | integer | — | ❌ | `null` | Legacy atomic counter for batchless workshops |

#### Proposed New Optional Columns (21)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `shortDescription` | varchar | 300 | ❌ | `null` | Card/listing summary |
| `category` | varchar | 80 | ❌ | `null` | Workshop category (e.g., `Woodworking`, `Art & Craft`) |
| `venueName` | varchar | 150 | ❌ | `null` | Named venue |
| `fullAddress` | varchar | 500 | ❌ | `null` | Full postal address |
| `city` | varchar | 80 | ❌ | `null` | City for display/filtering |
| `state` | varchar | 80 | ❌ | `null` | State for display/filtering |
| `googleMapsUrl` | varchar | 500 | ❌ | `null` | Google Maps link |
| `venueContactPerson` | varchar | 150 | ❌ | `null` | On-site contact person |
| `registrationOpenAt` | datetime | — | ❌ | `null` | Workshop-level registration opening timestamp (UTC ISO) |
| `registrationCloseAt` | datetime | — | ❌ | `null` | Workshop-level registration closing timestamp (UTC ISO) |
| `activitiesIncluded` | text | — | ❌ | `null` | Activities included |
| `toolsAndMaterials` | text | — | ❌ | `null` | Tools and materials provided |
| `takeHomeProject` | text | — | ❌ | `null` | Take-home project description |
| `safetyInformation` | text | — | ❌ | `null` | Safety and supervision information |
| `refreshmentsIncluded` | text | — | ❌ | `null` | Refreshments included |
| `parentInstructions` | text | — | ❌ | `null` | Special instructions for parents |
| `itemsToBring` | text | — | ❌ | `null` | Items participants should bring |
| `status` | varchar | 30 | ❌ | `null` | Stored lifecycle: `"draft"`, `"upcoming"`, `"completed"`, `"cancelled"` |
| `isFeatured` | boolean | — | ❌ | `false` | Featured workshop flag |
| `showRegistrationButton` | boolean | — | ❌ | `true` | Controls registration CTA visibility |
| `displayOnHomepage` | boolean | — | ❌ | `false` | Controls homepage showcase inclusion |

*Note: `featuredImageId` and `galleryImageIds` from W1 are removed in W1.1 because `workshop_images` handles all poster, featured, and gallery images.*

---

### 3.2 `workshop_batches` Table (New)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `batchName` | varchar | 150 | ✅ | — | Display label (e.g., `"Morning – Ages 3–6 with Parents"`) |
| `eventDate` | datetime | — | ❌ | `null` | Session-specific date (UTC ISO). Required in app validation for new batches; falls back to `workshops.eventDate` if `null` |
| `startTime` | varchar | 10 | ✅ | — | Display start time (e.g., `"10:00 AM"`) |
| `endTime` | varchar | 10 | ✅ | — | Display end time (e.g., `"01:00 PM"`) |
| `minimumAge` | integer | — | ❌ | `null` | Minimum participant age in years (inclusive) |
| `maximumAge` | integer | — | ❌ | `null` | Maximum participant age in years (inclusive; `null` = no upper bound, e.g., `7+`) |
| `parentParticipation` | varchar | 30 | ❌ | `null` | `"required"`, `"optional"`, `"independent"` (or `"not_applicable"`) |
| `projectActivity` | varchar | 255 | ❌ | `null` | Batch-specific project or activity focus |
| `capacity` | integer | — | ✅ | — | Maximum physical seats for this batch (`>= 1`) |
| `seatsBooked` | integer | — | ❌ | `0` | Atomic counter of physical seats currently consumed |
| `isActive` | boolean | — | ✅ | `true` | Admin toggle; max 10 active batches per workshop enforced in app |
| `sortOrder` | integer | — | ❌ | `0` | Deterministic display ordering |

#### Batch Scheduling Design Decisions

1. **Workshop-Level vs. Batch-Level Registration Windows:**
   - **Recommendation:** Keep `registrationOpenAt` and `registrationCloseAt` on `workshops` (workshop-level).
   - **Implications:** All batches of a workshop open and close on a single schedule, keeping admin configuration and public countdown/status messaging simple. Individual batches can still be closed early by setting `isActive = false`, by reaching `seatsBooked >= capacity`, or automatically when the batch's own `eventDate` passes.
   - **Future Extensibility:** If per-batch early/late registration windows are needed later, optional `registrationOpenAt` / `registrationCloseAt` columns can be added to `workshop_batches` additively without breaking workshop-level defaults.

2. **Supported Scheduling Patterns:**
   - *Ages 3–6 with parents, 10 AM–1 PM:* `minimumAge: 3`, `maximumAge: 6`, `parentParticipation: "required"`, `startTime: "10:00 AM"`, `endTime: "1:00 PM"`.
   - *Ages 7+, independent participation, 2 PM–5 PM:* `minimumAge: 7`, `maximumAge: null`, `parentParticipation: "independent"`, `startTime: "2:00 PM"`, `endTime: "5:00 PM"`.
   - *Multiple sessions on different dates:* Distinct `eventDate` values per batch under the same `workshopId`.

3. **10 Active Batches Limit:**
   - Enforced at the application level before creating a new active batch or toggling `isActive` from `false` to `true` (query `workshop_batches` where `workshopId == id && isActive == true`; reject with HTTP 400 if count `>= 10`).

---

### 3.3 `workshop_pricing_options` Table (New)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `batchId` | varchar | 50 | ❌ | `null` | References `workshop_batches.$id` (`null` = applies to all batches of the workshop) |
| `optionName` | varchar | 150 | ✅ | — | Display title (e.g., `"Child + Parent Combo"`) |
| `pricingType` | varchar | 30 | ✅ | — | `"per_child"`, `"per_session"`, `"child_parent_combo"`, `"multi_pass"` |
| `amount` | integer | — | ✅ | — | Base price in integer INR (`>= 0`) |
| `earlyBirdAmount` | integer | — | ❌ | `null` | Discounted early-bird price in integer INR (`>= 0`, `<= amount`) |
| `earlyBirdClosingAt` | datetime | — | ❌ | `null` | UTC ISO timestamp when early-bird pricing expires |
| `includedChildren` | integer | — | ❌ | `1` | Children included per unit of this option (`>= 0`) |
| `includedAdults` | integer | — | ❌ | `0` | Accompanying adults included per unit of this option (`>= 0`) |
| `seatsPerUnit` | integer | — | ❌ | `1` | Physical seats consumed per unit (`>= 1`; defaults to `includedChildren + includedAdults`) |
| `description` | varchar | 500 | ❌ | `null` | Details shown on registration form |
| `isActive` | boolean | — | ✅ | `true` | Soft-disable flag; deactivated options remain readable for audit, never mutating past snapshots |
| `sortOrder` | integer | — | ❌ | `0` | Display ordering |

---

### 3.4 `workshop_registrations` Table (Existing — Extended)

#### Existing Columns Retained Unchanged (7)

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `customerName` | varchar | 150 | ✅ | — | Parent or primary contact name |
| `phone` | varchar | 20 | ✅ | — | Phone/WhatsApp |
| `email` | varchar | 150 | ❌ | `null` | Email address |
| `numberOfParticipants` | integer | — | ✅ | — | Retained; for new registrations set equal to `seatsConsumed` for legacy compatibility |
| `message` | text | — | ❌ | `null` | Optional parent notes / child details |
| `status` | varchar | 30 | ✅ | — | `CONFIRMED`, `PENDING`, `ATTENDED`, `CANCELLED` |

#### Proposed New Optional Columns (14)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `batchId` | varchar | 50 | ❌ | `null` | References `workshop_batches.$id` |
| `childCount` | integer | — | ❌ | `null` | Number of children registered |
| `adultCount` | integer | — | ❌ | `null` | Number of accompanying adults registered |
| `totalParticipants` | integer | — | ❌ | `null` | `childCount + adultCount` |
| `seatsConsumed` | integer | — | ❌ | `null` | Authoritative physical seats consumed from `seatsBooked` |
| `pricingOptionId` | varchar | 50 | ❌ | `null` | References `workshop_pricing_options.$id` used at booking |
| `pricingTypeSnapshot` | varchar | 30 | ❌ | `null` | Snapshot of `pricingType` at booking |
| `pricingLabel` | varchar | 150 | ❌ | `null` | Snapshot of `optionName` at booking |
| `baseAmountSnapshot` | integer | — | ❌ | `null` | Total base amount in integer INR before early-bird discount |
| `discountAmountSnapshot` | integer | — | ❌ | `null` | Total discount in integer INR (`base - final`) |
| `finalAmountSnapshot` | integer | — | ❌ | `null` | Final payable/charged amount in integer INR |
| `currency` | varchar | 10 | ❌ | `"INR"` | Currency code |
| `childName` | varchar | 150 | ❌ | `null` | Child participant name |
| `childAge` | integer | — | ❌ | `null` | Child age in years at registration |

*Note: `pricedAmount` from W1 is replaced by the explicit `baseAmountSnapshot`, `discountAmountSnapshot`, `finalAmountSnapshot`, and `currency` fields.*

---

### 3.5 `workshop_images` Table (New)

| Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshopId` | varchar | 50 | ✅ | — | References `workshops.$id` |
| `fileId` | varchar | 100 | ✅ | — | Appwrite Storage file ID (`wrk-...` prefix) |
| `imageType` | varchar | 30 | ✅ | — | `"poster"`, `"featured"`, `"gallery"` |
| `altText` | varchar | 200 | ❌ | `null` | Accessible alt text |
| `displayOrder` | integer | — | ✅ | `0` | Deterministic ordering within type/gallery |
| `isPrimary` | boolean | — | ❌ | `false` | Marks the primary cover/featured image |

---

## 4. Entity Relationship Diagram

```mermaid
erDiagram
    workshops ||--o{ workshop_batches : "has sessions"
    workshops ||--o{ workshop_pricing_options : "has workshop pricing"
    workshops ||--o{ workshop_registrations : "receives bookings"
    workshops ||--o{ workshop_images : "has media"
    workshop_batches ||--o{ workshop_pricing_options : "optional batch pricing"
    workshop_batches ||--o{ workshop_registrations : "allocates seats"
    workshop_pricing_options ||--o{ workshop_registrations : "snapshot source"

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
        string imageFileId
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
        datetime eventDate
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
        integer includedChildren
        integer includedAdults
        integer seatsPerUnit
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
        integer childCount
        integer adultCount
        integer totalParticipants
        integer seatsConsumed
        string pricingTypeSnapshot
        string pricingLabel
        integer baseAmountSnapshot
        integer discountAmountSnapshot
        integer finalAmountSnapshot
        string currency
        string childName
        integer childAge
        text message
        string status
    }

    workshop_images {
        string id PK
        string workshopId FK
        string fileId UK
        string imageType
        string altText
        integer displayOrder
        boolean isPrimary
    }
```

---

## 5. Index Recommendations

### 5.1 Existing Indexes (Retained — 8)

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

### 5.2 Proposed New Indexes (14)

| Table | Key | Type | Columns | Priority | Purpose |
| --- | --- | --- | --- | --- | --- |
| `workshops` | `idx_ws_status_date` | key | `status`, `eventDate` | P1 | Filter by lifecycle status and date |
| `workshops` | `idx_ws_featured` | key | `isFeatured`, `published` | P2 | Featured workshop queries |
| `workshops` | `idx_ws_homepage` | key | `displayOnHomepage`, `published` | P2 | Homepage showcase queries |
| `workshops` | `idx_ws_category` | key | `category` | P3 | Category filtering |
| `workshop_batches` | `idx_batch_workshop` | key | `workshopId` | P1 | Fetch all batches for a workshop |
| `workshop_batches` | `idx_batch_ws_active` | key | `workshopId`, `isActive` | P1 | Count/list active batches (10-batch cap) |
| `workshop_batches` | `idx_batch_ws_order` | key | `workshopId`, `sortOrder` | P2 | Ordered batch display |
| `workshop_pricing_options` | `idx_price_workshop` | key | `workshopId` | P1 | Fetch workshop pricing options |
| `workshop_pricing_options` | `idx_price_batch` | key | `batchId` | P2 | Fetch batch-specific pricing options |
| `workshop_pricing_options` | `idx_price_ws_active` | key | `workshopId`, `isActive` | P2 | Active pricing options lookup |
| `workshop_registrations` | `idx_wreg_batch` | key | `batchId` | P1 | List/reconcile registrations by batch |
| `workshop_registrations` | `idx_wreg_ws_batch` | key | `workshopId`, `batchId` | P1 | Admin per-batch registration view |
| `workshop_images` | `idx_wimg_workshop` | key | `workshopId`, `displayOrder` | P1 | Ordered gallery/poster retrieval |
| `workshop_images` | `idx_wimg_file_unique` | unique | `fileId` | P1 | Prevent duplicate storage file references (mirrors `product_images.file_unique`) |

---

## 6. Participant and Seat Accounting Rules

### 6.1 Core Principle

Physical capacity is measured in **`seatsConsumed`**, never assumed to equal `childCount` or a client-supplied `numberOfParticipants`.

- `totalParticipants = childCount + adultCount`
- `seatsConsumed`: Computed **strictly on the server** from the selected pricing option and validated participant counts (or `quantity` of package units).
- **Example:** `1 child + 1 accompanying adult` -> `childCount = 1`, `adultCount = 1`, `totalParticipants = 2`, `seatsConsumed = 2`.
- **Backward Compatibility:** On new registrations, `numberOfParticipants` is written equal to `seatsConsumed` so existing helpers (`getWorkshopSeatStats`, CSV export, legacy readers) remain consistent. On historical registrations where `seatsConsumed` is `null`, the effective seat count is `reg.seatsConsumed ?? reg.numberOfParticipants ?? 1`.

### 6.2 Server-Side Calculation & Validation

1. Client submits `batchId`, `pricingOptionId`, `quantity` (default `1`), plus optional `childCount`/`adultCount` for validation/extra detail.
2. Server fetches `workshop_pricing_options` row, verifies `workshopId` matches, `isActive === true`, and `batchId === null || batchId === selectedBatchId`.
3. Server computes:
   - `expectedChildren = pricingOption.includedChildren * quantity`
   - `expectedAdults = pricingOption.includedAdults * quantity`
   - `seatsConsumed = pricingOption.seatsPerUnit * quantity`
   - If the client also supplies `childCount` or `adultCount`, server rejects mismatches (HTTP 400) unless an explicit add-on rule is defined.
   - Server enforces `seatsConsumed >= 1` and `seatsConsumed <= 20` (matching existing per-registration cap in `src/lib/appwrite/workshops.js`).
4. Server never accepts `seatsConsumed` or `finalAmountSnapshot` from the client payload.

### 6.3 Operational Rules Matrix

| Operation | Seat Accounting & Validation Rule |
| --- | --- |
| **Registration Creation** | Validate workshop & batch eligibility -> check idempotency key -> server computes `seatsConsumed` -> inside transaction, `incrementRowColumn(seatsBooked, value: seatsConsumed, max: batch.capacity)` + `createRow` registration -> commit. |
| **Cancellation** | If transitioning from capacity-consuming (`CONFIRMED`, `PENDING`, `ATTENDED`) to `CANCELLED`, inside transaction: `decrementRowColumn(seatsBooked, value: seatsConsumed, min: 0)` + `updateRow(status: "CANCELLED")`. Idempotent if already `CANCELLED`. |
| **Registration Quantity Change** | Compute `delta = newSeatsConsumed - oldSeatsConsumed` on server. Only allowed if registration is in a capacity-consuming status. If `delta > 0`: `incrementRowColumn(max: batch.capacity, value: delta)`. If `delta < 0`: `decrementRowColumn(min: 0, value: Math.abs(delta))`. Update registration counts and price snapshots in same transaction. |
| **Batch Transfer** | Only if registration is capacity-consuming and target batch belongs to same `workshopId` and is active. Inside single transaction: `decrementRowColumn(oldBatch, value: seatsConsumed, min: 0)` -> `incrementRowColumn(newBatch, value: seatsConsumed, max: newBatch.capacity)` -> `updateRow(registration, { batchId: newBatchId })`. |
| **Capacity Changes (Admin)** | Read current batch `seatsBooked` (and/or authoritative sum). Reject `newCapacity < seatsBooked` with HTTP 409 ("Cannot reduce capacity below currently booked seats"). |
| **Duplicate Requests** | Deterministic row ID `reg-{sha256(workshopId:batchId:idempotencyKey).slice(0,24)}`. Pre-check `getRow`; if found, return existing record (`idempotentReplay: true`) without starting a transaction or incrementing seats. |
| **Failed Transactions** | Catch error -> execute `updateTransaction({ transactionId, rollback: true }).catch(() => {})` -> map capacity/max errors to HTTP 409, duplicate row IDs to HTTP 409/idempotent replay. |

---

## 7. Pricing Calculation and Snapshot Rules

### 7.1 Supported Pricing Types & Seat Definitions

| `pricingType` | Typical Use Case | `includedChildren` | `includedAdults` | `seatsPerUnit` |
| --- | --- | --- | --- | --- |
| `per_child` | Standard single-child entry | `1` | `0` | `1` |
| `per_session` | Fixed single-session pass | `1` | `0` | `1` |
| `child_parent_combo` | 1 child + 1 accompanying parent | `1` | `1` | `2` |
| `multi_pass` | Multi-child or multi-session bundle (e.g., 2 children) | Configurable (e.g., `2`) | Configurable (e.g., `0`) | `includedChildren + includedAdults` |

### 7.2 Server-Side Price Calculation (Integer INR)

All monetary values are stored as **whole integer INR** (matching existing `workshops.price`), never floating-point or paise:

```text
unitBase = pricingOption.amount
isEarlyBirdActive =
  pricingOption.earlyBirdAmount !== null &&
  pricingOption.earlyBirdClosingAt !== null &&
  now < new Date(pricingOption.earlyBirdClosingAt)

unitFinal = isEarlyBirdActive ? pricingOption.earlyBirdAmount : unitBase

baseAmountSnapshot     = unitBase * quantity
finalAmountSnapshot    = unitFinal * quantity
discountAmountSnapshot = Math.max(0, baseAmountSnapshot - finalAmountSnapshot)
currency               = "INR"
```

### 7.3 Historical Snapshot Immutability

At registration creation, the server writes:
- `pricingOptionId`
- `pricingTypeSnapshot`
- `pricingLabel` (from `pricingOption.optionName`)
- `baseAmountSnapshot`
- `discountAmountSnapshot`
- `finalAmountSnapshot`
- `currency` (`"INR"`)
- `seatsConsumed`

If an administrator later edits `amount`, renames `optionName`, changes `seatsPerUnit`, or sets `isActive: false` / deletes the pricing option, **existing `workshop_registrations` rows are never updated** and continue displaying their original snapshot values.

---

## 8. Image Management Model (`workshop_images`)

### 8.1 Storage Integration (Verified Existing Pattern)

Reuses `src/lib/appwrite/storage.js` and `appwriteConfig.imagesBucketId` without modification:
- **Category:** `"workshop"` -> prefix `wrk-` (`generateMediaFileId("workshop")`).
- **Permissions:** `[Permission.read(Role.any())]`.
- **Validation:** Max 5 MB (`MAX_MEDIA_FILE_BYTES`), allowed MIME types `image/jpeg`, `image/png`, `image/webp` with matching extensions.
- **Public URLs:** `getPublicMediaUrl(fileId)` constructs the Appwrite Storage `/view` URL.

### 8.2 Image Types, Ordering, and Ownership

- `imageType`:
  - `"poster"`: Promotional flyer/poster image.
  - `"featured"`: Card/hero cover image (`isPrimary: true` marks the main hero if multiple exist).
  - `"gallery"`: Additional gallery photos ordered by `displayOrder` ascending.
- **Ordering:** `displayOrder` integer (`0, 1, 2, ...`), queried with `Query.orderAsc("displayOrder")`.
- **Replacement Flow:**
  1. Upload new file via `uploadMediaFile({ file, category: "workshop" })`.
  2. Update or create `workshop_images` row with new `fileId`.
  3. Delete old `fileId` from Appwrite Storage best-effort (`deleteMediaFile(oldFileId).catch(() => {})`).
  4. If DB write fails, delete newly uploaded file to prevent orphaned storage objects.
- **Deletion Flow:**
  - Single image: Delete `workshop_images` row first, then `deleteMediaFile(fileId)`.
  - Workshop deletion: Extending `deleteAdminWorkshop` pattern — delete `workshops` row -> delete `workshop_registrations`, `workshop_batches`, `workshop_pricing_options`, `workshop_images` -> delete associated storage files (`existing.imageFileId` + all `workshop_images.fileId`s).
- **Backward Compatibility:** Public mappers resolve the primary image as: primary `"featured"` row in `workshop_images` -> first `"poster"` row -> legacy `workshops.imageFileId`.

---

## 9. Workshop Status and Registration Availability Rules

### 9.1 Stored vs. Calculated States

| Concept | Stored or Calculated | Values | Source / Derivation |
| --- | --- | --- | --- |
| `workshops.published` | **Stored** (existing) | `true` / `false` | Retained for existing queries (`Query.equal("published", true)`). |
| `workshops.status` | **Stored** (new) | `"draft"`, `"upcoming"`, `"completed"`, `"cancelled"` | Admin-controlled lifecycle state (`null` on legacy rows). |
| **Effective Lifecycle Status** | **Calculated** | `Draft`, `Upcoming`, `Completed`, `Cancelled` | Derived from `published`, `status`, and effective event dates. |
| **Registration Availability** | **Calculated** | `Not Open`, `Open`, `Fully Booked`, `Closed` | Derived from lifecycle, registration window, `showRegistrationButton`, and batch capacities. |

### 9.2 Conflict-Free Synchronization Between `published` and `status`

To prevent contradictory states:
- When admin saves `status = "draft"` or `"cancelled"` -> server sets `published = false` (or keeps `cancelled` hidden from public registration; see Unresolved Decisions on whether `Cancelled` workshops remain publicly visible with a "Cancelled" badge).
- When admin saves `status = "upcoming"` -> server sets `published = true`.
- When admin toggles legacy `published = true` without `status` -> server sets `status = "upcoming"`; `published = false` -> `status = "draft"`.
- For legacy rows where `status === null`: `published === true` maps to `Upcoming` (or `Completed` if `eventDate` is past); `published === false` maps to `Draft`.

### 9.3 Effective Lifecycle Status Rules

1. If `workshop.status === "cancelled"` -> **`Cancelled`**.
2. Else if `!workshop.published || workshop.status === "draft"` -> **`Draft`**.
3. Else if `workshop.status === "completed"` OR all active batches' effective `eventDate`s (or `workshop.eventDate` if batchless) are before start of today -> **`Completed`**.
4. Else -> **`Upcoming`**.

### 9.4 Registration Availability Rules (Calculated)

Evaluated in strict precedence order:
1. If Effective Lifecycle Status is `Draft`, `Completed`, or `Cancelled` -> **`Closed`**.
2. If `workshop.showRegistrationButton === false` -> **`Closed`**.
3. If `workshop.registrationOpenAt && now < new Date(workshop.registrationOpenAt)` -> **`Not Open`**.
4. If `workshop.registrationCloseAt && now > new Date(workshop.registrationCloseAt)` -> **`Closed`**.
5. Determine bookable batches (active batches whose effective `eventDate` has not passed; or legacy workshop capacity if batchless):
   - If zero bookable batches exist -> **`Closed`**.
   - If all bookable batches have `seatsRemaining <= 0` -> **`Fully Booked`**.
6. Otherwise -> **`Open`**.

---

## 10. Complete Workshop Form Field Mapping

| Form Section | Form Field | Target Table | Column Name | Data Type |
| --- | --- | --- | --- | --- |
| **Workshop Info** | Title | `workshops` | `title` | `varchar(150)` |
| | Slug | `workshops` | `slug` | `varchar(150)` |
| | Short description | `workshops` | `shortDescription` | `varchar(300)` |
| | Full description | `workshops` | `description` | `text` |
| | Category | `workshops` | `category` | `varchar(80)` |
| | Featured image | `workshop_images` | `fileId` (`imageType="featured"`, `isPrimary=true`) | `varchar(100)` |
| | Additional gallery images | `workshop_images` | `fileId` (`imageType="gallery"`, `displayOrder`) | `varchar(100)` |
| **Venue** | Venue name | `workshops` | `venueName` | `varchar(150)` |
| | Full address | `workshops` | `fullAddress` | `varchar(500)` |
| | City | `workshops` | `city` | `varchar(80)` |
| | State | `workshops` | `state` | `varchar(80)` |
| | Google Maps URL | `workshops` | `googleMapsUrl` | `varchar(500)` |
| | Venue contact person | `workshops` | `venueContactPerson` | `varchar(150)` |
| **Scheduling** | Event dates | `workshop_batches` (+ `workshops`) | `eventDate` | `datetime` |
| | Registration opening date | `workshops` | `registrationOpenAt` | `datetime` |
| | Registration closing date | `workshops` | `registrationCloseAt` | `datetime` |
| | Multiple batches | `workshop_batches` | `batchName`, `startTime`, `endTime`, `minimumAge`, `maximumAge`, `parentParticipation`, `projectActivity`, `capacity`, `sortOrder` | `varchar` / `integer` |
| | Batch status | `workshop_batches` | `isActive` | `boolean` |
| **Workshop Content** | Activities included | `workshops` | `activitiesIncluded` | `text` |
| | Tools and materials provided | `workshops` | `toolsAndMaterials` | `text` |
| | Take-home project | `workshops` | `takeHomeProject` | `text` |
| | Safety and supervision info | `workshops` | `safetyInformation` | `text` |
| | Refreshments included | `workshops` | `refreshmentsIncluded` | `text` |
| | Special instructions for parents | `workshops` | `parentInstructions` | `text` |
| | Items participants should bring | `workshops` | `itemsToBring` | `text` |
| **Publishing** | Featured workshop | `workshops` | `isFeatured` | `boolean` |
| | Publish on website | `workshops` | `published` (+ `status`) | `boolean` (+ `varchar(30)`) |
| | Show registration button | `workshops` | `showRegistrationButton` | `boolean` |
| | Display on homepage | `workshops` | `displayOnHomepage` | `boolean` |

---

## 11. Appwrite Transaction and Concurrency Design

### 11.1 Verified SDK Capabilities (`node-appwrite@32.3.0`)

Inspected directly in `node_modules/node-appwrite` and `src/lib/appwrite/workshops.js`:
- `tablesDB.createTransaction({ ttl? })` — **Verified** in SDK and production (`workshops.js:734`).
- `tablesDB.incrementRowColumn({ databaseId, tableId, rowId, column, value, max, transactionId })` — **Verified** in SDK and production (`workshops.js:736`).
- `tablesDB.decrementRowColumn({ databaseId, tableId, rowId, column, value, min, transactionId })` — **Verified** in SDK and production (`workshops.js:1022`).
- `tablesDB.createRow({ ..., transactionId })` — **Verified** in SDK and production (`workshops.js:746`).
- `tablesDB.updateRow({ ..., transactionId })` — **Verified** in SDK and production (`workshops.js:1043`).
- `tablesDB.updateTransaction({ transactionId, commit?, rollback? })` — **Verified** in SDK and production (`workshops.js:762, 775`).

### 11.2 Transaction Sequences

#### A. New Registration
1. Validate inputs, workshop/batch availability, pricing option, and compute `seatsConsumed` + price snapshots on server.
2. Compute deterministic `rowId` if `idempotencyKey` provided; check `getRow` first for idempotent replay.
3. `tx = await tablesDB.createTransaction({})`
4. `await tablesDB.incrementRowColumn({ ..., tableId: "workshop_batches", rowId: batchId, column: "seatsBooked", value: seatsConsumed, max: batch.capacity, transactionId: tx.$id })`
5. `await tablesDB.createRow({ ..., tableId: "workshop_registrations", rowId, data: { ..., seatsConsumed, ...snapshots }, transactionId: tx.$id })`
6. `await tablesDB.updateTransaction({ transactionId: tx.$id, commit: true })`
7. On error: `updateTransaction({ transactionId: tx.$id, rollback: true }).catch(() => {})`, map max/capacity error to HTTP 409.

#### B. Cancellation
1. Fetch registration and batch; if already `CANCELLED`, return existing row (idempotent).
2. `seats = reg.seatsConsumed ?? reg.numberOfParticipants ?? 1`.
3. `tx = await tablesDB.createTransaction({})`
4. `await tablesDB.decrementRowColumn({ ..., tableId: "workshop_batches", rowId: reg.batchId, column: "seatsBooked", value: seats, min: 0, transactionId: tx.$id })`
5. `await tablesDB.updateRow({ ..., tableId: "workshop_registrations", rowId: reg.$id, data: { status: "CANCELLED" }, transactionId: tx.$id })`
6. `await tablesDB.updateTransaction({ transactionId: tx.$id, commit: true })` (rollback on error).

#### C. Batch Transfer
1. Fetch registration, `oldBatch`, and `newBatch`. Validate `newBatch.workshopId === reg.workshopId` and `newBatch.isActive`.
2. If `oldBatch.$id === newBatch.$id`, no-op.
3. If registration is capacity-consuming:
   - `tx = await tablesDB.createTransaction({})`
   - `await tablesDB.decrementRowColumn({ ..., tableId: "workshop_batches", rowId: oldBatch.$id, column: "seatsBooked", value: seats, min: 0, transactionId: tx.$id })`
   - `await tablesDB.incrementRowColumn({ ..., tableId: "workshop_batches", rowId: newBatch.$id, column: "seatsBooked", value: seats, max: newBatch.capacity, transactionId: tx.$id })`
   - `await tablesDB.updateRow({ ..., tableId: "workshop_registrations", rowId: reg.$id, data: { batchId: newBatch.$id }, transactionId: tx.$id })`
   - `await tablesDB.updateTransaction({ transactionId: tx.$id, commit: true })` (rollback on error).

#### D. Registration Quantity Update
1. Compute `newSeats` and `delta = newSeats - oldSeats` on server.
2. If `delta === 0` or registration is `CANCELLED`, update registration fields only (or reject quantity edit on cancelled registration).
3. `tx = await tablesDB.createTransaction({})`
4. If `delta > 0`: `incrementRowColumn(batch, "seatsBooked", value: delta, max: batch.capacity, transactionId: tx.$id)`.
5. If `delta < 0`: `decrementRowColumn(batch, "seatsBooked", value: Math.abs(delta), min: 0, transactionId: tx.$id)`.
6. `updateRow(registration, { childCount, adultCount, totalParticipants, seatsConsumed: newSeats, numberOfParticipants: newSeats, ...updatedSnapshots }, transactionId: tx.$id)`.
7. `updateTransaction({ transactionId: tx.$id, commit: true })` (rollback on error).

#### E. Capacity Reduction (Admin)
1. Compute `authoritativeBooked` from `batch.seatsBooked` (and optionally reconcile against active registrations).
2. If `newCapacity < authoritativeBooked`, reject with HTTP 409 before updating.
3. *Note:* Because Appwrite `updateRow` does not enforce a cross-column `capacity >= seatsBooked` constraint natively, a concurrent registration could increment `seatsBooked` between the read and `updateRow`. Mitigation: run `backfillBatchSeatsBooked()` reconciliation if drift is detected, and warn admins when reducing capacity on an active, near-full workshop.

### 11.3 Concurrency & Failure Scenarios (Verified vs. Unverified)

- **Verified:** `incrementRowColumn(max)` rejects over-capacity increments in production (`workshops.js` Path 2A), and `updateTransaction({ rollback: true })` is used on all error paths.
- **Not Independently Verified on Appwrite Cloud:**
  - Exact SQL/database transaction isolation level (e.g., `READ COMMITTED` vs `SERIALIZABLE`) across concurrent multi-table transactions.
  - Exact behavior of `incrementRowColumn(max)` when two concurrent transactions execute simultaneously before commit (whether `max` is checked at stage time or commit time).
  - Transaction TTL expiry auto-rollback timing.
  - **Required Staging Verification:** Run a concurrent burst test (e.g., 20 parallel requests for 5 remaining seats) against staging Appwrite Cloud in W3 before production rollout.

---

## 12. Backward Compatibility and Migration Plan

### 12.1 Compatibility Guarantees

- Existing `workshops` rows remain valid without immediate backfill (all new columns are optional).
- Existing `workshop_registrations` rows remain accessible (`batchId`, `seatsConsumed`, and snapshot fields are optional).
- Existing workshop-level `price`, `capacity`, `seatsBooked`, and `imageFileId` continue working for batchless workshops until default-batch migration completes.
- `src/lib/backup/tableRegistry.mjs` and `scripts/recreate-staging-schema.mjs` will be updated in W2/W3 to include `workshop_batches`, `workshop_pricing_options`, and `workshop_images` (bringing total backup tables from 8 to 11).

### 12.2 Default-Batch Migration Strategy (Planned for W3/W5 — Do Not Execute Now)

1. **Create Default Batch:** For each existing workshop without batches, create a `workshop_batches` row:
   - `batchName: "Default Session"`, `eventDate: workshop.eventDate`, `startTime: workshop.startTime`, `endTime: workshop.endTime`, `capacity: workshop.capacity`, `seatsBooked: 0` (then reconciled), `isActive: true`, `sortOrder: 0`.
2. **Create Default Pricing Option:** Create a `workshop_pricing_options` row:
   - `batchId: null`, `optionName: "Standard Registration"`, `pricingType: "per_child"`, `amount: workshop.price`, `includedChildren: 1`, `includedAdults: 0`, `seatsPerUnit: 1`, `isActive: true`, `sortOrder: 0`.
3. **Assign Historical Registrations:** For each existing registration where `batchId === null`:
   - Set `batchId = defaultBatch.$id`
   - Set `seatsConsumed = reg.numberOfParticipants`
   - Set `totalParticipants = reg.numberOfParticipants`
   - Set `pricingLabel = "Standard Registration"`, `baseAmountSnapshot = workshop.price * reg.numberOfParticipants`, `discountAmountSnapshot = 0`, `finalAmountSnapshot = workshop.price * reg.numberOfParticipants`, `currency = "INR"`.
4. **Reconcile Counters:** Run `backfillBatchSeatsBooked()` to sum `seatsConsumed ?? numberOfParticipants` for all non-`CANCELLED` registrations per batch and update `workshop_batches.seatsBooked`.
5. **Migrate Cover Image (Optional/Additive):** Optionally create a `workshop_images` row (`imageType: "featured"`, `isPrimary: true`, `displayOrder: 0`) for each workshop with a non-null `imageFileId`, while retaining `workshops.imageFileId` untouched.

---

## 13. Appwrite Constraints and Unresolved Decisions

### 13.1 Appwrite Constraints & Assumptions Requiring Staging Verification

1. **Column/Index/Table Quotas:** Adding 3 new tables (11 total) and 14 new indexes (42 total across `motherwood_database`) must be verified against the active Appwrite Cloud plan limits during W2 staging provisioning.
2. **Transaction Isolation & `incrementRowColumn(max)` Commit Semantics:** Must be load-tested on staging in W3 to confirm zero overselling under parallel bursts.
3. **No Native Foreign Key Cascades:** Appwrite TablesDB does not cascade deletes; `deleteAdminWorkshop` must explicitly clean up `workshop_batches`, `workshop_pricing_options`, `workshop_registrations`, `workshop_images`, and Storage files.

### 13.2 Unresolved Decisions (Explicitly Flagged for Approval Before W2)

| # | Decision | Options | Current Recommendation |
| --- | --- | --- | --- |
| 1 | **Cancelled Workshop Public Visibility** | (A) Hide from public list (`published: false`); (B) Keep visible on detail/list with `"Cancelled"` badge and `Closed` registration | **(A)** Hide by default (`published: false`) to match existing `published` queries, unless product wants public cancellation notices. |
| 2 | **Per-Batch Registration Windows** | (A) Workshop-level `registrationOpenAt`/`CloseAt` only; (B) Optional per-batch override columns | **(A)** Workshop-level only for W2; per-batch `isActive` handles early closure. |
| 3 | **Historical Price Backfill Assumption** | Assume `workshop.price * numberOfParticipants` for historical registrations without snapshots, or leave `finalAmountSnapshot: null` | Leave `finalAmountSnapshot: null` on pre-W2 rows if historical prices may have been edited after booking, or backfill `workshop.price * numberOfParticipants` if prices were static. |
| 4 | **Multi-Pass Seat & Quantity Semantics** | Does a `multi_pass` (e.g., 4-session pass) consume 1 physical seat across 4 dates, or `N` seats in one batch? | Needs explicit product definition before W3 pricing UI; schema supports `seatsPerUnit` per option. |
| 5 | **Admin Seat Override** | Should admins be allowed to overbook a batch beyond `capacity`, or strictly enforce `capacity`? | Strictly enforce `capacity` (admin can raise `capacity` first if needed). |

---

## 14. W2 Implementation Checklist (Schema Provisioning Only — Awaiting Approval)

- [ ] Resolve the 5 open decisions in Section 13.2.
- [ ] Provision new optional columns on `workshops` (21 columns) and `workshop_registrations` (14 columns).
- [ ] Create `workshop_batches`, `workshop_pricing_options`, and `workshop_images` tables with all columns.
- [ ] Create P1 indexes first, then P2/P3 indexes; confirm all columns and indexes reach `available` status.
- [ ] Update `scripts/recreate-staging-schema.mjs`, `reports/production-schema-export.json`, and `src/lib/backup/tableRegistry.mjs` (in W2/W3).
- [ ] Verify staging schema recreation and backup dry-run before writing W3 application code.

---

## 15. Final Architecture Decisions and Rationale Summary

1. **Five tables (`workshops`, `workshop_batches`, `workshop_pricing_options`, `workshop_registrations`, `workshop_images`)** cleanly separate scheduling, pricing, bookings, and media without overloading `workshops` with comma-separated IDs or JSON blobs.
2. **Server-side `seatsConsumed` + integer INR pricing snapshots** eliminate client tampering and guarantee historical financial/attendance accuracy.
3. **Atomic `workshop_batches.seatsBooked` via `incrementRowColumn(max)` / `decrementRowColumn(min)`** extends the proven production pattern in `src/lib/appwrite/workshops.js` while keeping a reconciliation backfill path.
4. **Strict separation of stored lifecycle (`status` + `published`) from calculated availability (`Not Open`, `Open`, `Fully Booked`, `Closed`)** prevents stale availability flags.
5. **100% additive schema changes** guarantee zero downtime and full backward compatibility for existing workshops and registrations.

---

*End of Phase W1.1 Report. No application code, database tables, indexes, or storage files were modified. Awaiting explicit approval before proceeding to Phase W2.*

