# Production Release Report — 2026-11-30

**Project:** MotherWood Toys  
**Release Date:** 2026-11-30  
**Git Branch:** `main`  
**Commit SHA:** `32eb1bad4ab602d41773c428455f1a51123ae6fc` (`32eb1ba`)  
**Commit Message:** `feat: complete workshop management and public registration experience`  
**GitHub Remote:** `https://github.com/pranavm107/motherwood-toys.git` (`origin/main`)  
**Vercel Production URL:** `https://motherwood-toys.vercel.app`  
**Vercel Deployment:** `https://vercel.com/pranav-agneesh-ms-projects/motherwood-toys/HFJcxMYRMeueoneANs9c78SQzs91` (`state: "success"`)  
**Production Appwrite:** Project `6b085df30022d4a6755e` / Database `motherwood_database`  

---

## 1. Release Summary

All W2/W3/W4 workshop backend, admin UI, public workshop listing/detail pages, registration modal batch/pricing integration, admin login redirect & session navigation fixes, backup table registry updates, and security/reliability hardening were verified, committed, pushed to GitHub (`main`), and automatically deployed to Vercel Production.

---

## 2. Git Commit & Security Exclusions

- **Files Committed:** `287` files (`33,650` insertions, `1,941` deletions), including:
  - Workshop backend (`src/lib/appwrite/workshops.js`, `workshopValidation.js`, `/api/workshops/*`, `/api/admin/workshops/*`)
  - W4 Admin Workshop UI (`src/app/admin/workshops/*`, `src/components/admin/workshops/*`, `AdminWorkshopsClient.js`)
  - Public workshop pages (`src/app/workshops/page.js`, `src/app/workshops/[slug]/page.js`, `PublicWorkshopsList.js`, `WorkshopRegistrationModal.js`, `WorkshopRegisterButton.js`)
  - Admin auth & login redirect fixes (`src/app/admin/layout.js`, `src/components/AdminLoginClient.js`, `src/components/AdminShell.js`, `src/proxy.js`, `adminAuth.js`, `adminLogin.js`, `adminLogout.js`)
  - Backup registry update (`src/lib/backup/tableRegistry.mjs` — expanded from 8 to all 11 Production tables by adding `workshop_batches`, `workshop_pricing_options`, `workshop_images`)
  - Security, reliability, and workshop test suites (`tests/*`) and documentation (`reports/*`)
- **Security Exclusions Verified:**
  - `.env.local`, `.env.staging-restore`, `.vercel/`, `node_modules/`, `.next/`, `/backups/`, `*.enc`, and `*.manifest.json` remain excluded via `.gitignore` and were **not** staged or committed.
  - No API keys, tokens, passwords, or customer registration records were committed.

---

## 3. Pre-Release Verification Results

- **Automated Tests:** **59 / 59 passed** (`0` failed) across:
  - `tests/phase-w3-workshops.test.mjs`
  - `tests/phase-w4-admin-ui.test.mjs`
  - `tests/phase5-5-login-resilience.test.mjs`
  - `tests/phase8-1-batch-a-security.test.mjs`
  - `tests/phase8-1-batch-b-security.test.mjs`
  - `tests/phase5-7-1-backup-recovery.test.mjs`
  - `tests/phase5-7-1-drive-backup-verify.test.mjs`
  - `tests/phase8-2-batch-d-backup-reliability.test.mjs`
  - `tests/phase8-2-batch-d1-backup-hardening.test.mjs`
  - `tests/phase8-2-batch-d2-final-backup-reliability.test.mjs`
- **ESLint (`npm run lint`):** **0 errors** (12 pre-existing warnings in `load-tests/`, `AdminWorkshopsClient.js`, and `WorkshopImagesManager.js`).
- **Production Build (`npm run build`):** **Exited with code 0** — all 42/42 routes compiled and built cleanly.

---

## 4. Vercel Production Deployment & Live Route Verification

Vercel GitHub integration automatically built and deployed commit `32eb1bad4ab602d41773c428455f1a51123ae6fc` to Production (`Deployment has completed`, `state: "success"`).

Live read-only verification against `https://motherwood-toys.vercel.app`:

| Route | HTTP Status | Verification Result |
| --- | ---: | --- |
| `/` | `200` | Homepage, Product Collection (`koala-swing`), Custom Creations, Institutions, and Workshop cards (`/workshops/make-childhood-more-meaningful`) rendered |
| `/products/koala-swing` | `200` | Product detail page rendered |
| `/workshops` | `200` | Public Workshops listing (`Hands-On Woodworking Workshops`) rendered |
| `/workshops/make-childhood-more-meaningful` | `200` | Displays title, `Morning` & `Afternoon` batches, `One child with one seated parent` (`₹599`), and `Register Now` button |
| `/workshops/hands-on-carpentry-workshop-tiruppur` | `200` | Displays legacy workshop with `Workshop Ended` state |
| `/admin/login` | `200` | Displays `Administrator Access` login page |
| `/admin` (unauthenticated) | `307` | Redirects to `/admin/login` |
| `/admin/workshops` (unauthenticated) | `307` | Redirects to `/admin/login` |
| `/api/health/appwrite` | `200` | Production Appwrite health check healthy |
| `/api/workshops` | `200` | Public workshops API returns live Production workshops |

---

## 5. Appwrite Security Hygiene & Known Notes

1. **Appwrite API Key Scopes:** Temporary schema write scopes (`tables.write`, `collections.write`, `columns.write`, `attributes.write`, `indexes.write`) were granted to `APPWRITE_API_KEY` during the Production schema migration. Because API key scopes cannot be modified via the Server SDK key itself, revoke those temporary schema write scopes from `APPWRITE_API_KEY` in the Appwrite Cloud Console (`6b085df30022d4a6755e` → Overview → Integrations → API Keys) while keeping runtime data/storage scopes intact.
2. **Vercel CLI / Logs:** Vercel CLI is not installed locally; deployment completion was verified via GitHub commit status (`Vercel` / `HFJcxMYRMeueoneANs9c78SQzs91`) and live HTTP route verification.
3. **Production Data Integrity:** **No production Appwrite customer data, workshop records, registrations, or Storage files were modified, created, or deleted during this release.**

