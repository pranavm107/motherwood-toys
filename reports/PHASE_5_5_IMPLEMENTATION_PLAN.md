# MotherWood Toys — Phase 5 Stage 5.5 Implementation Plan

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Implementation Roadmap (for future approved execution)

---

## Phased Implementation Stages

| Stage | Scope | Target Files | Dependencies | Verification |
| --- | --- | --- | --- | --- |
| **5.5.2** | **Admin Login Timeout & Error Classification (`P5-05`, `P5-07`)** | `src/app/api/admin/auth/login/route.js`, `src/components/AdminLoginClient.js` | None | Mocked timeout (`504`), Appwrite `503`, `401` invalid creds, cookie flags preserved |
| **5.5.3** | **Appwrite Safe Read Timeouts (`P5-06`, `P5-07b`)** | `src/lib/appwrite/readTimeout.js` (new), `adminAuth.js`, `health/appwrite/route.js`, `workshops.js`, `enquiries.js` | Stage 5.5.2 | Unit tests with delayed mocks; verify writes/transactions are never auto-retried |
| **5.5.4** | **Google Drive Retry Jitter, Timeouts & Codes (`P5-08`)** | `src/lib/backup/googleDrive.mjs` | None | Mocked Drive `429`/`503`/`ETIMEDOUT`, bounded jitter delay, checksum-before-delete, non-retried restore |
| **5.5.5** | **Zero-Dependency Structured Logger & Script Sanitization (`P5-10`)** | `src/lib/logger.js` (new), key API routes, `scripts/backup-appwrite.mjs`, `scripts/restore-appwrite.mjs` | Stages 5.5.2–5.5.4 | Unit tests proving PII/token/header redaction and valid JSON log shape |
| **5.5.6** | **Full Regression & Controlled Deployment** | `tests/phase5-5-resilience.test.mjs` | Stages 5.5.2–5.5.5 | `lint`, `build`, Phase 2/3, Stage 5.3/5.4/5.5 tests, live Vercel verification |

