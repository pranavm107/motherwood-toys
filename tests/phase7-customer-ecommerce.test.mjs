import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  listPublishedProducts,
  mapAppwriteProductToDto,
} from "../src/lib/appwrite/products.js";
import {
  filterShowcaseProducts,
  mergeProductWithCatalogueFallback,
  resolvePublicCatalogueState,
  resolvePublicProductDetailState,
} from "../src/lib/productPresentation.js";
import {
  getProductEnquiryUrl,
  getWhatsAppUrl,
} from "../src/lib/whatsapp.js";
import { buildSitemapEntries } from "../src/lib/seo.js";
import robots from "../src/app/robots.js";
import { PRODUCTS } from "../src/data/products.js";

test("1. Homepage empty catalogue & unavailable catalogue states never leak mock products in production", async () => {
  const emptyState = await resolvePublicCatalogueState({
    fetchProducts: async () => [],
    fallbackProducts: PRODUCTS,
    env: { NODE_ENV: "production" },
  });
  assert.equal(emptyState.status, "empty");
  assert.deepEqual(emptyState.products, []);
  assert.equal(emptyState.isFallback, false);

  const timeoutState = await resolvePublicCatalogueState({
    fetchProducts: async () => {
      throw Object.assign(new Error("Timed out"), { code: "APPWRITE_READ_TIMEOUT" });
    },
    fallbackProducts: PRODUCTS,
    env: { NODE_ENV: "production" },
  });
  assert.equal(timeoutState.status, "timeout");
  assert.deepEqual(timeoutState.products, []);
  assert.equal(timeoutState.isFallback, false);
});

test("2. Published-product filtering excludes unpublished rows from public listing", async () => {
  const mockRows = [
    {
      $id: "p-draft",
      Name: "Draft Swing",
      productcode: "MW-DR1",
      slug: "draft-swing",
      category: "Swings & Movement",
      price: 490,
      published: false,
      featured: false,
    },
    {
      $id: "p-live",
      Name: "Live Swing",
      productcode: "MW-LV1",
      slug: "live-swing",
      category: "Swings & Movement",
      price: 890,
      published: true,
      featured: true,
    },
  ];
  const tablesDB = {
    async listRows({ tableId, queries = [] }) {
      if (tableId === "product_images") return { rows: [] };
      const onlyPublished = queries.some((q) => String(q).includes("published"));
      return {
        rows: onlyPublished ? mockRows.filter((r) => r.published === true) : mockRows,
      };
    },
  };

  const result = await listPublishedProducts({ tablesDBOverride: tablesDB });
  assert.equal(result.length, 1);
  assert.equal(result[0].$id, "p-live");
  assert.equal(result[0].featured, true);
});

test("3. Category filtering supports All, exact categories, and empty categories", () => {
  const sample = [
    { $id: "1", name: "Swing", category: "Swings & Movement" },
    { $id: "2", name: "Doll House", category: "Display & Pretend Play" },
  ];
  assert.equal(filterShowcaseProducts(sample, "All").length, 2);
  assert.equal(filterShowcaseProducts(sample, "Swings & Movement").length, 1);
  assert.equal(filterShowcaseProducts(sample, "Infant & Sensory").length, 0);
});

test("4, 5 & 6. Product detail state handles unpublished/missing 404 and redacts internal fields", async () => {
  const notFoundState = await resolvePublicProductDetailState({
    slug: "koala-swing",
    fetchBySlug: async () => null,
    fallbackBySlug: () => PRODUCTS[0],
    env: { NODE_ENV: "production" },
  });
  assert.equal(notFoundState.status, "not_found");
  assert.equal(notFoundState.product, null);

  const adminDto = mapAppwriteProductToDto(
    {
      $id: "p-1",
      Name: "Koala Swing",
      productcode: "MW-KS001",
      slug: "koala-swing",
      category: "Swings & Movement",
      price: 490,
      description: "Wooden swing",
      ageNote: "Internal note",
      specConflicts: JSON.stringify(["Internal conflict"]),
      specs: JSON.stringify([{ label: "Wood", value: "Malai Vembu" }]),
      published: true,
    },
    [],
    { includeInternal: true }
  );
  const publicDto = mergeProductWithCatalogueFallback(adminDto, null);
  assert.equal("ageNote" in publicDto, false);
  assert.equal("specConflicts" in publicDto, false);
  assert.equal(publicDto.specs.length, 1);
});

test("7. Product detail page hides related section when no related products exist", () => {
  const detailSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/(public)/products/[slug]/page.js"),
    "utf8"
  );
  assert.match(detailSrc, /\{relatedProducts\.length > 0 && \(/);
  assert.match(detailSrc, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false,?\s*\}/);
});

test("8 & 9. WhatsApp URL generation includes SKU, price, product URL, encodes safely, and handles missing config", () => {
  const url = getProductEnquiryUrl(
    {
      name: "Koala Swing & Play",
      code: "MW-KS001",
      slug: "koala-swing",
      currency: "₹",
      price: 1450,
    },
    { siteUrl: "https://motherwood-toys.vercel.app", number: "+91 87546 74344" }
  );

  assert.ok(url.startsWith("https://wa.me/918754674344?text="));
  const decoded = decodeURIComponent(url.split("?text=")[1]);
  assert.match(decoded, /Koala Swing & Play/);
  assert.match(decoded, /SKU: MW-KS001/);
  assert.match(decoded, /₹1,450/);
  assert.match(decoded, /https:\/\/motherwood-toys\.vercel\.app\/products\/koala-swing/);

  // Missing WhatsApp number returns null instead of broken https://wa.me/?text=
  assert.equal(getWhatsAppUrl("Hello", { number: "" }), null);
  assert.equal(
    getProductEnquiryUrl({ name: "Test", code: "MW-1" }, { number: "" }),
    null
  );
});

test("10. SEO sitemap excludes unpublished products and robots disallows /admin and /api", () => {
  const entries = buildSitemapEntries({
    siteUrl: "https://motherwood-toys.vercel.app",
    products: [
      { slug: "koala-swing", isPublished: false, featured: false },
      { slug: "__catalogue-empty__", isPublished: true, featured: false },
      { slug: "doll-house", isPublished: true, featured: true },
    ],
    workshops: [{ slug: "kids-woodworking" }],
  });

  const urls = entries.map((e) => e.url);
  assert.ok(urls.includes("https://motherwood-toys.vercel.app/"));
  assert.ok(urls.includes("https://motherwood-toys.vercel.app/workshops"));
  assert.ok(urls.includes("https://motherwood-toys.vercel.app/products/doll-house"));
  assert.ok(urls.includes("https://motherwood-toys.vercel.app/workshops/kids-woodworking"));
  assert.equal(
    urls.some((u) => u.includes("koala-swing") || u.includes("__catalogue-empty__")),
    false
  );

  const robotsConfig = robots();
  assert.ok(robotsConfig.rules[0].disallow.includes("/admin/"));
  assert.ok(robotsConfig.rules[0].disallow.includes("/api/"));
  assert.equal(robotsConfig.sitemap, "https://motherwood-toys.vercel.app/sitemap.xml");
});

test("11. Responsive layout & accessibility controls are present across public components", () => {
  const gallerySrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/ProductGallery.js"),
    "utf8"
  );
  const cardSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/ProductCard.js"),
    "utf8"
  );
  const stickySrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/StickyProductBar.js"),
    "utf8"
  );
  const showcaseSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/CollectionShowcase.js"),
    "utf8"
  );

  assert.match(gallerySrc, /ArrowRight/);
  assert.match(gallerySrc, /aria-pressed=\{isActive\}/);
  assert.match(cardSrc, /aria-label=\{`Enquire about \$\{product\.name\} \(\$\{product\.code\}\) on WhatsApp`\}/);
  assert.match(stickySrc, /safe-area-inset-bottom/);
  assert.match(showcaseSrc, /data-testid="empty-category-state"/);
  assert.match(showcaseSrc, /aria-pressed=/);
});
