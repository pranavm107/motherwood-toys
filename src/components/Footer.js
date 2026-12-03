"use client";

import Link from "next/link";
import Image from "next/image";
import { Download, MessageCircle, ArrowUpRight } from "lucide-react";
import InstagramIcon from "@/components/InstagramIcon";
import { SITE_CONFIG } from "@/config/site";
import { PRODUCTS } from "@/data/products";
import {
  getDynamicWhatsAppUrl,
  useSiteSettings,
} from "@/components/SiteSettingsProvider";

const DAY_LABELS = [
  ["monday", "Mon"],
  ["tuesday", "Tue"],
  ["wednesday", "Wed"],
  ["thursday", "Thu"],
  ["friday", "Fri"],
  ["saturday", "Sat"],
  ["sunday", "Sun"],
];

export default function Footer({ products = [], isUnavailable = false }) {
  const settings = useSiteSettings();
  const brandName = settings.business_name || SITE_CONFIG.name;
  const founder = settings.founder_name || SITE_CONFIG.founder;
  const instagramUrl = settings.instagram_url || SITE_CONFIG.instagramUrl;
  const facebookUrl = settings.facebook_url || "";
  const youtubeUrl = settings.youtube_url || "";
  const phoneDisplay = settings.business_phone || SITE_CONFIG.whatsappDisplay;
  const email = settings.business_email || "";
  const address = settings.business_address || "";
  const location = settings.business_location || "";
  const footerDesc =
    settings.footer_description ||
    `Handcrafted solid wood toys founded by ${founder}. Designed to inspire movement, imagination, and meaningful play for families and growing minds.`;
  const copyrightText =
    settings.copyright_text || `© 2026 ${brandName}. All rights reserved.`;
  const whatsappUrl = getDynamicWhatsAppUrl(settings);
  const showHours = Boolean(settings.show_business_hours && settings.business_hours);

  return (
    <footer className="border-t border-[#E6DDD0] bg-[#35251D] text-[#F8F5EF]">
      <div className="mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pb-14 lg:px-8">
        <div className="grid gap-10 md:grid-cols-12">
          {/* Brand Summary */}
          <div className="space-y-4 md:col-span-4">
            <Link href="/" className="inline-flex items-center gap-3">
              <div className="h-14 w-14 overflow-hidden rounded-xl bg-white p-1 shadow-xs">
                <Image
                  src={SITE_CONFIG.logo}
                  alt={`${brandName} official logo`}
                  width={56}
                  height={56}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="font-serif text-xl text-white">{brandName}</p>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#C69A6B]">
                  {SITE_CONFIG.tagline}
                </p>
              </div>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[#E3D8CA]">
              {footerDesc}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <a
                href={SITE_CONFIG.cataloguePdf}
                download={SITE_CONFIG.catalogueFileName}
                className="inline-flex items-center gap-2 rounded-full border border-[#6E5343] bg-[#453126] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#573E30]"
              >
                <Download className="h-3.5 w-3.5 text-[#C69A6B]" />
                Catalogue PDF
              </a>
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-[#6E5343] bg-[#453126] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#573E30]"
                >
                  <InstagramIcon className="h-3.5 w-3.5 text-[#C69A6B]" />
                  {SITE_CONFIG.instagramHandle}
                </a>
              )}
              {facebookUrl && (
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#6E5343] bg-[#453126] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#573E30]"
                >
                  Facebook <ArrowUpRight className="h-3 w-3" />
                </a>
              )}
              {youtubeUrl && (
                <a
                  href={youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[#6E5343] bg-[#453126] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#573E30]"
                >
                  YouTube <ArrowUpRight className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {/* Navigation */}
          <div className="md:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C69A6B]">
              Explore
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#E3D8CA]">
              <li>
                <Link href="/#collection" className="transition-colors hover:text-white">
                  Our Collection
                </Link>
              </li>
              <li>
                <Link href="/#custom-creations" className="transition-colors hover:text-white">
                  Custom Creations
                </Link>
              </li>
              <li>
                <Link href="/#instagram" className="transition-colors hover:text-white">
                  Instagram World
                </Link>
              </li>
              <li>
                <Link href="/#institutions" className="transition-colors hover:text-white">
                  Institutions
                </Link>
              </li>
              <li>
                <Link href="/#workshops" className="transition-colors hover:text-white">
                  Workshops
                </Link>
              </li>
              <li>
                <Link href="/#founder-story" className="transition-colors hover:text-white">
                  Founder Story
                </Link>
              </li>
            </ul>
          </div>

          {/* Products */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C69A6B]">
              Official Products
            </h3>
            {products.length === 0 ? (
              <p className="mt-4 text-sm text-[#D2C2B0]">
                {isUnavailable
                  ? "Catalogue temporarily unavailable."
                  : "Handcrafted collection coming soon."}
              </p>
            ) : (
              <ul className="mt-4 space-y-2 text-sm text-[#E3D8CA]">
                {products.map((product) => (
                  <li key={product.code || product.slug}>
                    <Link
                      href={`/products/${product.slug}`}
                      className="transition-colors hover:text-white"
                    >
                      {product.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Contact & Business Hours */}
          <div className="space-y-4 md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C69A6B]">
              Connect With Us
            </h3>
            <div className="space-y-2 text-sm text-[#E3D8CA]">
              {phoneDisplay && (
                <p>
                  WhatsApp:{" "}
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-white underline decoration-[#C69A6B]/60 underline-offset-4 hover:decoration-white"
                  >
                    {phoneDisplay}
                  </a>
                </p>
              )}
              {email && (
                <p>
                  Email:{" "}
                  <a
                    href={`mailto:${email}`}
                    className="font-medium text-white hover:underline"
                  >
                    {email}
                  </a>
                </p>
              )}
              {(address || location) && (
                <p className="text-xs leading-relaxed text-[#D2C2B0]">
                  {[address, location].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>

            {showHours && (
              <div className="rounded-xl border border-[#4B362B] bg-[#2D1F18] p-3 text-xs">
                <p className="font-semibold uppercase tracking-wider text-[#C69A6B]">
                  Business Hours
                </p>
                <ul className="mt-1.5 space-y-1 text-[#E3D8CA]">
                  {DAY_LABELS.map(([key, label]) => {
                    const day = settings.business_hours?.[key];
                    if (!day) return null;
                    return (
                      <li key={key} className="flex justify-between">
                        <span>{label}</span>
                        <span>
                          {day.closed
                            ? "Closed"
                            : `${day.open || ""} – ${day.close || ""}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4E6E54]"
            >
              <MessageCircle className="h-4 w-4" />
              Message on WhatsApp
            </a>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-[#4B362B] pt-6 text-xs text-[#B9A794] sm:flex-row">
          <p>{copyrightText}</p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Link
              href="/privacy-policy"
              className="text-[#E3D8CA] underline decoration-[#6E5343] underline-offset-4 transition-colors hover:text-white hover:decoration-white"
            >
              Privacy Policy
            </Link>
            <span aria-hidden="true">&bull;</span>
            <p>Handcrafted Solid Wood Toys &bull; Official Catalogue Edition</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
