# MotherWood Toys: Phase 1.1 Final Verification Report

**Project:** MotherWood Toys
**Date:** 2026-11-28
**Verification Mode:** Read-only (no source files, dependencies, `.env.local`, credentials, Appwrite schemas, or production records were modified).

---

## 1. Executive Recommendation

**Recommendation:** **PASS WITH ACCEPTED RISKS**

- Core Phase 1 security hardening (HTTP security headers, CSP, `X-Powered-By` removal, `/api/health/appwrite` caching & error sanitization, `/api/admin/media` hardening, `src/lib/appwrite.js` env alignment, GitHub Actions SHA pinning, and encrypted Google Drive backup restore `--dry-run`) is **verified and passing**.
- Two non-critical items remain:
  1. **6 moderate transitive dependency advisories** (`glob` / `minimatch` under `googleapis` -> `gaxios` -> `rimraf`), which are unreachable in `gaxios/build/` and have no non-breaking fix without forcing a major `glob` upgrade.
  2. **`NEXT_PUBLIC_SITE_URL` is not yet configured in Vercel Production**, verified by inspecting live production HTML (`og:image` currently renders `http://localhost:3000/brand/logo.png`). Setting this in Vercel Production and deploying the Phase 1 changes requires manual dashboard/deployment action.

---

## 2. Remaining Findings & Severity

| ID | Finding | Severity | Status | Details |
|---|---|---|---|---|
| P1-02 | 6 moderate transitive vulnerabilities (`glob`, `minimatch`, `rimraf`, `gaxios`, `gcp-metadata`, `googleapis-common`) | **Low** (downgraded from Medium after reachability analysis) | **Accepted Risk (Monitor)** | Present in `npm audit --omit=dev` due to `googleapis@178.0.0` -> `gaxios@7.1.3` -> `rimraf@5.0.10` -> `glob@10.5.0` -> `minimatch@9.0.9`. `rimraf` is not imported in `gaxios/build/` and is not bundled into Next.js web routes. |
| P1-10 | `NEXT_PUBLIC_SITE_URL` missing in Vercel Production | **Low** | **Open (Manual Action Required)** | Live `https://motherwood-toys.vercel.app/` HTML currently emits `<meta property="og:image" content="http://localhost:3000/brand/logo.png">`. Must be set in Vercel Production Environment Variables. |

---

## 3. Task 1: Dependency Vulnerability Investigation

### `npm audit --json` & `npm audit --omit=dev` Summary
Both `npm audit --json` and `npm audit --omit=dev` report the exact same **6 moderate** advisories (0 critical, 0 high, 0 low):

| Package | Vulnerable Range | Advisory | Dependency Path |
|---|---|---|---|
| `glob` | `9.0.0 - 14.0.1` | `GHSA-3g3m-2fjr-6pw4` (AbortSignal cancellation bypass allows post-timeout filesystem traversal) | `googleapis` -> `googleapis-common` / `gcp-metadata` -> `gaxios@7.1.3` -> `rimraf@5.0.10` -> `glob@10.5.0` |
| `minimatch` | `7.0.0 - 11.0.0` | `GHSA-g3hv-75wg-m249` (ReDoS via globparts amplification) | `glob@10.5.0` -> `minimatch@9.0.9` |
| `rimraf` | `4.2.0 - 6.1.3` | Transitive via `glob` | `gaxios@7.1.3` -> `rimraf@5.0.10` |
| `gaxios` | `7.1.3` | Transitive via `rimraf` | `gcp-metadata` / `googleapis-common` -> `gaxios@7.1.3` |
| `gcp-metadata` | `8.1.3 - 8.1.4` | Transitive via `gaxios` | `googleapis` -> `googleapis-common` -> `gcp-metadata` |
| `googleapis-common` | `8.0.2-rc.0 - 9.0.1` | Transitive via `gaxios` | `googleapis@178.0.0` -> `googleapis-common` |

### Reachability & Upgrade Assessment
- **Reachability from backup scripts:** Inspected `node_modules/googleapis-common/node_modules/gaxios/build/` and `node_modules/gcp-metadata/node_modules/gaxios/build/`. While `gaxios@7.1.3` declares `"rimraf": "^5.0.1"` in `package.json`, `rimraf` is **not imported or called** in `gaxios/build/`. Neither `scripts/backup-appwrite.mjs` nor `scripts/restore-appwrite.mjs` invokes `rimraf`, `glob`, or `minimatch`.
- **Safe update availability:** `npm audit fix` (non-forcing) cannot upgrade `glob@10.5.0` because `rimraf@5.0.10` constrains `glob@^10.3.7` while the patched `glob` release is `>=14.0.2` (a major breaking jump). No safe non-breaking update is currently available; monitor upstream `googleapis` / `gaxios` releases.

---

## 4. Task 2: CSP Compatibility Verification

Tested against a local production build (`npx next start -p 3099`) using a live Chrome browser via the `browser` subagent:

| Route | HTTP Status | CSP Violations | JS Console Errors | Network / Image Requests |
|---|---|---|---|---|
| `/` | `200 OK` | **None** | **None** | 37/37 requests `200 OK` (logo & all product `/_next/image` assets loaded) |
| `/products/koala-swing` | `200 OK` | **None** | **None** | 27/27 requests `200 OK` (including Appwrite-backed product image via `/_next/image`) |
| `/privacy-policy` | `200 OK` | **None** | **None** | 21/21 requests `200 OK` |
| `/admin/login` | `200 OK` | **None** | Expected `401` on unauthenticated `/api/admin/auth/session` check | 28/29 requests `200 OK`; `/api/admin/auth/session` `401` (expected) |

### External Resource Coverage
- **Appwrite API & Storage:** Covered by `connect-src` and `img-src` (`https://sgp.cloud.appwrite.io`, `https://cloud.appwrite.io`).
- **Google Fonts:** Self-hosted at build time by `next/font/google` (`font-src 'self' data:`).
- **WhatsApp & Instagram:** Outbound `<a href>` links (`https://wa.me/...`, `https://www.instagram.com/...`); not blocked by CSP.
- **Private Enquiry Attachments & Admin Media Previews:** Served from same-origin `/api/admin/enquiries/[id]/attachments/[fileId]` and `/api/admin/media/[fileId]` (`img-src 'self' data: blob:`). *Note: Authenticated admin dashboard routes beyond `/admin/login` were not interactively logged into during this read-only verification.*

---

## 5. Task 3: Google Drive Backup Restore Dry-Run

Executed read-only against the latest daily encrypted backup on Google Drive (`motherwood-backup-2026-11-27.enc`, Drive file ID `17IukKmPoPNKI48VrEyBt9D2VqZfhrT14`, `123310` bytes):

- **Command:** `node --env-file=.env.local scripts/restore-appwrite.mjs --drive-file-id=17IukKmPoPNKI48VrEyBt9D2VqZfhrT14 --dry-run`
- **Result:** `verified: true` (`mode: "dry-run"`)
- **Envelope SHA-256:** `65dc2df8a708ca404be417f5f6b99904c47bcfeb1e765675203fd7da9916b7f4`
- **AES-256-GCM Decryption & Manifest Check:** Passed
- **All 8 Tables Verified:**
  - `products`: 1
  - `product_images`: 1
  - `enquiries`: 0
  - `workshops`: 0
  - `workshop_registrations`: 0
  - `instagram_posts`: 0
  - `site_settings`: 0
  - `enquiry_notes`: 0
- **Media Files Verified:** `fileCount: 1` (SHA-256 and private `ref-` permission check passed).
- **Database/Drive Mutations:** None.

---

## 6. Task 4: Production Configuration Review

- Inspected live production HTML at `https://motherwood-toys.vercel.app/`:
  - `og:image` resolved to `http://localhost:3000/brand/logo.png` (the fallback in `src/app/layout.js` when `NEXT_PUBLIC_SITE_URL` is unset).
  - **Conclusion:** `NEXT_PUBLIC_SITE_URL` is **not configured** in Vercel Production Environment Variables (Vercel dashboard itself is not directly accessible from this workspace, so this was confirmed via live HTML metadata).

---

## 7. Outstanding Manual Actions

1. **Vercel Production Environment Variable:** Set `NEXT_PUBLIC_SITE_URL=https://motherwood-toys.vercel.app` in Vercel Project Settings -> Environment Variables (Production).
2. **Deploy Phase 1 Changes:** Commit and deploy the Phase 1 remediation changes to Vercel so the hardened security headers, CSP, `poweredByHeader: false`, and `/api/health/appwrite` caching take effect in production.
3. **GitHub Secrets Verification:** Confirm all 10 secrets in `.github/workflows/backup-appwrite.yml` are populated in GitHub Repository Settings before enabling the daily cron schedule.

**Phase 1.1 Final Verification is complete. Stopping here for your review before Phase 2.**
