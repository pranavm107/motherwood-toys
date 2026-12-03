"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";

export default function ProductGallery({ images = [], productName }) {
  const validImages = (images || []).filter((img) => Boolean(img?.src || img?.url));
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedSrcs, setFailedSrcs] = useState({});
  const current = validImages[activeIndex] || validImages[0] || null;

  if (!current) {
    return (
      <div className="flex aspect-[4/4.3] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] text-sm text-[#6B5A4E] sm:aspect-[4/5] sm:rounded-3xl">
        <ImageOff className="h-7 w-7 text-[#9B8978]" />
        <span>No product image uploaded yet</span>
      </div>
    );
  }

  const currentSrc = current.src || current.url;
  const currentAlt = current.alt || current.altText || productName;
  const currentFailed = Boolean(failedSrcs[currentSrc]);

  const markFailed = (src) => {
    setFailedSrcs((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  };

  const handleKeyDown = (event) => {
    if (validImages.length <= 1) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % validImages.length);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length);
    }
  };

  return (
    <div
      className="space-y-3 sm:space-y-4"
      tabIndex={validImages.length > 1 ? 0 : undefined}
      onKeyDown={handleKeyDown}
      aria-label={`${productName} photo gallery`}
    >
      <div className="relative flex aspect-[4/4.3] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] p-2 shadow-xs sm:aspect-[4/5] sm:rounded-3xl">
        {currentFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-sm text-[#6B5A4E]">
            <ImageOff className="h-7 w-7 text-[#9B8978]" />
            <span>{productName}</span>
          </div>
        ) : (
          <Image
            src={currentSrc}
            alt={currentAlt}
            width={current.width || 1000}
            height={current.height || 1250}
            onError={() => markFailed(currentSrc)}
            className="h-full w-full rounded-2xl object-contain"
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
          />
        )}
      </div>

      {validImages.length > 1 && (
        <div className="flex gap-3">
          {validImages.map((img, idx) => {
            const isActive = idx === activeIndex;
            const thumbSrc = img.src || img.url;
            const thumbAlt = img.alt || img.altText || productName;
            const thumbFailed = Boolean(failedSrcs[thumbSrc]);
            return (
              <button
                key={img.$id || `${thumbSrc}-${idx}`}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveIndex(idx)}
                className={`relative h-24 w-20 overflow-hidden rounded-xl border-2 bg-[#F0E9DE] transition-all ${
                  isActive
                    ? "border-[#405B45] ring-2 ring-[#405B45]/20"
                    : "border-[#E6DDD0] opacity-75 hover:opacity-100"
                }`}
                aria-label={`View photo ${idx + 1} of ${productName}`}
              >
                {thumbFailed ? (
                  <div className="flex h-full w-full items-center justify-center text-[#9B8978]">
                    <ImageOff className="h-4 w-4" />
                  </div>
                ) : (
                  <Image
                    src={thumbSrc}
                    alt={thumbAlt}
                    width={img.width || 1000}
                    height={img.height || 1250}
                    onError={() => markFailed(thumbSrc)}
                    sizes="80px"
                    className="h-full w-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
