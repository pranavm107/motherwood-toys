# MotherWood Toys — Phase 5 Stage 5.5.1: Retry & Idempotency Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – Read-Only Audit

---

## 1. External Operation Inventory & Classification

| Operation | Location | Classification | Retryable? | Current Protection |
| --- | --- | --- | --- | --- |
| Public product/workshop/instagram/settings reads | `cachedPublic.js`, `cachedSettings.js` | **Safe read** | Yes (caller/ISR) | `throwOnError: true` prevents caching failures |
| Admin list/get reads | `enquiries.js`, `workshops.js`, `products.js`, `instagram.js` | **Safe read** | Yes (bounded) | `requireAdmin()` + bounded pagination |
| Appwrite health ping | `api/health/appwrite/route.js` | **Safe read** | No (cached 5s/15s) | In-memory TTL cache |
| Admin session verification (`Account.get()`) | `adminAuth.js` | **Safe read** | No (single check) | Rejects disabled/non-admin users |
| Admin login (`POST /account/sessions/email`) | `admin/auth/login/route.js` | **Non-idempotent write** | **No auto-retry** | `admin_login` rate limit + `submitting` UI lock |
| Public enquiry creation + file upload | `enquiries.js`, `api/enquiries/route.js` | **Non-idempotent write** | **No auto-retry** | 60s Redis dedupe + best-effort orphan file cleanup (`storage.js:206`) |
| Workshop registration & seat reservation | `workshops.js`, `registrations/route.js` | **Transactional operation** | **Safe only with `idempotencyKey`** | Atomic `TablesDB` transaction + deterministic `rowId` from `idempotencyKey` |
| Admin create/update/delete (products, workshops, notes, settings) | `src/app/api/admin/**` | **Idempotent / Non-idempotent write** | **No auto-retry** | CSRF + `requireAdmin()` + `revalidateTag()` |
| Google Drive folder lookup / metadata / download | `googleDrive.mjs` | **Safe read / Idempotent** | Yes (bounded 3x) | `withRetry()` + SHA-256/MD5/size verification |
| Google Drive encrypted archive upload | `googleDrive.mjs` | **Idempotent write** (via `skipIfExists` / verified replace) | Yes (3x, fresh stream) | Verifies checksum before deleting old file |
| Database & storage restore | `scripts/restore-appwrite.mjs` | **Irreversible / Mutating** | **NEVER auto-retry** | `--dry-run`, `--allow-production`, `--confirm-project-id`, checksum check |

---

## 2. Retry Safety Assessment

- **Strengths:** Neither `createPublicEnquiry` nor `createPublicWorkshopRegistration` nor `restore-appwrite.mjs` performs blind automatic retries. Workshop registration already implements atomic transactions (`seatsBooked`) and deterministic `idempotencyKey` replay protection.
- **Finding P5-12 (Informational):** Ensure future Stage 5.5 timeout wrappers are applied **strictly to safe reads** and never wrap non-idempotent writes in automatic retry loops.

