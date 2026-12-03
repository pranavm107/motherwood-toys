"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { trackWhatsAppEnquiry } from "@/lib/whatsapp";
import {
  getDynamicWhatsAppUrl,
  useSiteSettings,
} from "@/components/SiteSettingsProvider";

export default function FloatingWhatsApp() {
  const pathname = usePathname();
  const settings = useSiteSettings();

  if (pathname === "/admin" || pathname?.startsWith("/admin/")) {
    return null;
  }

  const isProductDetail = pathname?.startsWith("/products/");
  const whatsappUrl = getDynamicWhatsAppUrl(settings);

  if (!whatsappUrl) {
    return null;
  }

  return (
    <a
      href={whatsappUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => trackWhatsAppEnquiry("floating_button")}
      aria-label="Chat with MotherWood Toys on WhatsApp"
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#405B45] text-white shadow-md ring-1 ring-white/25 transition-all hover:-translate-y-0.5 hover:bg-[#324937] sm:bottom-6 sm:right-6 sm:h-auto sm:w-auto sm:gap-2 sm:px-5 sm:py-3 sm:text-sm sm:font-semibold ${
        isProductDetail ? "hidden lg:inline-flex" : ""
      }`}
    >
      <MessageCircle className="h-5 w-5 shrink-0" />
      <span className="hidden sm:inline">WhatsApp Us</span>
    </a>
  );
}
