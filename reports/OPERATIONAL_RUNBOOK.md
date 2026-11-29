# MotherWood Toys — Production Operational Runbook

**Application:** MotherWood Toys (`https://motherwood-toys.vercel.app`)

**Repository:** `/Users/pranavagneesh/motherwood-toys` (`main`)

**Baseline Commit:** `ecd566a54e1a2e87104782a6e38b7d9886ae9b0a`

**Framework:** Next.js `16.4.6` (App Router, deployed on Vercel)

**Backend:** Appwrite (`motherwood_database`, bucket `motherwood_media`)

**Rate Limiting:** Upstash Redis (`@upstash/ratelimit`, `@upstash/redis`)

**Backups:** GitHub Actions (`.github/workflows/backup-appwrite.yml`) → Google Drive (AES-256-GCM encrypted)

> [!IMPORTANT]
> **Operational Safety Rules**
> - Never print, paste, or commit `.env.local` contents, API keys, OAuth tokens, or `BACKUP_ENCRYPTION_KEY` into logs, tickets, or reports.
> - **Production mutations** (e.g., database restore with `--allow-production`, Vercel rollback, secret rotation) **require explicit project owner approval** before execution.
> - Never disable production authentication, CSRF checks, or Upstash Redis rate limiting as a workaround.

---

## A. System Architecture and Operational Overview

### 1. Component Stack
- **Next.js / Vercel Application (`next.config.mjs`):** Serves public pages, server-rendered routes, and `/api/**` Route Handlers. Enforces security headers (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) and `Cache-Control: private, no-store` on `/api/admin/:path*`.
- **Appwrite (`src/lib/appwrite/*`):**
  - **Authentication:** Admin sessions via Appwrite Account REST endpoint (`/account/sessions/email`) and `a_session_<projectId>` HTTP-only cookies or `Authorization: Bearer <jwt>`. Authorization requires an active user (`status !== false`) with either the `"admin"` label or a verified email listed in `APPWRITE_ADMIN_EMAILS`.
  - **Database (`motherwood_database`):** 8 tables (`products`, `product_images`, `enquiries`, `workshops`, `workshop_registrations`, `instagram_posts`, `site_settings`, `enquiry_notes`). Safe reads are wrapped in `withReadTimeout()` (`5000ms` for session/health, `8000ms` for cached public/admin reads).
  - **Storage (`motherwood_media`):** 4 media categories (`src/lib/appwrite/storage.js`):
    - Public (`Role.any()` read): `product` (`prd-`), `workshop` (`wrk-`), `instagram` (`igg-`).
    - Private (no public read `[]`): `reference` (`ref-`, customer enquiry reference images served only via authenticated `/api/admin/enquiries/[id]/attachments/[fileId]`).
- **Upstash Redis (`src/lib/rateLimit.js`, `src/lib/requestIp.js`):** Distributed sliding-window rate limiting (`5` requests per `15 m` window) across 4 policies (`enquiries`, `enquiry_uploads`, `workshop_registrations`, `admin_login`) plus duplicate-submission deduplication (`checkDuplicateSubmission`). Client IPs are extracted via `getTrustedClientIp()` (preferring `x-vercel-forwarded-for`) and SHA-256 hashed before storage.
- **Structured Logging & Correlation (`src/lib/logger.js`, `src/lib/requestId.js`):** Dependency-free JSON logger with strict field allowlisting (`ALLOWED_LOG_FIELDS`), automatic secret/PII redaction, and `debug` suppression in production. Per-request 12-hex-character `requestId` is generated server-side and returned via `X-Request-ID`.
- **Encrypted Backups (`scripts/backup-appwrite.mjs`, `.github/workflows/backup-appwrite.yml`):** Daily scheduled GitHub Actions workflow (`cron: "0 20 * * *"`, 20:00 UTC / 01:30 AM IST) and manual `workflow_dispatch`. Exports all 8 tables and `motherwood_media`, builds a SHA-256 manifest, encrypts with AES-256-GCM (`BACKUP_ENCRYPTION_KEY`), and uploads to Google Drive (`daily/` retention: 30, `monthly/` retention: 12 on the 1st UTC day of the month).

### 2. Key Application Endpoints
| Visibility | Endpoint(s) | Purpose |
|---|---|---|
| **Public** | `GET /api/health/appwrite` | Appwrite database connectivity check (15s OK cache / 5s error cache) |
| **Public** | `GET /api/workshops`, `GET /api/workshops/[id]`, `POST /api/workshops/[id]/registrations` | Public workshops & registration |
| **Public** | `POST /api/enquiries`, `GET /api/instagram`, `GET /api/settings` | Customer enquiry submission, public Instagram feed, site settings |
| **Admin Auth** | `POST /api/admin/auth/login`, `POST /api/admin/auth/logout`, `GET /api/admin/auth/session` | Admin login, logout, and session verification |
| **Protected Admin** | `/api/admin/overview`, `/api/admin/products/**`, `/api/admin/enquiries/**`, `/api/admin/workshops/**`, `/api/admin/instagram/**`, `/api/admin/settings`, `/api/admin/media/**` | Protected admin CRUD, private `ref-` attachment download, media upload/delete |

---

## B. Incident Severity Classification

| Severity | Definition | Examples | Initial Response & Escalation |
|---|---|---|---|
| **SEV-1 (Critical)** | Complete production outage, data loss, or active security breach | Site unreachable (`5xx` across all routes), suspected admin account compromise, private `ref-` file exposure, leaked `APPWRITE_API_KEY` or `BACKUP_ENCRYPTION_KEY` | Immediate triage; notify project owner immediately; preserve logs/evidence; execute containment only with owner sign-off |
| **SEV-2 (High)** | Major functionality unavailable for customers or admins | Appwrite outage (`503`/`504` on `/api/health/appwrite`), Upstash Redis outage causing fail-closed `503` on enquiries/login/registrations, admin login broken | Assess within 15–30 min; notify project owner; verify upstream status pages (Appwrite / Upstash / Vercel) |
| **SEV-3 (Medium)** | Partial degradation or scheduled job failure with intact fallback | Single scheduled backup failure while prior valid backups remain intact, isolated secondary admin route errors, transient latency spikes | Investigate within 4 hours; correlate via `X-Request-ID` in Vercel logs; remediate in next planned change |
| **SEV-4 (Low)** | Minor operational issue with no customer or security impact | Non-critical UI glitch, single-request transient warning, documentation drift | Log issue for normal sprint triage |

---

## C. Appwrite Outage Response

### 1. Initial Symptoms
- Public or admin pages fail to load dynamic data.
- Admin login returns HTTP `503` (`upstream_unavailable`) or `504` (`upstream_timeout` after `8000ms` `APPWRITE_LOGIN_TIMEOUT_MS`).
- Safe reads time out (`AppwriteReadTimeoutError`, `APPWRITE_READ_TIMEOUT`, `5000ms` session/health or `8000ms` admin/public read).

### 2. Inspecting `/api/health/appwrite`
Run from any terminal (non-destructive diagnostic):
```bash
curl -i https://motherwood-toys.vercel.app/api/health/appwrite
```
- **Healthy (`200 OK`):** `{"ok":true,"status":"connected"}` with `Cache-Control: public, max-age=0, s-maxage=15`.
- **Unhealthy (`503 Service Unavailable`):** `{"ok":false,"status":"error"}` with `Cache-Control: no-store`.

### 3. Distinguishing Appwrite Failure from Application Failure
1. Check `/api/health/appwrite`. If it returns `503`, check Vercel runtime logs for `health.appwrite.failed` or `appwrite.read.degraded` (`errorCategory`: `upstream_timeout`, `upstream_unavailable`, or `network_error`).
2. Check Appwrite Cloud status (`sgp.cloud.appwrite.io`) and Appwrite Console for project health or quota limits.
3. If `/api/health/appwrite` returns `200 OK` while a specific route fails, inspect Vercel logs filtered by the `X-Request-ID` header returned by that route.

### 4. Expected `503` / `504` Behavior
- `withReadTimeout()` bounds caller wait time (`5000ms` health/session, `8000ms` reads) and **never retries non-idempotent writes**.
- `adminLogin.js` enforces an `8000ms` timeout (`504` on timeout, `503` on network/upstream error) and never automatically retries.

### 5. Safe Recovery Checks & Post-Recovery Validation
- **Never** expose `APPWRITE_API_KEY` or disable `requireAdmin()` / `verifyAdminCsrfOrigin()` to bypass errors.
- Once Appwrite recovers, wait at least `5s` (error cache TTL) and re-check:
  ```bash
  curl -i https://motherwood-toys.vercel.app/api/health/appwrite
  ```
- Confirm `200 OK`, then verify public catalog load and complete an authenticated admin session check (`/api/admin/auth/session`).

---

## D. Upstash Redis Outage Response

### 1. Symptoms of Rate-Limit Service Failure
- Production endpoints protected by `enforceRateLimit()` (`POST /api/admin/auth/login`, `POST /api/enquiries`, `POST /api/workshops/[id]/registrations`, enquiry uploads) return **HTTP `503`** (`Retry-After: 60`) with `rate_limit.redis_error` or `rate_limit.unavailable` (`outcome: "fail_closed"`) in structured logs.
- Duplicate submission checks (`checkDuplicateSubmission`) log `dedupe.redis_error` (`outcome: "fail_closed"`).

### 2. Expected Fail-Closed Production Behavior
- In `NODE_ENV === "production"`, missing Upstash configuration or Redis errors **intentionally fail closed** (`allowed: false, unavailable: true, retryAfterSeconds: 60`).
- Local development (`NODE_ENV !== "production"`) falls back to `devInMemoryRateLimit` (`rate_limit.dev_fallback`), which is **never** used in production.

### 3. Inspecting Configuration Without Exposing Credentials
- In **Vercel Dashboard → Project Settings → Environment Variables**, verify only the **presence** of `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for the Production environment. Do not reveal or copy token values into logs.
- Check the Upstash Console for database status, region connectivity, or daily request quota exhaustion.

### 4. Recovery, Validation, and Policy
- Once Upstash Redis is healthy, test a single request to `POST /api/enquiries` or `POST /api/admin/auth/login` (without triggering brute-force limits) and confirm normal `200`/`400`/`401` behavior instead of `503`.
- **Why disabling production rate limiting is unacceptable:** Disabling rate limiting exposes `/api/admin/auth/login` to credential-stuffing/brute-force attacks and exposes `/api/enquiries` and `/api/workshops/[id]/registrations` to spam, storage exhaustion, and Appwrite quota exhaustion.

---

## E. Backup Failure Response

### 1. Inspecting GitHub Actions Execution History
1. Open the repository on GitHub → **Actions** → **Appwrite Encrypted Backup** (`.github/workflows/backup-appwrite.yml`).
2. Distinguish trigger type from the run metadata:
   - **Scheduled:** Trigger event `schedule` (runs daily at `0 20 * * *` UTC / `01:30 AM IST`).
   - **Manual:** Trigger event `workflow_dispatch`.
3. Note that `concurrency.group: motherwood-appwrite-backup` with `cancel-in-progress: false` queues concurrent runs rather than cancelling an active backup.

### 2. Inspecting Failure Summaries and Logs
- On failure, the workflow writes a sanitized summary to `GITHUB_STEP_SUMMARY` containing workflow name, run number, trigger event, commit SHA, job outcome, and run URL (no secrets or backup payloads).
- Open the failed step (`Run encrypted backup and upload to Google Drive`) and inspect the structured JSON logs (`backup.started`, `backup.failed`, `errorCategory`, `errorCode`, `httpStatus`).

### 3. Verifying Secret Names Without Viewing Values
In **GitHub Repository → Settings → Secrets and variables → Actions**, confirm all **10 required secret names** exist (never attempt to read or print values):
- `NEXT_PUBLIC_APPWRITE_ENDPOINT`
- `NEXT_PUBLIC_APPWRITE_PROJECT_ID`
- `APPWRITE_API_KEY`
- `APPWRITE_DATABASE_ID`
- `APPWRITE_IMAGES_BUCKET_ID`
- `BACKUP_ENCRYPTION_KEY`
- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_OAUTH_REFRESH_TOKEN`
- `GOOGLE_DRIVE_BACKUP_FOLDER_ID`

### 4. Verifying Encrypted Backup Files and Manifests in Google Drive
- Check the `MotherWood Backups` folder (`GOOGLE_DRIVE_BACKUP_FOLDER_ID`) containing `daily/` and `monthly/` subfolders.
- Each daily backup consists of two files:
  - `motherwood-backup-YYYY-MM-DD.enc` (AES-256-GCM encrypted envelope)
  - `motherwood-backup-YYYY-MM-DD.manifest.json` (public manifest with `plaintextSha256`, `envelopeSha256`, table row counts, and file SHA-256 checksums)
- On the 1st UTC day of the month, `monthly/motherwood-backup-YYYY-MM.enc` and `.manifest.json` are also created (`skipIfExists: true`).
- `src/lib/backup/googleDrive.mjs` verifies both **SHA-256** and **MD5** (`md5Checksum`, `sha256Checksum`) on upload and download.
- Retention is enforced **only after** a new upload is verified: **daily retention = 30**, **monthly retention = 12**.

### 5. Investigating Common Failure Modes
- **OAuth / Token Failure (`oauth_setup_error` / `401` / `403`):** Verify `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REFRESH_TOKEN` using `drive.file` scope (`https://www.googleapis.com/auth/drive.file`). Note: if Google OAuth app is in "Testing" mode, refresh tokens can expire after 7 days (requires owner verification of OAuth consent screen publishing status).
- **Permission / Folder Failure:** Confirm `GOOGLE_DRIVE_BACKUP_FOLDER_ID` points to the app-created `MotherWood Backups` folder accessible under `drive.file` scope.
- **Storage / Appwrite Failure:** Verify `APPWRITE_API_KEY` scopes and Appwrite service availability.
- **Lockfile / Process Error:** `scripts/backup-appwrite.mjs` uses `os.tmpdir()/motherwood-appwrite-backup.lock`; if a local run crashed, check for stale lockfile.

> [!CAUTION]
> **NEVER** regenerate `BACKUP_ENCRYPTION_KEY` or delete existing Google Drive backups during initial triage. Regenerating `BACKUP_ENCRYPTION_KEY` renders all prior `.enc` backups un-decryptable unless the previous key is preserved. Always verify that previous valid backups remain intact in `daily/` and `monthly/`.

---

## F. Backup Recovery and Restore Procedure

> [!WARNING]
> **DESTRUCTIVE OPERATION SAFEGUARD**
> - **NEVER** execute a production restore without **explicit project owner authorization**.
> - Always validate decryption and integrity using `--dry-run` first, and test full restores against a **staging** Appwrite project before considering production.

### Supported Flags (`scripts/restore-appwrite.mjs`)
- `--file=<path.enc>` or `--file <path.enc>` — Local encrypted backup archive (mutually exclusive with `--drive-file-id`).
- `--drive-file-id=<id>` or `--drive-file-id <id>` — Google Drive file ID of the `.enc` archive.
- `--dry-run` — Decrypts, verifies bundle integrity, table row counts, file SHA-256 checksums, and private `ref-` permissions (`$permissions.length === 0`) **without writing to Appwrite**.
- `--allow-production` — Required (alongside `--confirm-project-id`) to override the production project safety block.
- `--confirm-project-id=<projectId>` — Must exactly match `NEXT_PUBLIC_APPWRITE_PROJECT_ID` when restoring to production.

### Staged Restore Procedure
1. **Identify the exact backup file:** Locate the target `motherwood-backup-YYYY-MM-DD.enc` (or monthly `YYYY-MM.enc`) and its `.manifest.json` in Google Drive or local backup directory, recording its Drive File ID.
2. **Verify the manifest:** Confirm `manifest.json` lists expected table row counts and file counts for the target recovery point.
3. **Confirm encryption key availability locally (without printing it):**
   ```bash
   # Local shell check only — prints YES/NO without exposing key material
   node --env-file=.env.local -e "console.log(Boolean(process.env.BACKUP_ENCRYPTION_KEY) ? 'KEY_PRESENT' : 'KEY_MISSING')"
   ```
4. **Run `--dry-run` verification (Local / Read-only):**
   ```bash
   # From local encrypted file:
   node --env-file=.env.local scripts/restore-appwrite.mjs --file=./backups/tmp/motherwood-backup-YYYY-MM-DD.enc --dry-run

   # Or directly from Google Drive file ID:
   node --env-file=.env.local scripts/restore-appwrite.mjs --drive-file-id=<DRIVE_FILE_ID> --dry-run
   ```
5. **Review dry-run output:** Confirm `restore.completed` logs `"outcome":"success"` with expected `fileCount` and zero integrity errors (`Row count mismatch`, `Checksum mismatch`, `Manifest mismatch`, or `Security check failed`).
6. **Staging restore (if needed):** Set `RESTORE_APPWRITE_ENDPOINT`, `RESTORE_APPWRITE_PROJECT_ID`, `RESTORE_APPWRITE_API_KEY`, `RESTORE_APPWRITE_DATABASE_ID`, and `RESTORE_APPWRITE_BUCKET_ID` to a **staging** project and run without `--allow-production`.
7. **Obtain explicit owner authorization for production restore:** Present the dry-run verification result, target backup timestamp, and impact assessment to the project owner and obtain explicit approval.
8. **Production restore safeguards (`scripts/restore-appwrite.mjs`):**
   - The script **refuses** to restore when `RESTORE_APPWRITE_PROJECT_ID === NEXT_PUBLIC_APPWRITE_PROJECT_ID` unless **both** `--allow-production` and `--confirm-project-id=<NEXT_PUBLIC_APPWRITE_PROJECT_ID>` are explicitly supplied.
   - Files starting with `ref-` are always restored with `permissions = []` (strictly private); public media (`prd-`, `wrk-`, `igg-`) are restored with `[Permission.read(Role.any())]`.
   - Table rows are upserted via `tablesDB.upsertRow()` with system fields stripped.
9. **Post-restore verification:** Verify `/api/health/appwrite` returns `200 OK`, verify table row counts in Appwrite Console, verify private `ref-` files have empty permissions, and complete the checks in `reports/PHASE_5_7_3_ADMIN_VERIFICATION_CHECKLIST.md`.

---

## G. Vercel Deployment and Rollback

### 1. Identifying Current & Known-Good Deployments
1. Open **Vercel Dashboard → MotherWood Toys → Deployments**.
2. Locate the deployment marked **Production (Current)** and note its Commit SHA and Deployment URL.
3. Inspect **Build Logs** and **Runtime Logs** (filterable by `requestId` / `X-Request-ID`) to identify the failing commit or runtime regression.
4. Identify the most recent **known-good** Production deployment (e.g., verify baseline commit `ecd566a54e1a2e87104782a6e38b7d9886ae9b0a` or prior release `4e8cc0c11979ffc4c907ec7b8aaca7aa136e6b51` in `git log`).

### 2. Immediate Safe Rollback via Vercel UI (Requires Owner Approval)
1. In **Vercel Dashboard → Deployments**, locate the known-good deployment.
2. Open the deployment menu (`...`) → **Instant Rollback** (or **Promote to Production**).
3. Confirm the rollback targets `https://motherwood-toys.vercel.app`.

### 3. Git-Based Rollback (`git revert` — Requires Owner Approval)
> [!CAUTION]
> **NEVER** use `git push --force`, `git reset --hard` on shared `main`, or rewrite published Git history. Always use `git revert` to preserve auditability.

Recent `main` history (`git log -n 5 --oneline`):
- `ecd566a` — `fix: correct scheduled Appwrite backup workflow`
- `4e8cc0c` — `security: complete Phase 5.5 reliability and logging hardening`
- `14e7a1e` — `performance: optimize admin enquiry management`
- `e08d4e8` — `performance: complete Stage 5.3 database query optimization`
- `e0c593c` — `performance: implement Stage 5.2 public API caching`

To revert a bad commit cleanly on `main` (after owner approval):
```bash
git checkout main
git pull origin main
git revert <BAD_COMMIT_SHA>
npm run lint && npm run build
git push origin main
```

### 4. Post-Rollback Smoke Verification
1. `curl -i https://motherwood-toys.vercel.app/api/health/appwrite` → `200 OK` (`{"ok":true,"status":"connected"}`).
2. Verify public homepage, products, and workshops render without console/CSP errors.
3. Verify admin login, session persistence, and `X-Request-ID` response headers.

---

## H. Security Incident Response

| Scenario | Immediate Containment | Evidence Preservation | Recovery & Rotation (Owner-Controlled) |
|---|---|---|---|
| **Compromised Admin Account** | Revoke active sessions in Appwrite Console → Auth → Users; disable user (`status: false`) or remove `"admin"` label / email from `APPWRITE_ADMIN_EMAILS`. | Export Appwrite Auth audit logs and Vercel Runtime Logs (`requestId`, timestamps, source IP hashes). | Reset admin password, re-verify email, re-enable only after confirming no unauthorized data changes. |
| **Suspicious Access / Auth Failures** | Monitor `401`/`403`/`429` spikes and `auth.login.upstream_failed` in Vercel logs; confirm Upstash `admin_login` rate limit is active (`5 / 15 m`). | Preserve `X-Request-ID` log entries and Upstash metrics. | Review `APPWRITE_ADMIN_EMAILS` and Appwrite `"admin"` user list. |
| **Private `ref-` Reference Image Exposure** | Verify `motherwood_media` file permissions in Appwrite Console (`ref-*` must have `[]` permissions); check `/api/admin/enquiries/[id]/attachments/[fileId]` logs. | Capture affected `fileId`, `enquiryId`, and Vercel access logs (`requestId`). | Remove any unintended permissions on `ref-*` files; notify affected customer(s) per owner decision. |
| **Suspected Secret Leakage** | Identify which secret (`APPWRITE_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `GOOGLE_OAUTH_*`, `BACKUP_ENCRYPTION_KEY`) was exposed. | Record exposure vector, commit/log ID, and timeline without copying the secret itself. | Owner rotates compromised secret in Appwrite / Upstash / Google Cloud, updates Vercel Env Vars & GitHub Secrets, and triggers a fresh deployment/backup. *(Note: if rotating `BACKUP_ENCRYPTION_KEY`, retain old key securely in offline vault to decrypt historical backups or re-encrypt after a fresh backup succeeds.)* |
| **Rate-Limit Abuse** | Confirm Upstash Redis is healthy and `getTrustedClientIp` is resolving `x-vercel-forwarded-for`. | Record `policy` and `retryAfterSeconds` events from structured logs. | Adjust `RATE_LIMIT_POLICIES` in code only via tested PR if tighter limits are needed. |
| **Unexpected Database Record Changes** | Restrict compromised admin/API key immediately; compare current Appwrite rows against latest verified backup manifest via `--dry-run`. | Snapshot current database state (`backup-appwrite.mjs --out ./backups/incident-snapshot`) before restoring. | Restore clean state to staging first, then production only with explicit owner approval (Section F). |

---

## I. Post-Incident Checklist

- [ ] **Root Cause:** Technical root cause identified and documented.
- [ ] **Timeline:** Detection, containment, mitigation, and resolution timestamps (UTC / IST) recorded.
- [ ] **Customer Impact:** Affected users, enquiries, or workshops assessed (including any PII/attachment impact).
- [ ] **Data Integrity Verification:** Appwrite table counts and `motherwood_media` permissions (`ref-*` private) verified.
- [ ] **Recovery Validation:** `/api/health/appwrite`, Upstash rate limiting, and `reports/PHASE_5_7_3_ADMIN_VERIFICATION_CHECKLIST.md` passed.
- [ ] **Preventive Action:** Follow-up hardening tickets/tests created.
- [ ] **Owner Approval:** Incident closure signed off by project owner.
