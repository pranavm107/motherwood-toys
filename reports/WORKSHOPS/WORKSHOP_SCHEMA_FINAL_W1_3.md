# W1.3: Final Workshop Architecture Validation

**Project:** MotherWood Toys  
**Repository:** `~/motherwood-toys`  
**Backend:** Appwrite Cloud (`sgp.cloud.appwrite.io/v1`)  
**Database:** `motherwood_database`  
**SDK:** `node-appwrite@32.3.0`  
**Framework:** Next.js 16 App Router  
**Report Date:** 2026-11-30  
**Report Type:** Final Pre-W2 Architecture Validation  
**Phase:** W1.3 (Consolidates W1, W1.1, and W1.2 — No Code, Schema, or Data Changes)

---

## 1. Executive Summary

This final validation report resolves the last three data-integrity questions before **Phase W2 (Schema Provisioning)** and reconciles the complete five-table architecture across [WORKSHOP_SCHEMA_ANALYSIS_W1.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_ANALYSIS_W1.md), [WORKSHOP_SCHEMA_REFINEMENT_W1_1.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_REFINEMENT_W1_1.md), and [WORKSHOP_SCHEMA_REFINEMENT_W1_2.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_REFINEMENT_W1_2.md).

### Final W1.3 Resolutions

1. **Deterministic Idempotency Request Fingerprint:** Adds `requestFingerprint` (`varchar(64)`, SHA-256 hex) on `workshop_registrations`. Identical retries return `idempotentReplay: true`; changed-payload retries with the same `idempotencyKey` return **HTTP 409 Conflict**; logs record only `regId` and truncated fingerprint prefix (zero PII).
2. **Capacity Pause & In-Flight Safety:** Confirms that setting `workshop_batches.isActive = false` blocks *new* registrations only and does **not** abort transactions already in progress. Capacity reductions are **prohibited** on active batches and require pausing the batch, waiting a quiescence window (`>= 60s`), and reconciling `seatsBooked` before updating `capacity`.
3. **Package Seat Semantics:** Formalizes `capacity` as **physical occupied seats**, enforces `includedChildren <= seatsPerUnit <= includedChildren + includedAdults` (when `includedChildren >= 1`), supports non-seat-consuming observer adults, and separates **registration count**, **participant total**, and **physical seat count**.

---

## 2. Idempotency Request Fingerprint

### 2.1 Deterministic Fingerprint Generation

When an `idempotencyKey` is supplied, the server computes a **64-character SHA-256 hex digest** (`requestFingerprint`) from the **server-validated, normalized** registration payload:

```javascript
const canonicalPayload = JSON.stringify({
  workshopId: String(workshopId).trim(),
  batchId: String(batchId || "").trim(),
  pricingOptionId: String(pricingOptionId || "").trim(),
  quantity: Number(quantity),
  childCount: Number(childCount),
  adultCount: Number(adultCount),
  seatsConsumed: Number(seatsConsumed),
  participants: validatedChildren.map((c) => ({
    name: String(c.name).trim(),
    age: Number(c.age),
  })),
  customerName: String(name).trim(),
  phoneDigits: String(phone).replace(/\D/g, ""),
  email: String(cleanEmail || "").trim().toLowerCase(),
});

const requestFingerprint = crypto
  .createHash("sha256")
  .update(canonicalPayload)
  .digest("hex");
```

- **Storage:** Stored on `workshop_registrations.requestFingerprint` (`varchar(64)`, `required: false`, `default: null`).
- **Privacy in Logs:** Application logs record only `registrationId` and `fingerprintPrefix: requestFingerprint.slice(0, 12)` — never raw `customerName`, `phone`, `email`, or child names.

### 2.2 Comparison & Retry Handling Matrix

| Scenario | Lookup Result | Fingerprint Check | Server Response | Seat Impact |
| --- | --- | --- | --- | --- |
| **Fresh request** | `getRow(rowId)` -> 404 | N/A | Creates registration (`201 Created`) | `+seatsConsumed` once |
| **Identical retry** (e.g., post-commit timeout) | `getRow(rowId)` -> Found | `existing.requestFingerprint === computed` | Returns existing registration with `idempotentReplay: true` (`200`/`201`) | `0` (no transaction opened) |
| **Changed-payload retry** (same key, different batch/qty/customer) | `getRow(rowId)` -> Found | `existing.requestFingerprint !== computed` | **HTTP 409 Conflict**: `"Idempotency key already used with different registration details."` | `0` (rejected before transaction) |
| **Concurrent race** (same key, 2 parallel requests) | Both pass initial `getRow`; `txB` fails with 409 on `createRow(rowId)` | `txB` rolls back, fetches `getRow(rowId)`, compares `requestFingerprint` | If match -> `idempotentReplay: true`; if mismatch -> **HTTP 409** | `+seatsConsumed` once (`txB` rolled back) |

*(For legacy rows where `requestFingerprint` is `null`, fallback comparison checks `workshopId`, `batchId`, `seatsConsumed`, and normalized `phone`.)*

---

## 3. Capacity Pause and In-Flight Registration Safety

### 3.1 Does `isActive = false` Stop In-Flight Transactions?

**No.** Based on the verified registration flow in [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js):
1. Request A reads `batch.isActive === true` during pre-validation.
2. Request A starts `createTransaction()` and stages `incrementRowColumn(seatsBooked, max: batch.capacity)`.
3. If an admin sets `batch.isActive = false` between Step 1 and Step 2/commit, Request A does **not** re-check `isActive` inside `incrementRowColumn` and can still commit.

Additionally, Appwrite TablesDB `updateRow` does **not** provide a verified atomic precondition (`WHERE seatsBooked <= newCapacity`).

### 3.2 Mandatory Safe Capacity-Reduction Policy

1. **Capacity Increases:** Allowed at any time (`newCapacity > oldCapacity`).
2. **Capacity Reductions on Active Batches:** **Strictly prohibited** while `batch.isActive === true`.
3. **Safe Reduction Procedure (Paused + Quiescence + Reconcile):**
   - **Step 1 (Pause):** Admin sets `batch.isActive = false` (blocks all *new* registrations).
   - **Step 2 (Quiescence Window):** Enforce/wait a minimum quiescence period (`>= 60 seconds` after `isActive = false` is saved) so any in-flight registration transactions have completed or rolled back.
   - **Step 3 (Reconcile):** Server runs `backfillBatchSeatsBooked(batchId)` to compute `authoritativeSeatsBooked` from all non-`CANCELLED` registrations (`SUM(seatsConsumed ?? numberOfParticipants)`).
   - **Step 4 (Validate & Update):** Reject with **HTTP 409** if `newCapacity < authoritativeSeatsBooked`; otherwise update `batch.capacity = newCapacity`.
   - **Step 5 (Resume):** Admin sets `batch.isActive = true`.

> [!WARNING]
> **No Unverified Concurrency Guarantee:** Even with `isActive = false`, Appwrite Cloud's exact transaction TTL and isolation level are not independently verified. The 60-second quiescence window + `backfillBatchSeatsBooked()` reconciliation is required until staging load tests confirm Appwrite Cloud transaction behavior.

---

## 4. Package Seat Semantics

### 4.1 Core Definitions

- **Capacity (`workshop_batches.capacity`):** Physical occupied seats in the session.
- **Children (`includedChildren`):** Every child consumes **1 physical seat**.
- **Accompanying Adults (`includedAdults`):** By default, each accompanying adult consumes **1 physical seat**.
- **Non-Seat-Consuming Observer Adults:** Supported by configuring a pricing option where `includedAdults >= 1` and `seatsPerUnit = includedChildren` (excluding observer adults from physical seat consumption).
- **Server Invariant on `workshop_pricing_options`:**
  - `includedChildren >= 0`, `includedAdults >= 0`, `includedChildren + includedAdults >= 1`.
  - `seatsPerUnit >= 1`.
  - When `includedChildren >= 1`: **`includedChildren <= seatsPerUnit <= includedChildren + includedAdults`**.

### 4.2 Five Worked Examples (Separating Registrations, Participants, and Seats)

| Scenario | Package (`C / A / seatsPerUnit`) | `quantity` | `registrationCount` | `childCount` | `adultCount` | `totalParticipants` | `seatsConsumed` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1. One child** | `per_child` (`1 / 0 / 1`) | `1` | `1` | `1` | `0` | `1` | `1` |
| **2. One child + one parent (seated)** | `child_parent_combo` (`1 / 1 / 2`) | `1` | `1` | `1` | `1` | `2` | `2` |
| **3. Two children + one parent (seated)** | `multi_pass` 2C+1P (`2 / 1 / 3`) | `1` | `1` | `2` | `1` | `3` | `3` |
| **4. Two children + two parents (seated)** | `child_parent_combo` (`1 / 1 / 2`) | `2` | `1` | `2` | `2` | `4` | `4` |
| **5. One child + one observer adult (unseated)** | `per_child_observer` (`1 / 1 / 1`) | `1` | `1` | `1` | `1` | `2` | `1` |

Admin dashboards, seat reconciliation (`backfillBatchSeatsBooked`), and CSV exports report all three metrics independently:
- **Registrations:** Count of non-`CANCELLED` rows in `workshop_registrations`.
- **Total Participants:** `SUM(totalParticipants ?? numberOfParticipants)`.
- **Physical Seats Booked:** `SUM(seatsConsumed ?? numberOfParticipants)` (must equal `workshop_batches.seatsBooked`).

---

## 5. Final Reconciled Five-Table Architecture

### 5.1 Complete Table, Column, and Index Reconciliation

| Table | Status | Existing Cols | New Cols | Total Cols | Existing Indexes | New Indexes | Total Indexes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `workshops` | Existing (extended) | 12 | 21 | **33** | 3 | 4 | **7** |
| `workshop_batches` | New | 0 | 13 | **13** | 0 | 3 | **3** |
| `workshop_pricing_options` | New | 0 | 13 | **13** | 0 | 3 | **3** |
| `workshop_registrations` | Existing (extended) | 7 | **16** *(+`requestFingerprint`)* | **23** | 5 | 2 | **7** |
| `workshop_images` | New | 0 | 7 | **7** | 0 | 3 | **3** |
| **Totals (Workshop Subsystem)** | **5 tables** | **19** | **70** | **89** | **8** | **15** | **23** |

*(Full `motherwood_database` totals after W2: **11 tables**, **43 indexes**.)*

### 5.2 W1.3 Column Addition

| Table | Column | Type | Size | Required | Default | Purpose |
| --- | --- | --- | --- | --- | --- | --- |
| `workshop_registrations` | `requestFingerprint` | `varchar` | 64 | ❌ | `null` | SHA-256 hex digest of canonical validated registration payload for idempotency verification |

All other column definitions, nullability rules, defaults, and index specifications from W1.1 and W1.2 remain unchanged and reconciled.

---

## 6. Remaining Appwrite Assumptions & Staging Verification Requirements

### Guarantees That Still Require Staging Verification (Not Claimed Without Evidence)

1. **Concurrent Over-Capacity Prevention:** Parallel burst test (e.g., 20 concurrent requests for 5 remaining seats) on staging Appwrite Cloud to verify `incrementRowColumn(max)` prevents overselling under real concurrency.
2. **Concurrent Same-Key Idempotency Rollback:** Parallel duplicate requests with identical `idempotencyKey` on staging to verify the losing transaction's `rollback: true` cleanly reverses its staged `incrementRowColumn`.
3. **Transaction TTL & Quiescence Window:** Verify Appwrite Cloud's default transaction timeout/TTL so the capacity-reduction quiescence window (`>= 60s`) is strictly greater than max transaction lifetime.
4. **Appwrite Cloud Plan Quotas:** Verify staging/production database limits accommodate 11 tables, 33 columns on `workshops`, and 43 total indexes.

---

## 7. Migration Implications

1. **Zero Breaking Changes:** All 70 new columns across existing and new tables are additive (`requestFingerprint` is optional/`null` for legacy registrations).
2. **Default-Batch Migration (W3/W5):** Historical workshops receive a `"Default Session"` batch and `"Standard Registration"` pricing option; historical registrations receive `batchId`, `seatsConsumed = numberOfParticipants`, `totalParticipants = numberOfParticipants`, and optional pricing snapshots; `requestFingerprint` remains `null` on pre-W3 rows.
3. **Backup & Staging Sync:** `scripts/recreate-staging-schema.mjs`, `reports/production-schema-export.json`, and `src/lib/backup/tableRegistry.mjs` must be updated for the 3 new tables (`workshop_batches`, `workshop_pricing_options`, `workshop_images`) during W2/W3.

---

## 8. W2 Staging Provisioning Checklist

- [ ] Explicit user approval of W1.1–W1.3 architecture and the 5 open product decisions in W1.1 Section 13.2.
- [ ] Provision 21 new optional columns + 4 indexes on `workshops` in **staging**.
- [ ] Provision 16 new optional columns + 2 indexes on `workshop_registrations` in **staging**.
- [ ] Create `workshop_batches` (13 cols, 3 indexes), `workshop_pricing_options` (13 cols, 3 indexes), and `workshop_images` (7 cols, 3 indexes) in **staging**.
- [ ] Wait for all 70 new columns and 15 new indexes to reach `available` status.
- [ ] Update `scripts/recreate-staging-schema.mjs` and verify staging schema recreation.

---

*End of Phase W1.3 Final Validation Report. No application code, database schemas, Storage files, or Git history were modified. Awaiting explicit approval before beginning Phase W2.*

