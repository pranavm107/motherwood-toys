# MotherWood Toys — Business Confirmations Required Before Product Import

**Date:** 2026-12-01  
**Phase:** Phase 4A — Pre-Import Data Validation  
**Action Required:** Please review and confirm the items below before Phase 4B import execution. No values have been guessed or auto-selected.

---

## 1. Age Recommendation Conflicts (4 Products — Blocking for These SKUs)

Four products have conflicting age values between the original catalogue (`src/data/products.js` / PDF catalogue badges) and the extracted CSV (`reports/PRODUCT_DATA/product-mock-data-extraction.csv`).

| SKU | Product Name | Original Catalogue (`products.js` & `specs`) | Extracted CSV (`age_display_label`) | Description Age Text | Catalogue Note (`ageNote`) | Status | Decision Needed |
|---|---|---|---|---|---|---|---|
| `MW-KS001` | Koala Swing | `18+` | `4+` | None | Catalogue badge states `'18+'` (units not specified; likely 18+ months) | `BUSINESS_CONFIRMATION_REQUIRED` | Confirm final age label (e.g. `18+ m`, `4+ y`, etc.) |
| `MW-MS001` | Montessori Inspired Swing | `18+` | `4+` | None | Catalogue badge states `'18+'` (units not specified; likely 18+ months) | `BUSINESS_CONFIRMATION_REQUIRED` | Confirm final age label (e.g. `18+ m`, `4+ y`, etc.) |
| `MW-BB001` | Balance Beam | `18+` | `4` | None | Catalogue badge states `'18+'` (units not specified; likely 18+ months) | `BUSINESS_CONFIRMATION_REQUIRED` | Confirm final age label (e.g. `18+ m`, `4+ y`, etc.) |
| `MW-PC001` | Motherwood Cubes & Planks | `12+` | `6+` | None | Catalogue badge states `'12+'` (units not specified; likely 12+ months) | `BUSINESS_CONFIRMATION_REQUIRED` | Confirm final age label (e.g. `12+ m`, `6+ y`, etc.) |

> **Note:** Once confirmed, both `ageRecommendation` and the `"Age Recommendation"` row inside `specs` should be updated to match consistently.

### Optional Age Confirmation (No Conflict)
- **`MW-HW001` (Hot Wheels Display Case):** Both `products.js` (`null`) and CSV (`""`) have no age badge, while `description` says *"collectors of all ages"* and `specs` says `"Not specified in catalogue (description: collectors of all ages)"`. Confirm whether to keep `ageRecommendation` empty (`null`) or set a display badge such as `"All ages"`.

---

## 2. Catalogue Specification Conflicts (`specConflicts` — Non-Blocking, Review Recommended)

These inconsistencies exist in the official catalogue (`src/data/products.js` `specConflicts`) and are preserved verbatim for internal review:

| SKU | Product Name | Issue Noted in Catalogue |
|---|---|---|
| `MW-KS001` | Koala Swing | 1. **Material conflict:** Description states `"solid Malai Vembu wood"` while specification list states `"pine wood"`.<br>2. **Dimensions check:** `"45 × 30 × 2.5 cm (18 × 12 × 1 in)"` matches the Montessori Inspired Swing seat board and may need confirmation for this trapeze bar swing. |
| `MW-BB001` | Balance Beam | Full L × B × H measurements for **Plank thickness** and **Brick length/height** are not listed in the catalogue (currently `"Plank: 60 × 9.5 cm; Brick: 20 cm Width (L × B × H in cm)"`). |

---

## 3. Existing Staging Record Reconciliation (`MW-KS001`)

In the **Staging** environment (`motherwood-toys-staging` / `motherwood-database-staging`), a pre-existing Koala Swing record is already present:
- **Product Row:** `$id: 6b0987a30031aca9fd97` (`Name: "Koala Swing"`, `slug: "koala-swing"`, `productcode: "MW-KS001"`, `published: true`, `featured: true`, truncated `description` at `255` chars).
- **Linked Image Row:** `$id: 6b09881d003b4891f18a` → Storage file `prd-6ae12841ff62912172e90f98` (`product-koala-swing.webp`).

**Decision Needed for Staging:** Confirm whether Phase 4B staging import should **update/reconcile** `6b0987a30031aca9fd97` in place (with full 481-char description, `specs`, and original `.jpg` assets) or **skip** `MW-KS001` in staging.

---

## 4. Production Orphaned Image Record (Informational / Pre-Import Cleanup Decision)

In **Production** (`6b085df30022d4a6755e` / `motherwood_database`):
- `products` has `0` rows, while `product_images` has `1` orphaned row (`$id: 6b09881d003b4891f18a`, `productId: 6b0987a30031aca9fd97`, `fileId: prd-6ae12841ff62912172e90f98` in `motherwood_media`).
- It will **not** collide with new imports (unique index is on `fileId`, and Phase 4B will upload the original `.jpg` files with new `prd-*` IDs), but confirm whether you want this orphaned row and file cleaned up separately.

