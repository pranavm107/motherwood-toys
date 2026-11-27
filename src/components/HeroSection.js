"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { HeroReveal } from "@/components/MotionPrimitives";
import { useSiteSettings } from "@/components/SiteSettingsProvider";

export default function HeroSection() {
  const settings = useSiteSettings();
  const heroHeading = settings.hero_heading || "Little Hands. Big Imagination.";
  const heroDescription =
    settings.hero_description ||
    "Thoughtfully handcrafted wooden toys that inspire movement, creativity and meaningful play.";
  const primaryCtaText = settings.primary_cta_text || "Explore Our Collection";
  const primaryCtaUrl = settings.primary_cta_url || "#collection";
  const secondaryCtaText =
    settings.secondary_cta_text || "Create Your Custom Design";
  const secondaryCtaUrl = settings.secondary_cta_url || "#custom-creations";
  return (
    <section className="relative overflow-hidden border-b border-[#E6DDD0] bg-[#F8F5EF]">
      <div className="mx-auto grid max-w-7xl items-center gap-5 px-4 pb-9 pt-4 sm:gap-8 sm:px-6 sm:pt-8 md:py-14 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-20">
        {/* Image-first on mobile (compact height so headline & primary CTA fit above fold), right editorial composition on desktop */}
        <div className="order-1 lg:order-2 lg:col-span-6">
          <HeroReveal delay={0.06} y={16}>
            <div className="grid grid-cols-12 gap-2.5 sm:gap-4">
              <Link
                href="/products/montessori-inspired-swing"
                className="group relative col-span-7 aspect-[4/4.3] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] shadow-xs sm:aspect-[3/4]"
              >
                <Image
                  src="/images/products/montessori-swing/montessori-swing-1.jpg"
                  alt="Child seated on the MotherWood Montessori Inspired Swing"
                  width={896}
                  height={1344}
                  priority
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  sizes="(max-width: 1024px) 58vw, 28vw"
                />
              </Link>

              <div className="col-span-5 flex flex-col gap-2.5 sm:gap-4">
                <Link
                  href="/products/play-gym"
                  className="group relative aspect-[4/3.6] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] shadow-xs sm:aspect-[4/4.3]"
                >
                  <Image
                    src="/images/products/play-gym/play-gym-1.jpg"
                    alt="MotherWood handcrafted wooden Play Gym"
                    width={896}
                    height={1344}
                    priority
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    sizes="(max-width: 1024px) 40vw, 20vw"
                  />
                </Link>
                <Link
                  href="/products/balance-beam"
                  className="group relative flex-1 overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE] shadow-xs"
                >
                  <Image
                    src="/images/products/balance-beam/balance-beam-2.jpg"
                    alt="Interlocking solid wood Balance Beam craftsmanship"
                    width={1078}
                    height={1635}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    sizes="(max-width: 1024px) 40vw, 20vw"
                  />
                </Link>
              </div>
            </div>
          </HeroReveal>
        </div>

        {/* Copy & CTAs */}
        <div className="order-2 space-y-4 sm:space-y-6 lg:order-1 lg:col-span-6">
          <HeroReveal delay={0}>
            <p className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] bg-[#F0E9DE] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#405B45] sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-[11px]">
              <Sparkles className="h-3 w-3 text-[#B86D4D] sm:h-3.5 sm:w-3.5" />
              Handcrafted Solid Wood Toys
            </p>
          </HeroReveal>

          <HeroReveal delay={0.06}>
            <h1 className="font-serif text-[2rem] leading-[1.08] tracking-tight text-[#35251D] sm:text-5xl lg:text-[3.6rem]">
              {heroHeading}
            </h1>
          </HeroReveal>

          <HeroReveal delay={0.12}>
            <p className="max-w-lg text-sm leading-relaxed text-[#4A3B32] sm:text-lg">
              {heroDescription}
            </p>
          </HeroReveal>

          <HeroReveal delay={0.18}>
            <div className="flex flex-col gap-2.5 pt-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:pt-1">
              <a
                href={primaryCtaUrl}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#324937] sm:px-7 sm:py-3.5"
              >
                {primaryCtaText}
                <ArrowRight className="h-4 w-4" />
              </a>

              <a
                href={secondaryCtaUrl}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C69A6B] bg-white px-6 py-3 text-sm font-semibold text-[#35251D] transition-all hover:bg-[#F0E9DE] sm:px-7 sm:py-3.5"
              >
                {secondaryCtaText}
              </a>
            </div>
          </HeroReveal>

          <HeroReveal delay={0.24}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[#E6DDD0] pt-4 text-[11px] font-medium text-[#6B5A4E] sm:gap-x-6 sm:pt-5 sm:text-xs">
              <span>Solid Malai Vembu &amp; Natural Wood</span>
              <span className="hidden h-1 w-1 rounded-full bg-[#C69A6B] sm:inline-block" />
              <span>Child-Safe Non-Toxic Finishes</span>
              <span className="hidden h-1 w-1 rounded-full bg-[#C69A6B] sm:inline-block" />
              <span>Custom &amp; Institutional Orders</span>
            </div>
          </HeroReveal>
        </div>
      </div>
    </section>
  );
}
