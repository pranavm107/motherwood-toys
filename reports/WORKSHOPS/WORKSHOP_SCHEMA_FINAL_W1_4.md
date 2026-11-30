# W1.4: Final Corrections and Phase W2 Readiness Gate

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Backend:** Appwrite Cloud (`sgp.cloud.appwrite.io/v1`)  
**Database:** `motherwood_database`  
**SDK:** `node-appwrite@32.3.0`  
**Framework:** Next.js 16 App Router  
**Report Date:** 2026-11-30  
**Report Type:** Final Corrections & W2 Readiness Gate  
**Phase:** W1.4 (Read-Only Documentation — No Code, Schema, or Data Changes)

---

## 1. Executive Summary

This document applies two final technical corrections to [WORKSHOP_SCHEMA_FINAL_W1_3.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_FINAL_W1_3.md), records all five approved product decisions, and establishes the formal **Phase W2 Readiness Gate**.

**Gate Status:** **READY FOR W2 STAGING SCHEMA PROVISIONING** (pending explicit user authorization to begin W2). No unresolved architectural or product blockers remain.

---

## 2. Correction 1: Capacity Reduction Safety

### 2.1 Why W1.3's 60-Second Quiescence Proposal Is Insufficient

- **No Verified Transaction-Lifetime Guarantee:** The 60-second quiescence window proposed in W1.3 is **not** a verified Appwrite Cloud transaction-lifetime guarantee. Appwrite Cloud's exact server-side transaction TTL and timeout behavior for `createTransaction()` / `incrementRowColumn()` have not been independently verified.
- **No In-Flight Transaction Detection or Drain:** The existing architecture ([src/lib/appwrite/workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js)) has no distributed transaction registry, and Appwrite TablesDB provides no API to query or drain active in-flight transactions on a row before updating `capacity`.
- **No Atomic `capacity >= seatsBooked` Guard:** Appwrite `updateRow` has no conditional precondition (`WHERE seatsBooked <= newCapacity`).

### 2.2 Final Safe Capacity-Change Policy

1. **Capacity Increases (`newCapacity > currentCapacity`):** **Allowed** at any time without restriction.
2. **Capacity Reductions (`newCapacity < currentCapacity`):** **Explicitly prohibited** across all batches until a verified maintenance/drain procedure is available and staging-verified.
   - *Operational alternative if an admin must lower capacity:* Deactivate the existing batch (`isActive = false`) and create a new batch with the desired lower capacity (or allow edits only on never-activated draft batches with zero registration attempts).
3. **Atomic Enforcement Preserved:** `incrementRowColumn(seatsBooked, max: batch.capacity)` remains unchanged and unweakened for all registration creations and positive quantity updates.

---

## 3. Correction 2: Package Seat Semantics

### 3.1 Exact Physical Seat Calculation

On `workshop_pricing_options` (`includedChildren`, `includedAdults`, `seatsPerUnit`):

```text
seatConsumingAdults = seatsPerUnit - includedChildren
observerAdults      = includedAdults - seatConsumingAdults
```

### 3.2 Server-Side Validation Invariants

When creating or updating a pricing option (and re-verified at registration time), the server enforces:
- `includedChildren` is an integer `>= 0`.
- `includedAdults` is an integer `>= 0`.
- `includedChildren + includedAdults >= 1`.
- `seatsPerUnit` is an integer `>= 1`.
- **`seatConsumingAdults >= 0`** (every child consumes 1 physical seat: `seatsPerUnit >= includedChildren`).
- **`observerAdults >= 0`** (seat-consuming adults cannot exceed total included adults: `seatsPerUnit <= includedChildren + includedAdults`).

### 3.3 Registration-Time Server Calculation

Given validated `quantity >= 1`:
- `childCount = includedChildren * quantity`
- `adultCount = includedAdults * quantity`
- `totalParticipants = childCount + adultCount` *(includes children and all adults, including observers)*
- `seatsConsumed = seatsPerUnit * quantity` *(counts only physical seats: children + seat-consuming adults)*
- `numberOfParticipants = seatsConsumed` *(legacy compatibility)*

The server computes all values from `workshop_pricing_options` and `quantity`. Client-provided seat totals or amounts are **never trusted**.

### 3.4 Schema Impact Assessment

**No additional schema field is required.** `includedChildren`, `includedAdults`, and `seatsPerUnit` on `workshop_pricing_options` (and `childCount`, `adultCount`, `totalParticipants`, `seatsConsumed` on `workshop_registrations`) uniquely and deterministically determine both `seatConsumingAdults` and `observerAdults` without redundant columns.

---

## 4. Approved Product Decisions (Locked for W2–W5)

| # | Decision Area | Approved Rule |
| --- | --- | --- |
| 1 | **Cancelled Workshop Visibility** | Cancelled workshops are hidden from public listings by default (`status = "cancelled"`, `published = false`). |
| 2 | **Registration Windows** | Registration windows (`registrationOpenAt`, `registrationCloseAt`) are workshop-level. Individual batches can be closed using `isActive = false`. |
| 3 | **Historical Price Backfill** | Historical `finalAmountSnapshot` (and `baseAmountSnapshot`, `discountAmountSnapshot`) remain `null` when they cannot be verified. |
| 4 | **Multi-Pass Pricing Scope** | Multi-pass pricing applies within **one selected batch** (`quantity` / multi-child or multi-unit within that batch). Multi-date entitlements are **not** represented in this release. |
| 5 | **Admin Overbooking** | Admins **cannot** overbook. Batch `capacity` must be increased before additional registrations are accepted. |

---

## 5. Final Five-Table Schema Totals

| Table | Status | Existing Cols | New Cols | Total Cols | Existing Indexes | New Indexes | Total Indexes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `workshops` | Existing (extended) | 12 | 21 | **33** | 3 | 4 | **7** |
| `workshop_batches` | New | 0 | 13 | **13** | 0 | 3 | **3** |
| `workshop_pricing_options` | New | 0 | 13 | **13** | 0 | 3 | **3** |
| `workshop_registrations` | Existing (extended) | 7 | 16 | **23** | 5 | 2 | **7** |
| `workshop_images` | New | 0 | 7 | **7** | 0 | 3 | **3** |
| **Workshop Subsystem Totals** | **5 tables** | **19** | **70** | **89** | **8** | **15** | **23** |

*(Full `motherwood_database` totals after W2: **11 tables**, **43 indexes**.)*

---

## 6. Remaining Staging-Only Verification Requirements

These items do not block W2 schema provisioning on staging, but **must** be verified on staging before W3/W4 production rollout:

1. **Appwrite Cloud Plan Quotas (W2 Staging):** Confirm `motherwood_database` on Appwrite Cloud accepts 11 tables, 33 custom columns on `workshops`, and 43 total indexes without hitting plan limits.
2. **Parallel Over-Capacity Enforcement (W3 Staging):** Run a concurrent burst test (e.g., 20 parallel requests for 5 remaining seats) to confirm `incrementRowColumn(max)` prevents overselling.
3. **Concurrent Same-Key Idempotency Rollback (W3 Staging):** Run parallel duplicate requests with identical `idempotencyKey` to verify the losing transaction's `rollback: true` reverses its staged `incrementRowColumn` and returns `idempotentReplay: true` via `requestFingerprint` check.
4. **Transaction TTL Behavior (W3 Staging):** Observe Appwrite Cloud transaction expiry/rollback behavior under stalled transactions.

---

## 7. Explicit W2 Scope and Safety Boundaries

### In Scope for W2 (When Approved)
- Provision the 21 new optional columns and 4 new indexes on `workshops` (**staging first**).
- Provision the 16 new optional columns and 2 new indexes on `workshop_registrations` (**staging first**).
- Create `workshop_batches` (13 cols, 3 indexes), `workshop_pricing_options` (13 cols, 3 indexes), and `workshop_images` (7 cols, 3 indexes).
- Verify all 70 new columns and 15 new indexes reach `available` status.
- Update schema tracking artifacts (`scripts/recreate-staging-schema.mjs`, `reports/production-schema-export.json`).

### Out of Scope for W2
- Application code changes (`src/lib/appwrite/workshops.js`, API routes, UI components — deferred to W3–W5).
- Data migrations or default-batch backfills.
- Modifying or deleting any existing production columns, rows, or Storage files.

### Unresolved Blockers
- **None.** All architectural, data-integrity, and product decisions required for safe W2 schema provisioning are resolved.

---

*End of Phase W1.4 Final Corrections and W2 Readiness Gate. No code, schema, Storage, backup, or Git changes were made. Stopping here and awaiting explicit approval to begin Phase W2.*

