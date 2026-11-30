# Phase 6.5: Failure and Recovery Report
## MotherWood Toys | Controlled Failure Scenarios (Stage H)

**Date:** 2026-11-29

| Scenario | Test Method | Observed Behavior | Recovery Verified? |
|---|---|---|---|
| **1. Appwrite Unavailable** | `checkAppwriteHealth()` with failing mock `tablesDBOverride` | Returned HTTP **`503`** (`Cache-Control: no-store`, `health.appwrite.failed` logged) | **YES** (returned `200` on restored mock) |
| **2. Redis Unavailable** | Live `POST /api/enquiries` on staging server with `UPSTASH_REDIS_REST_*` unset | Failed closed with HTTP **`503`**; zero Appwrite writes | **YES** (by design in `rateLimit.js`) |
| **3. HTTP 429 Rate Limiting** | `enforceRateLimit("enquiries", "1.2.3.4", { limiterOverride })` | Requests 1–5 allowed; 6th blocked (`allowed: false`, `retryAfterSeconds: 60`) | **YES** |
| **4. Slow Dependency Timeout** | `withReadTimeout()` with 120 ms delay & 40 ms timeout | Caller rejected with `AppwriteReadTimeoutError` at **`40.56 ms`**; underlying promise continued (`underlyingContinuedAfterTimeout: true`, confirming `Promise.race` does not cancel sockets) | **YES** (caller bounded) |
| **5. Invalid / Malformed Payload** | Live `POST /api/workshops/bad!!id/registrations` on staging server | Rejected cleanly with HTTP **`400`** (`Invalid workshop ID.`) | **YES** |

