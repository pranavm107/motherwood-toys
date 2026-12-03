# MotherWood Toys — Client Handover Guide

**Production Demo:** `https://motherwood-toys.vercel.app`
**Admin Portal:** `https://motherwood-toys.vercel.app/admin`
**Support Model:** Appwrite Cloud (Database, Auth, Storage) + Next.js 16 on Vercel + WhatsApp Shopping

---

## 1. Website Overview

MotherWood Toys is a mobile-first wooden toy and woodworking workshop showcase built around a direct **WhatsApp shopping** conversion flow:

1. **Public Storefront (`/`)**
   - Brand hero (`Little Hands. Big Imagination.`), category showcase, official catalogue grid (`#collection`), custom creations enquiry section (`#custom-creations`), institutional play spaces (`#institutions`), workshops preview (`#workshops`), founder story (`#founder-story`), Instagram discovery, and floating WhatsApp CTA.
   - When `0` products are published, the storefront displays a curated `"Our handcrafted collection is currently being curated."` message and never exposes draft products.
2. **Product Detail Pages (`/products/[slug]`)**
   - Displays multi-photo gallery, SKU, category, age badge (only when populated), price, full description, verified `Official Specifications`, WhatsApp enquiry CTA (pre-filled with product name, SKU, price, and page URL), callback request modal, official PDF catalogue download, and related published products.
   - Mobile visitors also see a bottom sticky WhatsApp bar.
   - Unpublished products return `404` publicly.
3. **Workshops (`/workshops` and `/workshops/[slug]`)**
   - Lists upcoming and past woodworking sessions with batch capacities, early-bird/standard pricing packages, and an interactive registration modal.

---

## 2. Admin Login Instructions

1. Visit `/admin/login`.
2. Sign in with your authorized MotherWood Toys administrator Appwrite account (must be active, verified, and listed in `APPWRITE_ADMIN_EMAILS` or have the `admin` label).
3. Unauthenticated requests to `/admin` or `/admin/*` automatically redirect to `/admin/login`.
4. To sign out, click **Logout** in the admin sidebar.

---

## 3. Product Management (`/admin/products`)

1. **Review & Filter Products**
   - Filter by **All Products**, **Draft**, **Published**, **Featured**, **Missing Information**, or **Needs Review**.
   - Products with unresolved business notes display a **Review** badge (`MW-KS001`, `MW-MS001`, `MW-BB001`, `MW-PC001`, `MW-HW001`).
2. **Edit Product Details**
   - Click **Edit** on any product row/card to update Name, SKU (`productcode`), URL Slug, Category, Price, Currency, Short Description (up to 300 chars), Full Description (up to 600 chars), Material, Dimensions, Age Recommendation, Weight Capacity, Included Items, Finish, Suitable For, Specifications (`specs` JSON), Display Order (`0`+), Featured toggle, and internal-only Admin Notes (`ageNote`, `specConflicts`).
   - Internal fields (`ageNote`, `specConflicts`) are **never** shown on the public website or public preview.
3. **Create a Product**
   - Click **+ Add Product** to create a new draft (`published: false` by default).

---

## 4. Product Image Management (`/admin/products` → **Images**)

1. Click **Images** on a product row to open the Product Image Manager.
2. **Upload Images**: Upload JPG/PNG/WebP product photos (stored in Appwrite Storage bucket `motherwood_media` with `prd-` IDs).
3. **Set Primary vs Gallery**:
   - Every product must have **at least 1 Primary image** (`imageType: "primary"`, `displayOrder: 0`) before it can be published.
   - Additional photos use `imageType: "gallery"` with `displayOrder: 1, 2, ...`.
4. **Edit Alt Text & Order**: Update accessible `altText`, `displayOrder`, `width`, and `height` without re-uploading the file.

---

## 5. Workshop Management (`/admin/workshops`)

1. Navigate to **Workshops** in the admin sidebar.
2. Create or edit workshops (`/admin/workshops/new` or `/admin/workshops/[id]`), manage session batches/dates/seat capacities, pricing packages (including early-bird deadlines), and upload workshop images.
3. View and manage participant registrations per workshop, including status updates and direct WhatsApp follow-up links.

---

## 6. Enquiry Handling (`/admin/enquiries`)

1. Customer callback requests and custom creation enquiries submitted via the website appear under **Enquiries**.
2. Review customer contact details, enquiry type (`PRODUCT`, `CUSTOM`, `INSTITUTIONAL`), and reference attachments.
3. Add internal admin notes or click the **WhatsApp Follow-Up** action to open a pre-filled WhatsApp chat with the customer (never includes internal admin notes).

---

## 7. Controlled Publishing Workflow

1. **Preview First**: Click **Preview** on any draft product to open `/admin/products/[id]/preview`. This renders the exact public product layout with an `"Unpublished Draft Preview — Not Visible on Public Website"` banner and redacts `ageNote` and `specConflicts`.
2. **Resolve Warnings**: Review any **Unresolved Catalogue Review Warnings** in the editor and update age/material/dimensions once confirmed by the business.
3. **Publish Individually**: Click **Publish** on a product row to open the **Confirm Product Publication** modal:
   - **Technical blockers** (missing name, SKU, slug, category, price, description, short description, or primary image) automatically block publishing until fixed.
   - **Business warnings** (such as unresolved age or specification conflicts) are displayed for explicit confirmation before publishing.
   - Publishing a product never automatically marks it **Featured**; toggle **Featured** separately if you want it highlighted at the top of the collection.
4. **Unpublish**: Click **Unpublish** at any time to revert a product back to `Draft` and immediately remove it from public pages and `/sitemap.xml`.

---

## 8. Basic Troubleshooting

| Symptom | Likely Cause | Action |
| --- | --- | --- |
| Redirected to `/admin/login` | Admin session expired or not logged in | Sign in again at `/admin/login`. |
| Publish button shows error | Missing required field or no Primary image | Open **Edit** or **Images**, fix the listed technical blocker, and retry. |
| Product not appearing on `/` after publishing | Browser or edge cache (~1 min) | Wait a few seconds and hard-refresh; admin `PATCH` automatically revalidates the `products` cache tag. |
| WhatsApp link opens wrong number | `NEXT_PUBLIC_WHATSAPP_NUMBER` not updated | Confirm the official business number and update the Vercel environment variable before launch. |

