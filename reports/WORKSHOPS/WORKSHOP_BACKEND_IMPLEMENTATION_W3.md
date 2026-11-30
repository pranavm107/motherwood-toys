# W3: Workshop Backend Implementation and Staging Verification Report

**Project:** MotherWood Toys  
**Framework:** Next.js 16 App Router (JavaScript, React 19)  
**Backend:** Appwrite Cloud (`node-appwrite@32.3.0`, TablesDB + Storage)  
**Staging Target:** `motherwood-toys-staging` / `motherwood-database-staging`  
**Report Date:** 2026-11-30  
**Phase:** W3 (Backend Implementation & Staging Verification — No UI Redesign, No Production Changes)

---

## 1. Implementation Summary

Phase W3 implements the complete server-side Workshop Management, Multi-Batch Scheduling, Package Pricing, Atomic Registration, Idempotency, Cancellation, and Image Management backend in accordance with [WORKSHOP_SCHEMA_FINAL_W1_4.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_FINAL_W1_4.md) and [WORKSHOP_SCHEMA_PROVISIONING_W2.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_SCHEMA_PROVISIONING_W2.md).

All 20 unit/integration test scenarios and all 11 staging integration & concurrency tests (A–K) passed, and all W3-created staging records were cleaned up cleanly.

---

## 2. Files Created and Modified

### Created Files
- [workshopValidation.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshopValidation.js) — Pure server-side validation, lifecycle/availability computation, package seat/price math, participant/age/parent-participation checks, deterministic registration ID, and SHA-256 `requestFingerprint` helpers.
- [batches/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/batches/route.js) — `GET` / `POST` admin batch endpoints.
- [batches/[batchId]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/batches/[batchId]/route.js) — `PATCH` / `DELETE` admin batch endpoints.
- [pricing/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/pricing/route.js) — `GET` / `POST` admin pricing option endpoints.
- [pricing/[pricingId]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/pricing/[pricingId]/route.js) — `PATCH` / `DELETE` admin pricing option endpoints.
- [images/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/images/route.js) — `GET` / `POST` / `DELETE` admin workshop image endpoints.
- [phase-w3-workshops.test.mjs](file:///Users/pranavagneesh/motherwood-toys/tests/phase-w3-workshops.test.mjs) — Automated W3 unit and integration test suite.
- [WORKSHOP_BACKEND_IMPLEMENTATION_W3.md](file:///Users/pranavagneesh/motherwood-toys/reports/WORKSHOPS/WORKSHOP_BACKEND_IMPLEMENTATION_W3.md) — This report.

### Modified Files
- [config.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/config.js) — Added `workshopBatchesTableId`, `workshopPricingOptionsTableId`, and `workshopImagesTableId` with safe defaults.
- [workshops.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/workshops.js) — Extended workshop CRUD, `mapWorkshopRow`, `deleteAdminWorkshop`, `getWorkshopSeatStats`, `listPublicWorkshops`, `getPublicWorkshopBySlug`, `createPublicWorkshopRegistration`, `listAdminWorkshopRegistrations`, `updateAdminRegistrationStatus`; added batch CRUD, pricing CRUD, image management, `cancelWorkshopRegistration`, `getAdminWorkshopRegistration`, and `backfillBatchSeatsBooked`.
- [registrations/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/workshops/[id]/registrations/route.js) — Extended public registration route for `batchId`, `pricingOptionId`, `quantity`, `children`, `childName`, `childAge`, and `200`/`201` idempotent replay status.
- [admin/workshops/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/route.js) — Preserved `409` statusCode propagation on slug conflicts.
- [admin/workshops/[id]/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/route.js) — Preserved `409` statusCode propagation on slug conflicts.
- [admin/workshops/[id]/registrations/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/workshops/[id]/registrations/route.js) — Added optional `batchId` filter.

---

## 3. API Endpoint Inventory

| Method & Path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/workshops` | Public (cached 30s) | List published, non-cancelled workshops |
| `GET /api/workshops/[id]` | Public (cached 30s) | Get published workshop by slug with active batches, pricing, and images |
| `POST /api/workshops/[id]/registrations` | Public (rate-limited + idempotent) | Create batch/pricing or legacy registration |
| `GET/POST /api/admin/workshops` | `requireAdmin` | List / create workshops |
| `GET/PATCH/DELETE /api/admin/workshops/[id]` | `requireAdmin` | Get / update / cascade-delete workshop |
| `GET/POST /api/admin/workshops/[id]/batches` | `requireAdmin` | List / create batches (max 10 active) |
| `PATCH/DELETE /api/admin/workshops/[id]/batches/[batchId]` | `requireAdmin` | Update (no capacity reduction) / delete (if 0 regs) batch |
| `GET/POST /api/admin/workshops/[id]/pricing` | `requireAdmin` | List / create pricing options |
| `PATCH/DELETE /api/admin/workshops/[id]/pricing/[pricingId]` | `requireAdmin` | Update / delete pricing option |
| `GET/POST/DELETE /api/admin/workshops/[id]/images` | `requireAdmin` | List / upload / retry-safe delete workshop images |
| `POST /api/admin/workshops/[id]/image` | `requireAdmin` | Legacy cover image upload (preserved) |
| `GET /api/admin/workshops/[id]/registrations` | `requireAdmin` | Paginated registrations (optional `batchId`, `status`, `search`, CSV export) |
| `PATCH /api/admin/workshops/[id]/registrations/[registrationId]` | `requireAdmin` | Update registration status with atomic seat release/re-reserve |

---

## 4. Service-Layer Inventory

- `src/lib/appwrite/workshopValidation.js`: Pure validators (`validateWorkshopPayload`, `validateBatchPayload`, `validatePricingOptionPayload`, `validateParticipantsAndBatchRules`, `validateCustomerInfo`), calculators (`calculateRegistrationPricingAndSeats`, `computeWorkshopLifecycleStatus`, `computeRegistrationAvailability`), and idempotency helpers (`computeDeterministicRegistrationId`, `computeRequestFingerprint`, `isMatchingIdempotentRegistration`).
- `src/lib/appwrite/workshops.js`: Appwrite `TablesDB` and `Storage` orchestration for workshops, batches, pricing options, images, registrations, cancellations, and `backfillBatchSeatsBooked`.

---

## 5. Workshop, Batch, and Pricing Behavior

- **Workshops:** Validates all 33 columns, enforces `http`/`https` URLs, `endTime > startTime`, `registrationCloseAt > registrationOpenAt`, prevents publishing incomplete workshops, synchronizes `published` and `status` (`cancelled` -> `published: false`), and returns `409` on duplicate slugs.
- **Batches:** Enforces max **10 active batches** per workshop, `minimumAge <= maximumAge`, `endTime > startTime`, rejects client-supplied `seatsBooked`, allows capacity increases, and **strictly prohibits capacity reductions (`409`)** per W1.4.
- **Pricing:** Enforces integer INR amounts, `earlyBirdAmount <= amount`, and W1.4 seat invariants (`seatConsumingAdults = seatsPerUnit - includedChildren >= 0`, `observerAdults = includedAdults - seatConsumingAdults >= 0`). Multi-pass applies within a single selected batch.

---

## 6. Registration, Capacity, Idempotency, and Cancellation

- **Registration Engine:** Computes `childCount`, `adultCount`, `totalParticipants`, `seatsConsumed`, and immutable INR pricing snapshots (`baseAmountSnapshot`, `discountAmountSnapshot`, `finalAmountSnapshot`, `currency: "INR"`) strictly on the server. Stores `participantsSnapshot` JSON for multi-child bookings.
- **Atomic Capacity & Idempotency:** Uses `tablesDB.createTransaction()` + `incrementRowColumn(seatsBooked, max: batch.capacity)` + `createRow(deterministicRowId)` + `updateTransaction({ commit: true })`, with explicit `rollback: true` on error. On `409` duplicate row ID, rolls back and fetches the existing row to compare `requestFingerprint` (SHA-256): matching payloads return `idempotentReplay: true`; mismatched payloads return `409`. `requestFingerprint` is never returned in public responses or routine logs.
- **Cancellation:** Transitions registration to `CANCELLED` and atomically decrements `seatsBooked` by `seatsConsumed ?? numberOfParticipants` (`min: 0`). Repeated cancellations are idempotent no-ops; historical rows and snapshots are preserved.

---

## 7. Image Management & Security Controls

- **Images:** Reuses `motherwood_media` bucket, `wrk-` prefix, 5 MB cap, and JPEG/PNG/WebP validation in [storage.js](file:///Users/pranavagneesh/motherwood-toys/src/lib/appwrite/storage.js). Deletions mark `cleanupStatus = "pending_delete"` before calling `deleteMediaFile()`, retaining the DB row for retry if Storage deletion fails.
- **Security:** All admin routes enforce `requireAdmin(request)`. Public registration enforces Upstash Redis rate limiting, duplicate-submission checks, strict server-side validation, and sanitized error responses.

---

## 8. Backward Compatibility Results

- Existing legacy batchless registration (`workshops.seatsBooked` Path 2A / Path 2B) remains intact when `batchId` is omitted and no batches exist.
- All existing Phase 8.1 and Phase 8.2 workshop/product/auth tests passed without modification (`30/30` passed).

---

## 9. Automated Test Results

Executed with `node --env-file=.env.local --test tests/phase-w3-workshops.test.mjs tests/phase8-2-batch-a-reliability.test.mjs tests/phase8-1-batch-a-security.test.mjs tests/phase8-1-batch-b-security.test.mjs`:
- **`tests/phase-w3-workshops.test.mjs`:** **8/8 test blocks passed** (covering all 20 Stage J scenarios: workshop validation, slug uniqueness, batch validation, max 10 active, capacity increase/reduction rejection, pricing invariants, observer adults, age/parent rules, early-bird math, registration, idempotency, 409 conflict, cancellation, duplicate cancellation, inactive batch, image MIME/size/cleanupStatus, admin auth, and lifecycle/availability).
- **`tests/phase8-2-batch-a-reliability.test.mjs` + `phase8-1-batch-a/b`:** **21/21 passed** (total **29/29 passed**, 0 failed).

---

## 10. Staging Integration & Concurrency Test Results

Executed against `motherwood-toys-staging` / `motherwood-database-staging` using isolated `w3-test-*` records:

| Test | Scenario | Verified Result |
| --- | --- | --- |
| **A** | Create & retrieve workshop | **PASS** |
| **B** | Create & list multiple batches | **PASS** |
| **C** | Create & retrieve pricing options | **PASS** |
| **D** | Create registration (2 seats) | **PASS** (`seatsBooked = 2`, `finalAmountSnapshot = 1500`) |
| **E** | Idempotent retry (same key + payload) | **PASS** (`idempotentReplay: true`, `seatsBooked` remained `2`) |
| **F** | Changed-payload retry with same key | **PASS** (`HTTP 409`) |
| **G** | Cancel registration | **PASS** (`status = CANCELLED`, `seatsBooked = 0`) |
| **H** | Duplicate cancellation | **PASS** (`seatsBooked` remained `0`) |
| **I** | Capacity reduction attempt | **PASS** (`HTTP 409` rejected) |
| **J** | Concurrent burst (capacity `3`, `6` parallel requests) | **PASS** (`3` succeeded, `3` rejected, `seatsBooked = 3/3`, zero overselling) |
| **K** | Concurrent same-key race (`3` parallel requests, same key, `2` seats each) | **PASS** (`seatsBooked = 2/5`, all `3` resolved to single registration ID, zero double increment) |

- **Cleanup Verification:** All W3-owned test records were deleted after verification; post-cleanup staging counts: `workshops=0`, `registrations=0`, `batches=0`, `pricing=0`, `images=0`.

---

## 11. Known Limitations & W4 Readiness Decision

- **Transaction TTL:** Appwrite Cloud transaction expiry/TTL under stalled/uncommitted transactions was not triggered in these tests and remains unverified as a hard SLA (the W1.4 ban on capacity reductions remains in place).
- **W4 Readiness:** **READY FOR PHASE W4 (Admin UI)** and subsequent W5 (Public UI) implementation, pending separate approval.
- **Git & Production Preservation:** Production Appwrite, Vercel, and all pre-existing uncommitted Git changes were preserved intact; no commits or pushes were made.

