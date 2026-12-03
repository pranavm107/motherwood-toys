# MotherWood Toys — Phase 9: Test Failure Investigation & Regression Report

**Date:** 2026-12-03  
**Scope:** Investigation of the 25 failing tests reported after the Admin Responsive UX & Layout Correction phase, plus targeted fixes and full verification.  
**Status:** Complete (`219/219` tests passing with `--env-file=.env.local`; `0` ESLint errors; production build `45/45` pages succeeded; no production data or Git history modified).

---

## 1. Original Test Baseline

- **Previous run without `.env.local`** (`node --test tests/*.test.mjs`):
  - **219 tests**: **194 passed**, **25 failed**.
- **Baseline run with `.env.local`** (`node --env-file=.env.local --test tests/*.test.mjs`):
  - **219 tests**: **215 passed**, **4 failed**.
- **Key Finding**: None of the 25 failures were caused by the Admin Responsive UX & Layout Correction changes (`src/app/layout.js`, `src/app/(public)/layout.js`, `src/components/AdminShell.js`, `src/components/AdminOverviewClient.js`, `src/components/AdminProductsClient.js`).
  - **21 of 25** were **Environment / Test Configuration** failures caused by running `node --test` without `--env-file=.env.local`.
  - **3 of 25** were **Outdated Test Expectations / Mocks** from earlier Workshop W1.4 changes.
  - **1** additional failure (`tests/phase5-7-2-request-id-logging.test.mjs:203`, which passed without `.env.local` and failed intermittently with `.env.local`) was a **Flaky / Nondeterministic** regex collision in `src/lib/logger.js` when a random 12-hex-char `requestId` contained 10+ consecutive digits.

---

## 2. Classification of All 25 Baseline Failures (+ Intermittent Logger Failure)

### Category C — Environment or Test Configuration Problem (21 failures)
All 21 tests below **passed** as soon as `.env.local` was loaded via `node --env-file=.env.local --test tests/*.test.mjs`. Without `.env.local`, Appwrite env vars (`NEXT_PUBLIC_APPWRITE_ENDPOINT`, `NEXT_PUBLIC_APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, `APPWRITE_DATABASE_ID`) were undefined, causing `500`/`401`/config failures:

1. `tests/admin-dashboard-loading.test.mjs:134` — `9. getDashboardOverview isolates single-section failures and returns partial data`
2. `tests/phase2-access-control.test.mjs:125` — `requireAdmin enforces session lifecycle, revocation, disabled accounts, and JWT exemption`
3. `tests/phase3-api-security.test.mjs:186` — `Upload validation rejects SVG/HTML, MIME-extension mismatch, oversized, and fake magic bytes`
4. `tests/phase5-5-appwrite-resilience.test.mjs:84` — `requireAdmin returns 503 and does not authorize when account.get() times out`
5. `tests/phase5-5-appwrite-resilience.test.mjs:102` — `handleAdminLogin post-session account.get() timeout returns 504 with no cookie`
6. `tests/phase5-5-login-resilience.test.mjs:44` — `authorized admin login succeeds (200), passes 8s AbortSignal, and sets secure HttpOnly cookie in production`
7. `tests/phase5-5-login-resilience.test.mjs:93` — `invalid credentials (401) and Appwrite 429 preserve status and issue no cookie`
8. `tests/phase5-5-login-resilience.test.mjs:118` — `Appwrite 500, 502, and 503 responses map to 503 with safe message and no cookie`
9. `tests/phase5-5-login-resilience.test.mjs:139` — `backend Appwrite timeout returns 504, performs no automatic retry, and issues no cookie`
10. `tests/phase5-5-login-resilience.test.mjs:157` — `backend network failure returns 503 with safe message and no cookie`
11. `tests/phase5-5-login-resilience.test.mjs:179` — `unauthorized or disabled user returns 403 and does not receive a session cookie`
12. `tests/phase5-5-structured-logging.test.mjs:167` — `Appwrite resilience, admin auth, and Google Drive retries emit centralized JSON logs without PII or credentials`
13. `tests/phase6-3-backend-optimization.test.mjs:70` — `getAppwriteServer reuses module-level client bundle when config is unchanged`
14. `tests/phase6-product-review.test.mjs:123` — `1 & 2. Admin product review listing and status filters (draft, published, featured, missing_info, needs_review)`
15. `tests/phase6-product-review.test.mjs:295` — `8 & 9. Technical publishing validation blocks missing primary image/fields; business warnings flag unresolved SKUs`
16. `tests/phase6-product-review.test.mjs:337` — `10 & 11. Explicit individual publishing never auto-features, and unpublishing reverts to draft`
17. `tests/phase6-product-review.test.mjs:372` — `13 & 14. Admin PATCH invalidates products cache tag and public queries exclude unpublished products`
18. `tests/phase8-1-batch-a-security.test.mjs:107` — `handleAdminLogin rejects oversized (>32KB) payloads with 413 and unsupported Content-Type with 415`
19. `tests/phase8-1-batch-b-security.test.mjs:104` — `requireAdminSessionFromCookies rejects missing cookies, invalid/expired sessions, and non-admin users`
20. `tests/phase8-1-batch-b-security.test.mjs:149` — `requireAdminSessionFromCookies authorizes valid admin and never exposes session secret`
21. `tests/phase8-2-batch-b-reliability.test.mjs:237` — `handleAdminLogout succeeds, calls deleteSession, and clears session cookies`
22. `tests/phase8-2-batch-b-reliability.test.mjs:255` — `handleAdminLogout clears cookies even when Appwrite deleteSession times out or fails`

*(Note: That is 22 environment-dependent tests when `.env.local` is omitted; combined with the 3 non-env test failures below that also failed without `.env.local`, total = 25 failures without `.env.local`.)*

### Category E — Incorrect or Outdated Test Expectation / Mock (3 failures)

23. **`tests/phase5-3-database.test.mjs:60`** — `getWorkshopSeatStats handles zero regs, cancelled status, duplicates, and pagination`
    - **Expected:** `{ seatsBooked: 198, registrationCount: 100 }` and `{ seatsBooked: 3, registrationCount: 1 }`
    - **Actual:** `{ seatsBooked: 198, totalParticipants: 198, registrationCount: 100 }` and `{ seatsBooked: 3, totalParticipants: 3, registrationCount: 1 }`
    - **Root Cause:** `getWorkshopSeatStats` in `src/lib/appwrite/workshops.js` was extended in W1.4 to also aggregate `totalParticipants`, while the older test still asserted `deepEqual` without `totalParticipants`.

24. **`tests/phase5-5-appwrite-resilience.test.mjs:252`** — `createPublicWorkshopRegistration executes once without retry and rolls back transaction on failure`
    - **Expected:** Rejection matching `/Simulated registration failure/`
    - **Actual:** `TypeError: tablesDB.listRows is not a function` at `listAllWorkshopRowsCursor` (`src/lib/appwrite/workshops.js:944`)
    - **Root Cause:** W1.4 added a batch-existence check (`listAllWorkshopRowsCursor` -> `tablesDB.listRows`) when `batchId` is omitted in `createPublicWorkshopRegistration`, but this mock `tablesDB` did not define `listRows`.

25. **`tests/phase8-2-batch-c-reliability.test.mjs:41`** — `createPublicWorkshopRegistration uses atomic transaction when seatsBooked exists and blocks overbooking`
    - **Expected:** `fulfilled.length === 1`
    - **Actual:** `0 !== 1` (both concurrent calls failed with `TypeError: tablesDB.listRows is not a function`)
    - **Root Cause:** Same as #24 — `tablesDBOverride` mocked `getRow`, `createTransaction`, `incrementRowColumn`, `createRow`, `updateTransaction`, but omitted `listRows`.

### Category D — Flaky / Nondeterministic Failure (1 failure, observed with `.env.local`)

26. **`tests/phase5-7-2-request-id-logging.test.mjs:203`** — `admin overview and enquiries routes log sanitized auth_rejected warnings with matching X-Request-ID and preserve success/error behavior`
    - **Expected:** `parsedErr.requestId === '7681193659ca'` (matching `X-Request-ID`)
    - **Actual:** `parsedErr.requestId === '[REDACTED]'`
    - **Root Cause:** `SENSITIVE_PATTERN` in `src/lib/logger.js` includes `/\+?\d[\d\s-]{8,}\d/` (for phone numbers). Whenever `crypto.randomUUID()` generated a 12-hex-char `requestId` containing 10+ consecutive digits (such as `7681193659ca`), `sanitizeScalarField` falsely redacted `requestId` as a phone number.

---

## 3. Files Modified & Fixes Implemented

1. **`src/lib/logger.js`**
   - In `sanitizeScalarField`, exempted valid 12-char hex `requestId` values (`key === "requestId" && /^[0-9a-f]{12}$/i.test(trimmed)`) from phone-number pattern false positives while continuing to redact any actual tokens/secrets/emails passed in `requestId`.
2. **`tests/phase5-7-2-request-id-logging.test.mjs`**
   - Added a deterministic regression assertion verifying `requestId: "7681193659ca"` is preserved and not redacted.
3. **`tests/phase5-3-database.test.mjs`**
   - Updated the two `deepEqual` assertions in `getWorkshopSeatStats` test to include `totalParticipants`.
4. **`tests/phase5-5-appwrite-resilience.test.mjs`**
   - Added `listRows: async () => ({ rows: [] })` to `mockTablesDB` in the `createPublicWorkshopRegistration` rollback test.
5. **`tests/phase8-2-batch-c-reliability.test.mjs`**
   - Added `async listRows() { return { rows: [] }; }` to `tablesDBOverride` in the atomic transaction overbooking test.

---

## 4. Verification Results After Fixes

- **Full Test Suite** (`node --env-file=.env.local --test tests/*.test.mjs`):
  - **219 tests**: **219 passed**, **0 failed**, **0 skipped**.
- **ESLint** (`npm run lint`):
  - **0 errors**, 12 pre-existing warnings (`load-tests/*` anonymous default exports and `<img>` in workshop components).
- **Production Build** (`npm run build`):
  - **Passed** (`45/45` static/PPR pages generated, exit code `0`), including `/`, `/products/[slug]`, `/workshops`, `/workshops/[slug]`, `/privacy-policy`, `/sitemap.xml`, `/robots.txt`, `/admin`, `/admin/login`, `/admin/products`, `/admin/enquiries`, `/admin/workshops`, `/admin/instagram`, `/admin/settings`.

---

## 5. Remaining Blockers

- None when running with `.env.local` (`node --env-file=.env.local --test tests/*.test.mjs`). Note that `package.json` does not currently define a `"test"` script, so invoking `node --test` without `--env-file=.env.local` will omit required Appwrite environment variables.

---

## 6. Safety & Integrity Confirmation

- Production Appwrite records, publication flags, featured flags, schemas, Storage files, enquiries, and workshops were **not modified**.
- Production environment variables were **not modified**.
- No Git commits or pushes were performed; all pre-existing uncommitted changes were preserved.
- No Vercel deployment was performed.

