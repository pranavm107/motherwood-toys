"use client";

import { useState } from "react";
import Image from "next/image";

export default function ProductGallery({ images, productName }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = images[activeIndex] || images[0];

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="relative flex aspect-[4/4.3] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] p-2 shadow-xs sm:aspect-[4/5] sm:rounded-3xl">
        <Image
          src={current.src}
          alt={current.alt || productName}
          width={current.width}
          height={current.height}
          className="h-full w-full rounded-2xl object-contain"
          priority
          sizes="(max-width: 1024px) 100vw, 50vw"
        />
      </div>

      {images.length > 1 && (
        <div className="flex gap-3">
          {images.map((img, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={img.src}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative h-24 w-20 overflow-hidden rounded-xl border-2 bg-[#F0E9DE] transition-all ${
                  isActive
                    ? "border-[#405B45] ring-2 ring-[#405B45]/20"
                    : "border-[#E6DDD0] opacity-75 hover:opacity-100"
                }`}
                aria-label={`View photo ${idx + 1} of ${productName}`}
              >
                <Image
                  src={img.src}
                  alt={img.alt}
                  width={img.width}
                  height={img.height}
                  sizes="80px"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

