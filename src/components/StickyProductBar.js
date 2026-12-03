"use client";

import { MessageCircle } from "lucide-react";
import { getProductEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

export default function StickyProductBar({ product }) {
  const currency = product.currency || "₹";
  const price = Number(product.price || 0);
  const productForEnquiry = { ...product, currency, price };
  const whatsappUrl = getProductEnquiryUrl(productForEnquiry);

  if (!whatsappUrl) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E6DDD0] bg-[#F8F5EF]/95 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-serif text-sm text-[#35251D]">
            {product.name}
          </p>
          <p className="text-xs font-semibold text-[#405B45]">
            {currency}
            {price.toLocaleString("en-IN")} &bull; {product.code}
          </p>
        </div>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Enquire about ${product.name} (${product.code}) on WhatsApp`}
          onClick={() =>
            trackWhatsAppEnquiry("sticky_product_bar", `${product.code} - ${product.name}`)
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#405B45] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#324937]"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Enquire on WhatsApp
        </a>
      </div>
    </div>
  );
}

