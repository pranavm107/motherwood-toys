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
import { getCachedPublishedProductBySlug } from "@/lib/appwrite/cachedPublic";
import { SITE_CONFIG, getWhatsAppEnquiryUrl } from "@/config/site";
import ProductGallery from "@/components/ProductGallery";
import ProductCard from "@/components/ProductCard";
import StickyProductBar from "@/components/StickyProductBar";
import EnquiryModalTrigger from "@/components/EnquiryModalTrigger";

export async function generateStaticParams() {
  return PRODUCTS.map((product) => ({
    slug: product.slug,
  }));
}

function mergeWithCatalogueFallback(appwriteProduct, catalogueProduct) {
  const appwriteImages = (appwriteProduct.images || [])
    .filter((img) => Boolean(img.url))
    .map((img) => ({
      src: img.url,
      alt: img.altText || appwriteProduct.name,
      width: 1000,
      height: 1250,
    }));

  const images =
    appwriteImages.length > 0
      ? appwriteImages
      : catalogueProduct?.images || [];

  const specs = [
    { label: "Product Code", value: appwriteProduct.code },
    ...(appwriteProduct.dimensions
      ? [{ label: "Dimensions", value: appwriteProduct.dimensions }]
      : []),
    ...(appwriteProduct.material
      ? [{ label: "Material", value: appwriteProduct.material }]
      : []),
    ...(appwriteProduct.ageRecommendation
      ? [{ label: "Age Recommendation", value: appwriteProduct.ageRecommendation }]
      : []),
  ];

  return {
    slug: appwriteProduct.slug,
    code: appwriteProduct.code,
    name: appwriteProduct.name,
    category: appwriteProduct.category,
    price: appwriteProduct.price,
    currency: "₹",
    ageRecommendation: appwriteProduct.ageRecommendation || null,
    dimensions: appwriteProduct.dimensions || catalogueProduct?.dimensions || "",
    description:
      catalogueProduct?.description ||
      appwriteProduct.description ||
      appwriteProduct.shortDescription,
    images,
    specs: specs.length > 1 ? specs : catalogueProduct?.specs || specs,
  };
}

async function resolveProductBySlug(slug) {
  const catalogueProduct = getProductBySlug(slug);
  let appwriteProduct = null;
  try {
    appwriteProduct = await getCachedPublishedProductBySlug(slug);
  } catch {
    appwriteProduct = null;
  }

  if (appwriteProduct) {
    return mergeWithCatalogueFallback(appwriteProduct, catalogueProduct);
  }

  return catalogueProduct;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const product = await resolveProductBySlug(slug);

  if (!product) {
    return {
      title: "Product Not Found",
    };
  }

  const primaryImage = product.images?.[0];

  return {
    title: `${product.name} (${product.code})`,
    description: product.description,
    openGraph: {
      title: `${product.name} — ${SITE_CONFIG.name}`,
      description: product.description,
      ...(primaryImage
        ? {
            images: [
              {
                url: primaryImage.src,
                width: primaryImage.width,
                height: primaryImage.height,
                alt: primaryImage.alt,
              },
            ],
          }
        : {}),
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
  const product = await resolveProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const relatedProducts = PRODUCTS.filter((p) => p.slug !== product.slug).slice(
    0,
    4
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pb-12">
      {/* Breadcrumb */}
      <nav className="mb-8 flex items-center gap-2 text-sm text-[#6B5A4E]">
        <Link
          href="/#collection"
          className="inline-flex items-center gap-1.5 font-medium text-[#35251D] transition-colors hover:text-[#405B45]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Collection
        </Link>
        <span>/</span>
        <span className="truncate text-[#B86D4D]">{product.name}</span>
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
              {product.currency}
              {product.price.toLocaleString("en-IN")}
            </p>
          </div>

          <p className="text-base leading-relaxed text-[#523622]">
            {product.description}
          </p>

          {/* Primary Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={getWhatsAppEnquiryUrl(product)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#4E6B2D] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#3E5623] sm:flex-initial"
            >
              <MessageCircle className="h-4 w-4" />
              Enquire on WhatsApp
            </a>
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
          <div className="rounded-2xl border border-[#E5D8C5] bg-white p-6 shadow-2xs">
            <h2 className="font-serif text-lg font-bold text-[#2D1A0E]">
              Official Specifications
            </h2>
            <dl className="mt-4 divide-y divide-[#F0E6D8]">
              {product.specs.map((spec) => (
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
      <section className="mt-20 border-t border-[#E6DDD0] pt-14">
        <div className="mb-8 flex items-center justify-between">
          <h2 className="font-serif text-2xl text-[#35251D]">
            More from the MotherWood Collection
          </h2>
          <Link
            href="/#collection"
            className="text-sm font-semibold text-[#405B45] hover:underline"
          >
            View All 8 Products
          </Link>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {relatedProducts.map((item) => (
            <ProductCard key={item.code} product={item} />
          ))}
        </div>
      </section>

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
