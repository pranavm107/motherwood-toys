import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, EyeOff } from "lucide-react";
import { requireAdminSessionFromCookies } from "@/lib/appwrite/adminAuth";
import { getAdminProductById } from "@/lib/appwrite/products";
import {
  buildScalarSpecs,
  mergeProductWithCatalogueFallback,
} from "@/lib/productPresentation";
import ProductGallery from "@/components/ProductGallery";

export const metadata = {
  title: "Product Preview",
};

async function AdminProductPreviewContent({ params }) {
  const cookieStore = await cookies();
  const auth = await requireAdminSessionFromCookies(cookieStore);
  if (!auth.ok) {
    redirect("/admin/login");
  }

  const { id } = await params;
  let adminProduct = null;
  try {
    adminProduct = await getAdminProductById(id);
  } catch (error) {
    if (error?.code === 404) {
      notFound();
    }
    throw error;
  }

  if (!adminProduct) {
    notFound();
  }

  // Redacts internal-only fields (ageNote, specConflicts) to match public rendering.
  const publicProduct = mergeProductWithCatalogueFallback(adminProduct, null);
  const displaySpecs =
    publicProduct.specs?.length > 0
      ? publicProduct.specs
      : buildScalarSpecs(publicProduct);

  return (
    <div className="space-y-6">
      {/* Admin Preview Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
          adminProduct.isPublished
            ? "border-[#C8DFCB] bg-[#E7F2E8] text-[#2F5233]"
            : "border-[#E3C996] bg-[#FDF6E7] text-[#6B4A14]"
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          {adminProduct.isPublished ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Admin Preview — Published Product (Visible on Public Website)
              </span>
            </>
          ) : (
            <>
              <EyeOff className="h-4 w-4 shrink-0" />
              <span>
                Unpublished Draft Preview — Not Visible on Public Website
              </span>
            </>
          )}
        </div>
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1.5 rounded-full border border-current/25 bg-white/80 px-3.5 py-1.5 font-semibold transition-colors hover:bg-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>
      </div>

      {/* Public-Style Product Presentation (No Internal Notes) */}
      <div className="rounded-3xl border border-[#E6DDD0] bg-[#F8F5EF] p-6 sm:p-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <ProductGallery
              images={publicProduct.images}
              productName={publicProduct.name}
            />
          </div>

          <div className="space-y-6 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full border border-[#DFD0BA] bg-white px-3 py-1 text-xs font-semibold tracking-wide text-[#3E2414]">
                {publicProduct.code}
              </span>
              <span className="rounded-full bg-[#F5ECE0] px-3 py-1 text-xs font-semibold text-[#8C5A32]">
                {publicProduct.category}
              </span>
              {publicProduct.ageRecommendation && (
                <span className="rounded-full bg-[#4E6B2D] px-3 py-1 text-xs font-semibold text-white">
                  Age: {publicProduct.ageRecommendation}
                </span>
              )}
            </div>

            <div>
              <h1 className="font-serif text-3xl font-bold text-[#2D1A0E] sm:text-4xl">
                {publicProduct.name}
              </h1>
              <p className="mt-3 font-serif text-3xl font-bold text-[#4E6B2D]">
                {publicProduct.currency || "₹"}
                {Number(publicProduct.price || 0).toLocaleString("en-IN")}
              </p>
            </div>

            <p className="text-base leading-relaxed text-[#523622]">
              {publicProduct.description}
            </p>

            {displaySpecs.length > 0 && (
              <div className="rounded-2xl border border-[#E5D8C5] bg-white p-6 shadow-2xs">
                <h2 className="font-serif text-lg font-bold text-[#2D1A0E]">
                  Official Specifications
                </h2>
                <dl className="mt-4 divide-y divide-[#F0E6D8]">
                  {displaySpecs.map((spec) => (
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
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminProductPreviewPage({ params }) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-3xl bg-[#F0E9DE]" />
      }
    >
      <AdminProductPreviewContent params={params} />
    </Suspense>
  );
}

