# MotherWood Toys — Phase 5 Stage 5.5.1: Failure Isolation Matrix

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit

---

| Scenario | Affected Functionality | Expected Behavior | Current Behavior (Code Inspection) | Propagates to Unrelated Features? | Recommended Remediation |
| --- | --- | --- | --- | --- | --- |
| **Appwrite temporarily unavailable** | Public SSR/APIs, Admin APIs, Auth | Public cached pages serve valid cache or safe fallback; `/api/health/appwrite` returns `503`; admin/writes return `503`/`500` | `cachedPublic.js` throws so failures aren't cached; `login/route.js` maps `5xx` to `400` (`P5-07`); `workshops.js`/`enquiries.js` degrade stats silently (`P5-07b`) | **No** (Upstash & Drive unaffected) | Fix `P5-07` (`503` on login `5xx`), add read timeouts (`P5-06`), log degraded helpers |
| **Upstash Redis unavailable** | Rate-limited writes (`POST /api/enquiries`, `/api/workshops/*/registrations`, `/api/admin/auth/login`) | Fail **closed** (`503` + `Retry-After`) in production; no bypass | `rateLimit.js` returns `unavailable: true` -> callers return `503` | **No** (public reads, admin reads, backups unaffected) | Preserve fail-closed `503`; optional short Redis timeout (`P5-11`) |
| **Google Drive unavailable** | `backup-appwrite.mjs --upload` / `restore-appwrite.mjs --drive-file-id` | Bounded retries with jitter + timeout; fail backup job cleanly without deleting prior backups | Retries 3x without jitter or explicit timeout (`P5-08`); preserves prior backups | **No** (0 impact on web app) | Add jitter, cap, and explicit timeouts (`P5-08`) |
| **Google OAuth token refresh fails** | Backup / Drive restore CLI | Fail clearly without exposing secrets | `refreshAccessToken` retries 3x on retryable errors; throws otherwise | **No** | Add `timeout` + sanitized error logging |
| **Request exceeds timeout** | Admin login (`P5-05`), Appwrite reads (`P5-06`), Drive calls (`P5-08`) | Bounded abort -> `504`/`503` safe message | Login `fetch` & `node-appwrite` have **no timeout** (`P5-05`, `P5-06`) | **Risk of serverless worker saturation** | Add `AbortSignal.timeout(8000)` on login + read timeout wrapper (`P5-06`) |
| **External service returns HTTP 429** | Login, Drive backup | Respect `429` / backoff with jitter | Login forwards `429`; Drive retries `429` without jitter | **No** | Add jitter to Drive `withRetry()` |
| **External service returns HTTP 500/503** | Appwrite / Drive | Distinguish transient `503` from client `400`/`401` | Login maps Appwrite `5xx` to `400` (`P5-07`) | **No** | Return `503` on Appwrite `5xx` in `login/route.js` |
| **Network connection interrupted** | All external calls | Safe `500`/`503`/`504`; no orphan writes | `storage.js` cleans orphan file; `workshops.js` rolls back TX; Drive lacks `ECONNABORTED` retry | **No** | Add `ECONNABORTED`/`ECONNREFUSED`/`UND_ERR_*` to Drive retry |
| **Malformed/incomplete service data** | Appwrite/Drive responses | Safe validation error / null summary (`—`), no crash | `enquiries.js` `extractExactTotal` returns `null` + `partial: true`; Drive verifies `size` + `sha256` + `md5` | **No** | Keep existing strict validation |

