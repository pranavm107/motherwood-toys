"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ImageOff, MessageCircle } from "lucide-react";
import { getProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

export default function ProductCard({ product, className = "" }) {
  const primaryImage =
    product.images?.find((img) => img?.isPrimary || img?.imageType === "primary") ||
    product.images?.[0] ||
    null;
  const imageSrc = primaryImage?.src || primaryImage?.url || "";
  const imageAlt = primaryImage?.alt || primaryImage?.altText || product.name;
  const [imgError, setImgError] = useState(false);

  const currency = product.currency || "₹";
  const price = Number(product.price || 0);
  const productForEnquiry = { ...product, currency, price };
  const whatsappUrl = getProductEnquiryUrl(productForEnquiry);

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-[#C69A6B] hover:shadow-md ${className}`}
    >
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[4/5] w-full overflow-hidden bg-[#F0E9DE]"
      >
        {imageSrc && !imgError ? (
          <Image
            src={imageSrc}
            alt={imageAlt}
            width={primaryImage?.width || 1000}
            height={primaryImage?.height || 1250}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            sizes="(max-width: 640px) 78vw, (max-width: 1024px) 46vw, 23vw"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-xs font-medium text-[#6B5A4E]">
            <ImageOff className="h-6 w-6 text-[#9B8978]" />
            <span>{product.name}</span>
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-[#F8F5EF]/95 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#35251D] backdrop-blur-xs">
          {product.code}
        </span>
        {product.ageRecommendation && (
          <span className="absolute right-3 top-3 rounded-full bg-[#405B45] px-2.5 py-1 text-[11px] font-semibold text-white">
            Age {product.ageRecommendation}
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/products/${product.slug}`} className="flex-1">
            <h3 className="font-serif text-lg leading-snug text-[#35251D] transition-colors group-hover:text-[#405B45]">
              {product.name}
            </h3>
          </Link>
          <span className="shrink-0 font-serif text-lg text-[#35251D]">
            {currency}
            {price.toLocaleString("en-IN")}
          </span>
        </div>

        <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-[#5C4E43]">
          {product.description || product.shortDescription}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#F0E9DE] pt-4">
          <Link
            href={`/products/${product.slug}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-xs font-semibold text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
          >
            View Details
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enquire about ${product.name} (${product.code}) on WhatsApp`}
              onClick={() =>
                trackWhatsAppEnquiry("product_card", `${product.code} - ${product.name}`)
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#405B45] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Enquire
            </a>
          ) : (
            <Link
              href={`/products/${product.slug}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#405B45] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
            >
              Enquire Now
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
