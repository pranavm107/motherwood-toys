"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, MessageCircle } from "lucide-react";
import { getProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

export default function ProductCard({ product, className = "" }) {
  const primaryImage = product.images[0];

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-[#C69A6B] hover:shadow-md ${className}`}
    >
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[4/5] w-full overflow-hidden bg-[#F0E9DE]"
      >
        <Image
          src={primaryImage.src}
          alt={primaryImage.alt}
          width={primaryImage.width}
          height={primaryImage.height}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          sizes="(max-width: 640px) 78vw, (max-width: 1024px) 46vw, 23vw"
        />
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
          <span className="font-serif text-lg text-[#35251D] shrink-0">
            {product.currency}
            {product.price.toLocaleString("en-IN")}
          </span>
        </div>

        <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-[#5C4E43]">
          {product.description}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#F0E9DE] pt-4">
          <Link
            href={`/products/${product.slug}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-xs font-semibold text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
          >
            View Details
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <a
            href={getProductEnquiryUrl(product)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackWhatsAppEnquiry("product_card", `${product.code} - ${product.name}`)
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#405B45] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Enquire
          </a>
        </div>
      </div>
    </article>
  );
}
