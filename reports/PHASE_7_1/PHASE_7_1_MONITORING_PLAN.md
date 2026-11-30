# Phase 7.1: Monitoring and Observability Plan
## MotherWood Toys | Multi-Layer Telemetry for Load Testing

**Date:** 2026-11-29

| Layer | Metrics to Capture |
|---|---|
| **k6** | Active VUs, RPS, P50 (`med`), P95, P99, `http_req_failed`, `dropped_iterations`, `checks` |
| **Vercel** | Function invocations, function duration, `5xx`/timeout errors, concurrency, Fast Data & Origin Transfer |
| **Appwrite** | Database reads (returned rows), database writes, storage consumption, API bandwidth, `429`/`5xx` errors |
| **Upstash** | Commands/sec & monthly count, bandwidth, REST latency, errors, `429` rate-limit hits |

- **Existing Application Telemetry Gaps:** `X-Request-ID` is emitted on `11 / 30` API route files; `/api/settings` and `/api/instagram` remain `○ (Static)` without `request` header parsing; Appwrite/Redis sub-operation timings are not logged separately inside route handlers.

