# MotherWood Toys — Client Demonstration Guide

**Demo Environment:** Local production server (`http://localhost:3100`) or authorized Vercel deployment (`https://motherwood-toys.vercel.app`)
**Important:** Keep all 8 products **unpublished** during the demonstration unless the client explicitly signs off on individual product details.

---

## 1. Demonstration Sequence (12-Step Walkthrough)

1. **Brand Homepage (`/`)** — Show hero (`Little Hands. Big Imagination.`), brand story, trust indicators, institutional solutions, Instagram section, and footer.
2. **Mobile Experience (390px / 320px)** — Demonstrate zero horizontal overflow, mobile navigation drawer, horizontal category cards, and floating WhatsApp button.
3. **Product Discovery & Empty Catalogue Safety (`/#collection`)** — Show how the storefront cleanly displays `"Our handcrafted collection is currently being curated."` when `0` products are published, while still allowing PDF catalogue download.
4. **Admin Dashboard (`/admin`)** — Sign in via `/admin/login` and show live Appwrite overview counts (`8` draft products, `16` product images, `33` media files, `4` workshops).
5. **Product Management (`/admin/products`)** — Show all 8 imported products, `Draft` badges, `Review` badges on the 5 flagged SKUs, and status filters (`Draft`, `Published`, `Featured`, `Missing Information`, `Needs Review`).
6. **Admin Editor & Internal Warnings** — Open **Edit** on `Koala Swing` (`MW-KS001`) and show the **Unresolved Catalogue Review Warnings** box (`ageNote`, `specConflicts`) — emphasize these are admin-only and never visible publicly.
7. **Image Management (`/admin/products` → Images)** — Show the Primary (`displayOrder: 0`) and Gallery (`displayOrder: 1`) images, alt text, and dimensions.
8. **Secure Product Detail Preview (`/admin/products/[id]/preview`)** — Click **Preview** on `Koala Swing` to demonstrate the exact customer-facing layout, gallery, `Official Specifications`, and the `"Unpublished Draft Preview — Not Visible on Public Website"` banner (with internal notes redacted).
9. **WhatsApp Shopping Flow** — Hover/inspect the `Enquire on WhatsApp` CTA (and mobile sticky bar) to show the pre-filled message containing Product Name, SKU, Price, and Product URL (do not send a live message unless testing with the client's phone).
10. **Controlled Publishing Gate** — Click **Publish** on `Koala Swing` to show the **Confirm Product Publication** modal with its business review warnings, then click **Cancel** to keep it unpublished.
11. **Workshop Discovery (`/workshops` & `/workshops/[slug]`)** — Show the 4 public workshops, upcoming vs completed session states, batch capacities, pricing options, and open the `Register Now` modal (click `X` to close without submitting).
12. **Workshop Management (`/admin/workshops`)** — Show the admin workshop list, batch/pricing controls, and participant registration management view.

---

## 2. Working Features vs Demo / Unapproved Content

- **Production-Ready Working Features:**
  - Appwrite authentication & role-gated admin portal (`/admin/*`)
  - Full Product CRUD, image upload/ordering, secure draft preview, and individual publish/unpublish workflow
  - Public storefront, category filtering, empty/outage safety states, SEO (`/robots.txt`, `/sitemap.xml`), and WhatsApp enquiry URL generation
  - Workshop listing, detail pages, batch seat tracking, and registration workflow
- **Content Requiring Client Confirmation Before Launch:**
  - Unresolved age recommendations (`MW-KS001`, `MW-MS001`, `MW-BB001`, `MW-PC001`, `MW-HW001`)
  - Specification conflicts (`MW-KS001` wood species/dimensions, `MW-BB001` plank/brick thickness)
  - Final business WhatsApp number (`+91 87546 74344` default)
  - Final review of `/privacy-policy` and any shipping/terms requirements

---

## 3. Questions to Ask MotherWood Toys & Feedback Checklist

- [ ] Which of the 8 products are ready to be published first, and which should be marked **Featured**?
- [ ] What is the exact age recommendation (with units, e.g., `18+ months` or `3+ years`) for `MW-KS001`, `MW-MS001`, `MW-BB001`, `MW-PC001`, and `MW-HW001`?
- [ ] For **Koala Swing (`MW-KS001`)**: is the wood species **Malai Vembu** or **Pine**, and are the dimensions `45 × 30 × 2.5 cm` accurate?
- [ ] For **Balance Beam (`MW-BB001`)**: what are the exact height/thickness dimensions of the planks and bricks?
- [ ] Is `+91 87546 74344` the official WhatsApp number for customer enquiries?
- [ ] Are the 4 workshop listings, dates, venues, and prices accurate, and should any past workshops be archived?
- [ ] Are any edits needed to brand copy, `/privacy-policy`, or footer contact details before deploying?

