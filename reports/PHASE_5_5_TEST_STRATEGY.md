# MotherWood Toys — Phase 5 Stage 5.5 Test Strategy

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit

---

All Stage 5.5 tests will run offline/locally in `node --test` using **mocked** `fetch`, `tablesDB`, `oauth2Client`, `drive`, and `redis` clients — never by disrupting production services.

| Test Area | Scenarios to Cover |
| --- | --- |
| **Admin Login Timeout (`P5-05`, `P5-07`)** | Simulated `TimeoutError` / `AbortError` -> HTTP `504`, no session cookie set; Appwrite `503` -> HTTP `503`; invalid credentials -> `401`; valid admin -> `200` + `HttpOnly`/`SameSite=Lax` cookie |
| **Appwrite Read Timeouts & Transient Errors (`P5-06`)** | `withReadTimeout` rejects stalled read with timeout error; `getWorkshopSeatStats` / `resolveProductsMap` degrade safely and log sanitized error |
| **Non-Idempotent Write Safety** | Verify `createPublicEnquiry` and `createPublicWorkshopRegistration` execute once (no auto-retry); workshop TX rolls back on failure; `idempotencyKey` replays cleanly |
| **Google Drive Retry & Backoff (`P5-08`)** | `withRetry` retries `429`/`500`/`503`/`ETIMEDOUT`/`UND_ERR_HEADERS_TIMEOUT`, stops after `maxAttempts`, caps delay at `maxDelayMs` with jitter, does NOT retry `400`/`401`/`403`; OAuth refresh failure propagates cleanly |
| **Upstash Fail-Closed (`P5-11`)** | Missing config in `NODE_ENV=production` -> `allowed: false, unavailable: true`; Redis throw -> `503` fail-closed |
| **Structured Log Redaction (`P5-10`)** | Logger strips/redacts `password`, `authorization`, `cookie`, `email`, `phone`, `token`, `secret`, `APPWRITE_API_KEY` |
| **Regression Protection** | Re-run `phase2-access-control`, `phase3-api-security`, `phase5-3-database`, `phase5-4-enquiries` |

