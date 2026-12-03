# MotherWood Toys — Client Approval Checklist

All items below require explicit review and written sign-off from **MotherWood Toys** before public product launch.
*Note: Unconfirmed/demo items must not be treated as approved.*

---

## 1. Product Catalogue Business Verification (All 8 Products)

All 8 products are currently stored in Production Appwrite as **`published = false`** and **`featured = false`**, each with **1 Primary image (`displayOrder: 0`)** and **1 Gallery image (`displayOrder: 1`)** with dimensions and alt text populated.

| SKU | Product Name | Price (INR) | Material (Current) | Dimensions (Current) | Age (Current) | Weight Capacity | Included Items | Unresolved Flags / Action Required |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `MW-KS001` | **Koala Swing** | ₹490 | `pine wood (spec list) / solid Malai Vembu wood (description)` | `45 × 30 × 2.5 cm (18 × 12 × 1 in)` | *(Empty)* | Up to 20 kg | Premium ceiling hook & strong cotton rope | **FLAGGED:** Confirm exact wood species (Malai Vembu vs Pine), confirm dimensions (45×30×2.5 cm), and confirm age recommendation (`ageNote`: badge states `18+` without units). |
| `MW-MS001` | **Montessori Inspired Swing** | ₹1,450 | Solid Malai Vembu Wood | `45 × 30 × 2.5 cm (18 × 12 × 1 in); Rope height: 5.5 feet` | *(Empty)* | Up to 30 kg | Premium ceiling hook & strong cotton rope | **FLAGGED:** Confirm age recommendation (`ageNote`: badge states `18+` without units) and verify 1 spec conflict note. |
| `MW-PG001` | **Play Gym** | ₹2,400 | Handcrafted wood (species not specified) | `24 × 24 × 18 inches` | `3+ m` | *(Empty)* | Foldable A-frame structure; high-contrast hanging toys and natural wooden teethers | Confirm wood species if desired, verify price & description. |
| `MW-BB001` | **Balance Beam** | ₹6,950 | Solid Malai Vembu wood | `Plank: 60 × 9.5 cm; Brick: 20 cm Width (L × B × H in cm)` | *(Empty)* | Supports up to 60 kg | 8 Planks & 8 Bricks | **FLAGGED:** Confirm age recommendation (`18+` units) and complete missing thickness/height dimensions (2 spec conflicts). |
| `MW-PC001` | **Motherwood Cubes & Planks** | ₹899 | High-quality, non-toxic wood | `Plank: 12 × 1.75 × 0.75 in; Cube: 1.5 × 1.5 × 1.5 in` | *(Empty)* | *(Empty)* | 20 Cubes & 8 Planks | **FLAGGED:** Confirm age recommendation (`12+` units; 1 spec conflict). |
| `MW-DS001` | **Motherwood Disc Swing** | ₹890 | Solid Malai Vembu wood | `11.5-inch Diameter` | `3y` | *(Empty)* | Strong cotton rope | Confirm weight capacity (optional) and approve for publication. |
| `MW-HW001` | **Hot Wheels Display Case** | ₹2,340 | Solid wood | `60 × 36 × 4 cm` | *(Empty)* | *(Empty)* | 36 Compartments (10 × 6 cm each) | **FLAGGED:** Confirm whether age recommendation should remain intentionally empty (collectors of all ages) or specify `3+ years`. |
| `MW-DH001` | **Doll House** | ₹7,600 | Handcrafted wood (species not specified) | `4 × 4 ft` | `2+ y` | *(Empty)* | *(Empty)* | Confirm wood species, included accessories (if any), and approve for publication. |

---

## 2. Brand Assets & Content Approvals

- [ ] **Official Logo** (`/brand/logo.png`) — confirm final resolution and usage.
- [ ] **Brand Colours & Typography** (`#F8F5EF` warm cream, `#35251D` wood brown, `#405B45` forest green, DM Serif Display & DM Sans) — approve visual identity.
- [ ] **Product Images** (16 uploaded product photos in Appwrite Storage `motherwood_media`) — confirm each primary & gallery image accurately represents the finished product.
- [ ] **Product Descriptions & Prices** — approve all 8 descriptions and listed INR prices (`₹490` to `₹7,600`).
- [ ] **Workshop Descriptions & Schedules** (4 workshops in Appwrite) — verify dates, seat limits, venue details, and pricing packages (`₹599`–`₹999`).
- [ ] **Instagram & Social Links** (`@motherwood_toys` / `https://www.instagram.com/motherwood_toys/`) — confirm handle and featured community posts.

---

## 3. WhatsApp & Contact Configuration Approvals

- [ ] **Business WhatsApp Number** — currently configured default in code is `+91 87546 74344` (`918754674344`). MotherWood Toys must **explicitly confirm** this is the official live business WhatsApp number (or provide the final number to set in `NEXT_PUBLIC_WHATSAPP_NUMBER` on Vercel).
- [ ] **Contact Information & Location** — confirm public studio city/address, email, and business hours shown in footer/contact sections.

---

## 4. Legal Policies & Commercial Terms

- [ ] **Privacy Policy** (`/privacy-policy`) — review and approve legal text for enquiry/workshop data collection.
- [ ] **Terms & Conditions** — confirm whether a dedicated `/terms` page is required before public launch.
- [ ] **Shipping, Delivery & Return Policy** — confirm lead times, shipping regions/charges, and return/damage policy to communicate via WhatsApp or a dedicated policy page.

---

## 5. Domain & Deployment Authorization

- [ ] **Production Domain** (`https://motherwood-toys.vercel.app` or custom domain if applicable) — confirm final launch URL (`NEXT_PUBLIC_SITE_URL`).
- [ ] **Authorized Publish Sign-off** — designate which products should be marked **Published** (and optionally **Featured**) after resolving the flagged items above.

