"use client";

import { useState } from "react";
import Image from "next/image";
import { Download } from "lucide-react";
import ProductCard from "@/components/ProductCard";
import { FadeIn } from "@/components/MotionPrimitives";
import { SITE_CONFIG } from "@/config/site";

const CATEGORIES = [
  {
    id: "Swings",
    label: "Swings",
    subtitle: "Indoor & outdoor movement",
    image: "/images/products/koala-swing/koala-swing-1.jpg",
    alt: "MotherWood handcrafted wooden swings",
    matchCodes: ["MW-KS001", "MW-MS001", "MW-DS001"],
  },
  {
    id: "Baby Play",
    label: "Baby Play",
    subtitle: "Early sensory exploration",
    image: "/images/products/play-gym/play-gym-1.jpg",
    alt: "MotherWood Play Gym for babies",
    matchCodes: ["MW-PG001"],
  },
  {
    id: "Active Play",
    label: "Active Play",
    subtitle: "Balance & gross motor skills",
    image: "/images/products/balance-beam/balance-beam-1.jpg",
    alt: "MotherWood modular Balance Beam",
    matchCodes: ["MW-BB001", "MW-KS001", "MW-MS001", "MW-DS001"],
  },
  {
    id: "Building & Learning",
    label: "Building & Learning",
    subtitle: "Open-ended spatial play",
    image: "/images/products/cubes-and-planks/cubes-and-planks-1.jpg",
    alt: "MotherWood Cubes & Planks building set",
    matchCodes: ["MW-PC001"],
  },
  {
    id: "Creative Products",
    label: "Creative Products",
    subtitle: "Pretend play & display",
    image: "/images/products/doll-house/doll-house-1.jpg",
    alt: "MotherWood Wooden Doll House and Display Case",
    matchCodes: ["MW-DH001", "MW-HW001"],
  },
];

export default function CollectionShowcase({ products }) {
  const [selectedCategory, setSelectedCategory] = useState("All");

  const activeCategoryObj = CATEGORIES.find((c) => c.id === selectedCategory);
  const filteredProducts =
    selectedCategory === "All" || !activeCategoryObj
      ? products
      : products.filter((p) => activeCategoryObj.matchCodes.includes(p.code));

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
                onClick={() => setSelectedCategory("All")}
                className="self-start text-xs font-semibold text-[#405B45] underline underline-offset-4 hover:text-[#35251D]"
              >
                Show All 8 Products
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
                  Eight signature wooden creations crafted in small batches—each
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

          {/* Filter Pills */}
          <div className="no-scrollbar -mx-4 mt-7 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <button
              type="button"
              onClick={() => setSelectedCategory("All")}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                selectedCategory === "All"
                  ? "bg-[#35251D] text-white"
                  : "border border-[#DFD4C4] bg-white text-[#35251D] hover:bg-[#F8F5EF]"
              }`}
            >
              All ({products.length})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                  selectedCategory === cat.id
                    ? "bg-[#35251D] text-white"
                    : "border border-[#DFD4C4] bg-white text-[#35251D] hover:bg-[#F8F5EF]"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Mobile Horizontal Carousel / Desktop Responsive Grid */}
          <div className="no-scrollbar -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.code}
                product={product}
                className="w-[78vw] shrink-0 snap-start sm:w-auto"
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

