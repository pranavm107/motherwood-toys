"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, Menu, X, Download } from "lucide-react";
import { SITE_CONFIG } from "@/config/site";
import { trackWhatsAppEnquiry } from "@/lib/whatsapp";
import {
  getDynamicWhatsAppUrl,
  useSiteSettings,
} from "@/components/SiteSettingsProvider";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Our Collection", href: "/#collection" },
  { label: "Custom Creations", href: "/#custom-creations" },
  { label: "Institutions", href: "/#institutions" },
  { label: "Workshops", href: "/#workshops" },
  { label: "Our Story", href: "/#founder-story" },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = useSiteSettings();
  const brandName = settings.business_name || SITE_CONFIG.name;
  const whatsappUrl = getDynamicWhatsAppUrl(settings);

  return (
    <header className="sticky top-0 z-50 border-b border-[#E6DDD0] bg-[#F8F5EF]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2.5 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="relative h-10 w-10 overflow-hidden rounded-lg border border-[#E6DDD0] bg-white p-0.5 transition-transform duration-300 group-hover:scale-105 sm:h-11 sm:w-11">
            <Image
              src={SITE_CONFIG.logo}
              alt={`${SITE_CONFIG.name} official logo`}
              width={44}
              height={44}
              className="h-full w-full object-contain"
              priority
            />
          </div>
          <div className="flex flex-col">
            <span className="font-serif text-lg font-normal tracking-tight text-[#35251D] sm:text-xl">
              {brandName}
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#405B45]">
              {SITE_CONFIG.tagline}
            </span>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="hidden items-center gap-6 text-[13px] font-medium text-[#35251D]/85 lg:flex"
        >
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="relative py-1 transition-colors hover:text-[#405B45]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Desktop WhatsApp CTA */}
        <div className="hidden items-center gap-2.5 lg:flex">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackWhatsAppEnquiry("navbar_desktop")}
            className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-xs transition-all hover:bg-[#324937]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp Us
          </a>
        </div>

        {/* Mobile Controls */}
        <div className="flex items-center gap-2 lg:hidden">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackWhatsAppEnquiry("navbar_mobile")}
            aria-label="Enquire on WhatsApp"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#405B45] text-white shadow-xs transition-colors hover:bg-[#324937]"
          >
            <MessageCircle className="h-4 w-4" />
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DFD4C4] bg-white text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-[#E6DDD0] bg-[#F8F5EF] lg:hidden"
          >
            <nav
              aria-label="Mobile Navigation"
              className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4"
            >
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#35251D] transition-colors hover:bg-[#F0E9DE]"
                >
                  {item.label}
                </Link>
              ))}
              <div className="mt-3 flex flex-col gap-2 border-t border-[#E6DDD0] pt-3">
                <a
                  href={SITE_CONFIG.cataloguePdf}
                  download={SITE_CONFIG.catalogueFileName}
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C69A6B] bg-white px-4 py-2.5 text-sm font-semibold text-[#35251D]"
                >
                  <Download className="h-4 w-4 text-[#B86D4D]" />
                  Download Official Catalogue
                </a>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    trackWhatsAppEnquiry("mobile_drawer");
                    setMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4" />
                  Chat on WhatsApp
                </a>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
