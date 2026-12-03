"use client";

import { useState } from "react";
import Image from "next/image";
import { Download } from "lucide-react";
import ProductCard from "@/components/ProductCard";
import { FadeIn } from "@/components/MotionPrimitives";
import { SITE_CONFIG } from "@/config/site";
import {
  SHOWCASE_CATEGORIES as CATEGORIES,
  filterShowcaseProducts,
} from "@/lib/productPresentation";

export default function CollectionShowcase({
  products = [],
  isFallback = false,
  catalogueStatus = "ok",
}) {
  const [selectedCategory, setSelectedCategory] = useState("All");

  const filteredProducts = filterShowcaseProducts(products, selectedCategory);
  const featuredProducts = (products || []).filter((p) => Boolean(p.featured));
  const actualCategories = Array.from(
    new Set((products || []).map((p) => p.category).filter(Boolean))
  );
  const isUnavailable =
    products.length === 0 &&
    (catalogueStatus === "timeout" ||
      catalogueStatus === "connectivity_error" ||
      catalogueStatus === "data_error");

  const handleCategoryClick = (categoryId) => {
    setSelectedCategory((prev) => (prev === categoryId ? "All" : categoryId));
    const el = document.getElementById("collection");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <>
      {/* SECTION 3: SHOP BY CATEGORY */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <FadeIn>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B86D4D]">
                Shop By Category
              </p>
              <h2 className="mt-1.5 font-serif text-3xl text-[#35251D] sm:text-4xl">
                Designed for Every Stage of Play
              </h2>
            </div>
            {selectedCategory !== "All" && (
              <button
                type="button"
                aria-pressed={selectedCategory === "All"}
                onClick={() => setSelectedCategory("All")}
                className="self-start text-xs font-semibold text-[#405B45] underline underline-offset-4 hover:text-[#35251D]"
              >
                Show All {products.length} Products
              </button>
            )}
          </div>
        </FadeIn>

        {/* Horizontal swipe on mobile, 5-column grid on desktop */}
        <div className="no-scrollbar -mx-4 mt-7 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0">
          {CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleCategoryClick(cat.id)}
                className={`group relative w-[62vw] shrink-0 snap-start overflow-hidden rounded-2xl border text-left transition-all duration-300 sm:w-[40vw] lg:w-auto ${
                  isActive
                    ? "border-[#405B45] ring-2 ring-[#405B45]/25"
                    : "border-[#E6DDD0] hover:border-[#C69A6B]"
                }`}
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F0E9DE]">
                  <Image
                    src={cat.image}
                    alt={cat.alt}
                    width={640}
                    height={800}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    sizes="(max-width: 1024px) 62vw, 19vw"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#252821]/80 via-[#252821]/15 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                    <p className="font-serif text-lg leading-tight">{cat.label}</p>
                    <p className="mt-1 text-xs text-white/85">{cat.subtitle}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: FEATURED PRODUCTS */}
      <section
        id="collection"
        className="border-t border-[#E6DDD0] bg-[#F0E9DE]/55 py-14 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
                  Official Catalogue
                </p>
                <h2 className="mt-1.5 font-serif text-3xl text-[#35251D] sm:text-4xl">
                  Our Handcrafted Collection
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5C4E43] sm:text-base">
                  Handcrafted wooden creations made in small batches—each
                  preserving the natural grain and warmth of solid wood.
                </p>
              </div>

              <a
                href={SITE_CONFIG.cataloguePdf}
                download={SITE_CONFIG.catalogueFileName}
                className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-[#C69A6B] bg-white px-5 py-2.5 text-xs font-semibold text-[#35251D] transition-colors hover:bg-[#F8F5EF] md:self-auto"
              >
                <Download className="h-4 w-4 text-[#B86D4D]" />
                Download Official Catalogue
              </a>
            </div>
          </FadeIn>

          {featuredProducts.length > 0 && selectedCategory === "All" && (
            <div className="mt-8">
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#B86D4D]">
                Featured Creations
              </p>
              <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
                {featuredProducts.map((product) => (
                  <ProductCard
                    key={`featured-${product.$id || product.code}`}
                    product={product}
                    className="w-[78vw] shrink-0 snap-start sm:w-auto"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Filter Pills */}
          {products.length > 0 && (
            <div className="no-scrollbar -mx-4 mt-7 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              <button
                type="button"
                aria-pressed={selectedCategory === "All"}
                onClick={() => setSelectedCategory("All")}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                  selectedCategory === "All"
                    ? "bg-[#35251D] text-white"
                    : "border border-[#DFD4C4] bg-white text-[#35251D] hover:bg-[#F8F5EF]"
                }`}
              >
                All ({products.length})
              </button>
              {actualCategories.map((catName) => (
                <button
                  key={catName}
                  type="button"
                  aria-pressed={selectedCategory === catName}
                  onClick={() => setSelectedCategory(catName)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                    selectedCategory === catName
                      ? "bg-[#35251D] text-white"
                      : "border border-[#DFD4C4] bg-white text-[#35251D] hover:bg-[#F8F5EF]"
                  }`}
                >
                  {catName}
                </button>
              ))}
            </div>
          )}

          {/* Mobile Horizontal Carousel / Desktop Responsive Grid */}
          {isUnavailable ? (
            <div
              data-testid="unavailable-catalogue-state"
              className="mt-8 rounded-2xl border border-[#E6DDD0] bg-white/80 px-6 py-12 text-center"
            >
              <p className="font-serif text-xl text-[#35251D]">
                Our product catalogue is temporarily unavailable.
              </p>
              <p className="mt-2 text-sm text-[#5C4E43]">
                Please refresh the page in a moment or download our official
                catalogue PDF above.
              </p>
            </div>
          ) : products.length === 0 ? (
            <div
              data-testid="empty-catalogue-state"
              className="mt-8 rounded-2xl border border-[#E6DDD0] bg-white/80 px-6 py-12 text-center"
            >
              <p className="font-serif text-xl text-[#35251D]">
                Our handcrafted collection is currently being curated.
              </p>
              <p className="mt-2 text-sm text-[#5C4E43]">
                Please check back soon or download our official catalogue PDF for
                our complete wooden toy range.
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div
              data-testid="empty-category-state"
              className="mt-8 rounded-2xl border border-[#E6DDD0] bg-white/80 px-6 py-10 text-center"
            >
              <p className="font-serif text-lg text-[#35251D]">
                No published products found in this category yet.
              </p>
              <p className="mt-1.5 text-sm text-[#5C4E43]">
                Explore another category or view all currently published creations.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory("All")}
                className="mt-4 inline-flex items-center justify-center rounded-full bg-[#405B45] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
              >
                Show All {products.length} Products
              </button>
            </div>
          ) : (
            <div
              data-fallback={isFallback ? "true" : "false"}
              className="no-scrollbar -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4"
            >
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.$id || product.code}
                  product={product}
                  className="w-[78vw] shrink-0 snap-start sm:w-auto"
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

