# MotherWood Toys: Phase 4 Database Permission Audit

**Project:** MotherWood Toys
**Audit Date:** 2026-11-28
**Scope:** Read-only audit of all 8 Appwrite tables (`motherwood_database`) and direct Appwrite REST API access controls.

---

## 1. API Key Scope & Least-Privilege Assessment

- **Server Key (`APPWRITE_API_KEY`):** Confirmed via read-only `TablesDB.getTable` and `TablesDB.listIndexes` checks (`401 missing scopes (["tables.read","collections.read"])`) that `APPWRITE_API_KEY` does **not** hold schema-admin scopes (`tables.read`, `collections.read`, `buckets.read`). It is scoped to row/file operations only, which is strong least-privilege practice.
- **Note on Table Metadata Visibility:** Because `APPWRITE_API_KEY` lacks `tables.read`, exact Appwrite Console permission strings per table could not be dumped via SDK; instead, effective unauthenticated access was verified directly against the Appwrite REST API.

---

## 2. Direct Unauthenticated Appwrite REST API Results

Tested `GET ${NEXT_PUBLIC_APPWRITE_ENDPOINT}/tablesdb/${APPWRITE_DATABASE_ID}/tables/${tableId}/rows` with `X-Appwrite-Project` only (no API key, no session cookie):

| Table | Direct Unauth `GET` | Enforced By | Public Read via Next.js API | Admin CRUD via Next.js API |
|---|---|---|---|---|
| `products` | `401 user_unauthorized` | Appwrite + Next.js | Published only (`published=true`) | `requireAdmin()` |
| `product_images` | `401 user_unauthorized` | Appwrite + Next.js | Published product images only | `requireAdmin()` + parent `productId` IDOR check |
| `enquiries` | `401 user_unauthorized` | Appwrite + Next.js | **None** (write-only `POST /api/enquiries`) | `requireAdmin()` |
| `workshops` | `401 user_unauthorized` | Appwrite + Next.js | Published only (`published=true`) | `requireAdmin()` |
| `workshop_registrations` | `401 user_unauthorized` | Appwrite + Next.js | **None** (write-only `POST /api/workshops/[id]/registrations`) | `requireAdmin()` + `workshopId` check |
| `instagram_posts` | `401 user_unauthorized` | Appwrite + Next.js | Published only (`published=true`) | `requireAdmin()` |
| `site_settings` | `401 user_unauthorized` | Appwrite + Next.js | Public keys only (`SETTINGS_DEFINITIONS.public`) | `requireAdmin()` |
| `enquiry_notes` | `401 user_unauthorized` | Appwrite + Next.js | **None** | `requireAdmin()` + `enquiryId` check |

---

## 3. Private Customer Data & Authorization Assessment

- **Zero Direct Public DB Exposure:** All 8 tables return `401 user_unauthorized` to unauthenticated Appwrite REST queries. Neither customer PII (`enquiries`, `workshop_registrations`), internal notes (`enquiry_notes`), nor draft products/workshops (`published=false`) can be read directly from Appwrite.
- **Application-Layer Enforcement:** Public routes filter strictly on `published: true` (`products`, `workshops`, `instagram_posts`) or `public: true` (`site_settings`). All admin endpoints enforce `requireAdmin()` and parent-child ownership checks (`enquiryId`, `workshopId`, `productId`).

