"use client";

import { useState } from "react";
import ProductCard from "@/components/ProductCard";

const CATEGORIES = [
  "All",
  "Swings & Movement",
  "Infant & Sensory",
  "Open-Ended Building",
  "Display & Pretend Play",
];

export default function ProductCatalogGrid({ products }) {
  const [selectedCategory, setSelectedCategory] = useState("All");

  const filtered =
    selectedCategory === "All"
      ? products
      : products.filter((p) => p.category === selectedCategory);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-center gap-2">
        {CATEGORIES.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                active
                  ? "bg-[#3E2414] text-white shadow-xs"
                  : "border border-[#DFD0BA] bg-white text-[#523622] hover:border-[#8C5A32] hover:bg-[#F5ECE0]"
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {filtered.map((product) => (
          <ProductCard key={product.code} product={product} />
        ))}
      </div>
    </div>
  );
}

