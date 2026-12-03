import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Download,
  MessageCircle,
  CheckCircle2,
} from "lucide-react";
import { PRODUCTS, getProductBySlug } from "@/data/products";
import {
  getCachedPublishedProductBySlug,
  getCachedRelatedPublishedProducts,
} from "@/lib/appwrite/cachedPublic";
import { listPublishedProducts } from "@/lib/appwrite/products";
import {
  mergeProductWithCatalogueFallback,
  resolvePublicCatalogueState,
  resolvePublicProductDetailState,
} from "@/lib/productPresentation";
import { logger, sanitizeError } from "@/lib/logger";
import { SITE_CONFIG, getWhatsAppEnquiryUrl } from "@/config/site";
import ProductGallery from "@/components/ProductGallery";
import ProductCard from "@/components/ProductCard";
import StickyProductBar from "@/components/StickyProductBar";
import EnquiryModalTrigger from "@/components/EnquiryModalTrigger";

export async function generateStaticParams() {
  try {
    const published = await listPublishedProducts({ throwOnError: true });
    const params = published
      .filter((p) => Boolean(p?.slug))
      .map((p) => ({ slug: p.slug }));
    if (params.length > 0) return params;
  } catch {
    // Fall through to build-validation sentinel param when offline or 0 published.
  }
  return [{ slug: "__catalogue-empty__" }];
}

async function resolveProductBySlug(slug) {
  const { status, product } = await resolvePublicProductDetailState({
    slug,
    fetchBySlug: async (targetSlug) => {
      const appwriteProduct = await getCachedPublishedProductBySlug(targetSlug);
      return appwriteProduct
        ? mergeProductWithCatalogueFallback(appwriteProduct, null)
        : null;
    },
    fallbackBySlug: getProductBySlug,
    onError: (error, errorKind) => {
      logger.warn("public.product_detail.read_failed", {
        service: "motherwood-web",
        operation: "resolveProductBySlug",
        outcome: process.env.NODE_ENV === "production" ? "unavailable" : "fallback",
        errorKind,
        ...sanitizeError(error),
      });
    },
  });
  return { status, product };
}

async function resolveRelatedProducts(product) {
  if (!product) return [];
  const { products } = await resolvePublicCatalogueState({
    fetchProducts: () =>
      getCachedRelatedPublishedProducts(
        product.$id || "",
        product.category || "",
        4
      ),
    fallbackProducts: PRODUCTS.filter((p) => p.slug !== product.slug).slice(
      0,
      4
    ),
    onError: (error, errorKind) => {
      logger.warn("public.related_products.read_failed", {
        service: "motherwood-web",
        operation: "resolveRelatedProducts",
        outcome: process.env.NODE_ENV === "production" ? "unavailable" : "fallback",
        errorKind,
        ...sanitizeError(error),
      });
    },
  });
  return products;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { status, product } = await resolveProductBySlug(slug);

  if (!product) {
    return {
      title:
        status === "not_found"
          ? "Product Not Found"
          : "Catalogue Temporarily Unavailable",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const primaryImage = product.images?.[0];
  const metaDescription = product.shortDescription || product.description;
  const ogTitle = `${product.name} — ${SITE_CONFIG.name}`;

  return {
    title: `${product.name} (${product.code})`,
    description: metaDescription,
    alternates: {
      canonical: `/products/${product.slug}`,
    },
    openGraph: {
      type: "website",
      title: ogTitle,
      description: metaDescription,
      ...(primaryImage
        ? {
            images: [
              {
                url: primaryImage.src,
                width: primaryImage.width,
                height: primaryImage.height,
                alt: primaryImage.alt || product.name,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: metaDescription,
      ...(primaryImage ? { images: [primaryImage.src] } : {}),
    },
  };
}

function ProductDetailSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pb-12">
      <div className="mb-8 h-5 w-48 animate-pulse rounded-full bg-[#E6DDD0]" />
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="aspect-[4/4.3] animate-pulse rounded-2xl bg-[#F0E9DE] sm:aspect-[4/5] lg:col-span-6" />
        <div className="space-y-5 lg:col-span-6">
          <div className="h-6 w-40 animate-pulse rounded-full bg-[#E6DDD0]" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[#E6DDD0]" />
          <div className="h-8 w-32 animate-pulse rounded-xl bg-[#E6DDD0]" />
          <div className="h-28 w-full animate-pulse rounded-2xl bg-[#F0E9DE]" />
        </div>
      </div>
    </div>
  );
}

async function ProductDetailContent({ params }) {
  const { slug } = await params;
  const { status, product } = await resolveProductBySlug(slug);

  if (!product) {
    if (status === "not_found") {
      notFound();
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <div
          data-testid="product-detail-unavailable"
          className="rounded-2xl border border-[#E6DDD0] bg-white px-6 py-12"
        >
          <h1 className="font-serif text-2xl text-[#35251D]">
            Product Details Temporarily Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#5C4E43]">
            We are unable to load this product right now. Please refresh in a
            moment or return to our collection.
          </p>
          <Link
            href="/#collection"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#324937]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Collection
          </Link>
        </div>
      </div>
    );
  }

  const relatedProducts = await resolveRelatedProducts(product);
  const whatsappUrl = getWhatsAppEnquiryUrl(product);
  const specRows = [...(Array.isArray(product.specs) ? product.specs : [])];
  const seenLabels = new Set(specRows.map((s) => String(s?.label || "").trim().toLowerCase()));
  const optionalSpecs = [
    ["Material", product.material],
    ["Dimensions", product.dimensions],
    ["Weight Capacity", product.weightCapacity],
    ["Includes", product.includes],
    ["Finish", product.finish],
    ["Suitable For", product.suitableFor],
  ];
  for (const [label, value] of optionalSpecs) {
    const trimmed = String(value || "").trim();
    if (trimmed && !seenLabels.has(label.toLowerCase())) {
      specRows.push({ label, value: trimmed });
      seenLabels.add(label.toLowerCase());
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pb-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-8 text-sm text-[#6B5A4E]">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href="/#collection"
              className="inline-flex items-center gap-1.5 font-medium text-[#35251D] transition-colors hover:text-[#405B45]"
            >
              <ArrowLeft className="h-4 w-4" />
              Collection
            </Link>
          </li>
          {product.category && (
            <>
              <li aria-hidden="true">/</li>
              <li className="text-[#5C4E43]">{product.category}</li>
            </>
          )}
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="truncate font-medium text-[#B86D4D]">
            {product.name}
          </li>
        </ol>
      </nav>

      {/* Main Product Section */}
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          {product.images?.length > 0 ? (
            <ProductGallery images={product.images} productName={product.name} />
          ) : (
            <div className="flex aspect-[4/4.3] w-full items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] text-sm text-[#6B5A4E] sm:aspect-[4/5]">
              No product image uploaded yet
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-[#DFD0BA] bg-white px-3 py-1 text-xs font-semibold tracking-wide text-[#3E2414]">
              {product.code}
            </span>
            <span className="rounded-full bg-[#F5ECE0] px-3 py-1 text-xs font-semibold text-[#8C5A32]">
              {product.category}
            </span>
            {product.ageRecommendation && (
              <span className="rounded-full bg-[#4E6B2D] px-3 py-1 text-xs font-semibold text-white">
                Age: {product.ageRecommendation}
              </span>
            )}
          </div>

          <div>
            <h1 className="font-serif text-3xl font-bold text-[#2D1A0E] sm:text-4xl">
              {product.name}
            </h1>
            <p className="mt-3 font-serif text-3xl font-bold text-[#4E6B2D]">
              {product.currency || "₹"}
              {Number(product.price || 0).toLocaleString("en-IN")}
            </p>
          </div>

          <p className="text-base leading-relaxed text-[#523622]">
            {product.description}
          </p>

          {/* Primary Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Enquire about ${product.name} (${product.code}) on WhatsApp`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#4E6B2D] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#3E5623] sm:flex-initial"
              >
                <MessageCircle className="h-4 w-4" />
                Enquire on WhatsApp
              </a>
            )}
            <EnquiryModalTrigger
              buttonLabel="Request Callback"
              enquiryType="PRODUCT"
              productId={product.code}
              productName={product.name}
              productCode={product.code}
              source="product_detail"
              buttonClassName="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-[#405B45] bg-white px-6 py-3.5 text-sm font-semibold text-[#405B45] transition-all hover:bg-[#F0E9DE] sm:flex-initial"
            />
            <a
              href={SITE_CONFIG.cataloguePdf}
              download={SITE_CONFIG.catalogueFileName}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-[#C9B393] bg-white px-6 py-3.5 text-sm font-semibold text-[#3E2414] transition-all hover:bg-[#F5ECE0] sm:flex-initial"
            >
              <Download className="h-4 w-4 text-[#8C5A32]" />
              Download Catalogue
            </a>
          </div>

          {/* Official Specifications Table */}
          {specRows.length > 0 && (
            <div className="rounded-2xl border border-[#E5D8C5] bg-white p-6 shadow-2xs">
              <h2 className="font-serif text-lg font-bold text-[#2D1A0E]">
                Official Specifications
              </h2>
              <dl className="mt-4 divide-y divide-[#F0E6D8]">
                {specRows.map((spec) => (
                  <div
                    key={spec.label}
                    className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-3 sm:gap-4"
                  >
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#7C634E]">
                      {spec.label}
                    </dt>
                    <dd className="text-sm font-medium text-[#2D1A0E] sm:col-span-2">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-xl bg-[#F5ECE0] p-4 text-xs leading-relaxed text-[#5C432F]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4E6B2D]" />
            <span>
              Handcrafted in small batches. Because every piece celebrates
              natural wood grain, slight variations in grain pattern are
              natural and unique to each toy.
            </span>
          </div>
        </div>
      </div>

      {/* More from the Catalogue */}
      {relatedProducts.length > 0 && (
        <section className="mt-20 border-t border-[#E6DDD0] pt-14">
          <div className="mb-8 flex items-center justify-between gap-4">
            <h2 className="font-serif text-2xl text-[#35251D]">
              More from the MotherWood Collection
            </h2>
            <Link
              href="/#collection"
              className="shrink-0 text-sm font-semibold text-[#405B45] hover:underline"
            >
              View All Products
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.map((item) => (
              <ProductCard key={item.$id || item.code} product={item} />
            ))}
          </div>
        </section>
      )}

      <StickyProductBar product={product} />
    </div>
  );
}

export default function ProductDetailPage({ params }) {
  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      <ProductDetailContent params={params} />
    </Suspense>
  );
}
