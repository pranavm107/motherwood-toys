import Link from "next/link";
import Image from "next/image";
import { Download, MessageCircle, ArrowUpRight } from "lucide-react";
import InstagramIcon from "@/components/InstagramIcon";
import { SITE_CONFIG } from "@/config/site";
import { PRODUCTS } from "@/data/products";
import { getWhatsAppUrl } from "@/lib/whatsapp";

export default function Footer() {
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
                  alt={`${SITE_CONFIG.name} official logo`}
                  width={56}
                  height={56}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="font-serif text-xl text-white">{SITE_CONFIG.name}</p>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#C69A6B]">
                  {SITE_CONFIG.tagline}
                </p>
              </div>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[#E3D8CA]">
              Handcrafted solid wood toys founded by {SITE_CONFIG.founder}.
              Designed to inspire movement, imagination, and meaningful play for
              families and growing minds.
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
              <a
                href={SITE_CONFIG.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-[#6E5343] bg-[#453126] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#573E30]"
              >
                <InstagramIcon className="h-3.5 w-3.5 text-[#C69A6B]" />
                {SITE_CONFIG.instagramHandle}
              </a>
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
            <ul className="mt-4 space-y-2 text-sm text-[#E3D8CA]">
              {PRODUCTS.map((product) => (
                <li key={product.code}>
                  <Link
                    href={`/products/${product.slug}`}
                    className="transition-colors hover:text-white"
                  >
                    {product.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact & Policies */}
          <div className="space-y-4 md:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C69A6B]">
              Connect With Us
            </h3>
            <div className="space-y-2 text-sm text-[#E3D8CA]">
              <p>
                WhatsApp:{" "}
                <a
                  href={getWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-white underline decoration-[#C69A6B]/60 underline-offset-4 hover:decoration-white"
                >
                  {SITE_CONFIG.whatsappDisplay}
                </a>
              </p>
              <p>
                Instagram:{" "}
                <a
                  href={SITE_CONFIG.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-white hover:underline"
                >
                  {SITE_CONFIG.instagramHandle}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </p>
            </div>
            <a
              href={getWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4E6E54]"
            >
              <MessageCircle className="h-4 w-4" />
              Message on WhatsApp
            </a>
            <p className="pt-2 text-xs leading-relaxed text-[#B9A794]">
              Handcrafted in small batches. Custom orders, pricing, and delivery
              timelines are confirmed individually via WhatsApp.
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-[#4B362B] pt-6 text-xs text-[#B9A794] sm:flex-row">
          <p>&copy; 2026 {SITE_CONFIG.name}. All rights reserved.</p>
          <p>Handcrafted Solid Wood Toys &bull; Official Catalogue Edition</p>
        </div>
      </div>
    </footer>
  );
}
