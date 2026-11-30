"use client";

import Image from "next/image";
import {
  TreePine,
  HeartHandshake,
  Compass,
  Sparkles,
  Hammer,
  MessageCircle,
  School,
  Download,
} from "lucide-react";
import { FadeIn, StaggerGrid, StaggerItem } from "@/components/MotionPrimitives";
import { SITE_CONFIG } from "@/config/site";
import {
  getInstitutionalEnquiryUrl,
  getWorkshopEnquiryUrl,
  getWhatsAppUrl,
  trackWhatsAppEnquiry,
} from "@/lib/whatsapp";
import EnquiryModalTrigger from "@/components/EnquiryModalTrigger";
import PublicWorkshopsList from "@/components/PublicWorkshopsList";

const VALUES = [
  {
    icon: Hammer,
    title: "Thoughtfully Handcrafted",
    body: "Every piece is built with care, smooth rounded edges, and attention to durability and timeless function.",
  },
  {
    icon: TreePine,
    title: "Natural Materials",
    body: "Carefully selected solid wood, including Malai Vembu, celebrating natural wood grain while minimizing plastics.",
  },
  {
    icon: Compass,
    title: "Purposeful Play",
    body: "Montessori-inspired designs that strengthen balance, coordination, confidence, and open-ended exploration.",
  },
  {
    icon: Sparkles,
    title: "Creativity & Exploration",
    body: "Simple, versatile forms—from swings and balance beams to cubes and planks—that grow with every child.",
  },
  {
    icon: HeartHandshake,
    title: "Made With Care",
    body: "Child-safe, non-toxic and food-safe finishes wherever applicable, plus low-waste wood utilization.",
  },
];

export default function BrandSections({ initialWorkshops = null }) {
  return (
    <>
      {/* SECTION 7: WHY MOTHERWOOD */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <FadeIn>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
              Why MotherWood
            </p>
            <h2 className="mt-1.5 font-serif text-3xl text-[#35251D] sm:text-4xl">
              Crafted to Bring Nature Into Everyday Childhood
            </h2>
          </div>
        </FadeIn>

        <StaggerGrid className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {VALUES.map((val) => {
            const Icon = val.icon;
            return (
              <StaggerItem
                key={val.title}
                className="rounded-2xl border border-[#E6DDD0] bg-white p-6 transition-colors hover:border-[#C69A6B]"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0E9DE] text-[#405B45]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-serif text-lg text-[#35251D]">
                  {val.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5C4E43]">
                  {val.body}
                </p>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </section>

      {/* SECTION 8: INSTITUTIONAL SOLUTIONS */}
      <section
        id="institutions"
        className="border-y border-[#E6DDD0] bg-[#405B45] py-16 text-[#F8F5EF] lg:py-24"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <FadeIn>
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C69A6B]">
                <School className="h-4 w-4" />
                Institutional Solutions
              </p>
              <h2 className="mt-2 font-serif text-3xl leading-tight text-white sm:text-4xl">
                Thoughtful Play Spaces for Growing Minds.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#E3EBE4]">
                We partner with Montessori schools, preschools, daycare centres,
                and educational institutions to furnish movement-rich, tactile
                learning environments in solid wood.
              </p>
            </FadeIn>

            <FadeIn delay={0.1}>
              <ul className="grid grid-cols-1 gap-2.5 text-sm text-[#F0E9DE] sm:grid-cols-2">
                <li className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5">
                  Montessori Schools
                </li>
                <li className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5">
                  Preschools &amp; Kindergartens
                </li>
                <li className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5">
                  Daycare Centres
                </li>
                <li className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5">
                  Educational Institutions
                </li>
              </ul>
            </FadeIn>

            <FadeIn delay={0.15}>
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={getInstitutionalEnquiryUrl("Institutional Play Space")}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackWhatsAppEnquiry("institutions", "institutional_enquiry")
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-semibold text-[#35251D] shadow-xs transition-colors hover:bg-[#F0E9DE] sm:text-sm"
                >
                  <MessageCircle className="h-4 w-4 text-[#405B45]" />
                  Institutional Enquiry
                </a>
                <a
                  href={getInstitutionalEnquiryUrl("Customized Institutional Products")}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackWhatsAppEnquiry("institutions", "custom_institutional")
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/10 sm:text-sm"
                >
                  Customized Product Enquiry
                </a>
                <EnquiryModalTrigger
                  buttonLabel="Submit Institutional Enquiry"
                  enquiryType="INSTITUTIONAL"
                  source="institutions_section"
                  defaultMessage="We are an educational institution / preschool interested in MotherWood solid wood play equipment."
                  buttonClassName="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:text-sm"
                />
                <a
                  href={getInstitutionalEnquiryUrl("Bulk Order")}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackWhatsAppEnquiry("institutions", "bulk_order")
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/10 sm:text-sm"
                >
                  Bulk Order Enquiry
                </a>
              </div>
            </FadeIn>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:col-span-6">
            <FadeIn delay={0.1}>
              <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-white/15 bg-[#35251D]">
                <Image
                  src="/images/products/balance-beam/balance-beam-1.jpg"
                  alt="Modular wooden balance beam in an active play space"
                  width={896}
                  height={1344}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 24vw"
                />
              </div>
            </FadeIn>
            <FadeIn delay={0.18} className="pt-6">
              <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-white/15 bg-[#35251D]">
                <Image
                  src="/images/products/play-gym/play-gym-2.jpg"
                  alt="Foldable A-frame wooden play gym for early learning spaces"
                  width={1344}
                  height={1836}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 24vw"
                />
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      {/* SECTION 9: WORKSHOPS */}
      <section
        id="workshops"
        className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="order-2 grid grid-cols-2 gap-4 lg:order-1 lg:col-span-6">
            <FadeIn>
              <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]">
                <Image
                  src="/images/products/cubes-and-planks/cubes-and-planks-1.jpg"
                  alt="Child building and exploring wooden blocks"
                  width={672}
                  height={896}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 24vw"
                />
              </div>
            </FadeIn>
            <FadeIn delay={0.1} className="pt-6">
              <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]">
                <Image
                  src="/images/products/doll-house/doll-house-2.jpg"
                  alt="Child engaged in hands-on wooden play"
                  width={540}
                  height={960}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 24vw"
                />
              </div>
            </FadeIn>
          </div>

          <div className="order-1 space-y-5 lg:order-2 lg:col-span-6">
            <FadeIn>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B86D4D]">
                Woodworking Workshops
              </p>
              <h2 className="mt-1.5 font-serif text-3xl leading-tight text-[#35251D] sm:text-4xl">
                Learn. Create. Build With Your Hands.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#4A3B32]">
                Our philosophy extends beyond manufacturing products. Through
                guided woodworking workshops for children and families, we
                encourage young minds to build, create, solve problems, and
                develop confidence using real tools in a safe and guided
                environment.
              </p>
            </FadeIn>

            <FadeIn delay={0.1}>
              <div className="grid gap-3 rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]/60 p-5 sm:grid-cols-2">
                <div>
                  <p className="font-serif text-base text-[#35251D]">
                    What Participants Experience
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C4E43]">
                    Hands-on woodworking with real tools in a safe, guided
                    setting that builds practical skills and lasting family
                    memories.
                  </p>
                </div>
                <div>
                  <p className="font-serif text-base text-[#35251D]">
                    For Children &amp; Families
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C4E43]">
                    Reach out on WhatsApp to learn about upcoming workshop
                    sessions or to request a private family or school session.
                  </p>
                </div>
              </div>
            </FadeIn>

            <FadeIn delay={0.15}>
              <div className="pt-1">
                <a
                  href={getWorkshopEnquiryUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackWhatsAppEnquiry("workshops", "workshop_enquiry")}
                  className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-7 py-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#324937]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Enquire About Workshops
                </a>
              </div>
            </FadeIn>
          </div>
        </div>

        <PublicWorkshopsList initialWorkshops={initialWorkshops} />
      </section>

      {/* SECTION 10: FOUNDER STORY */}
      <section
        id="founder-story"
        className="border-t border-[#E6DDD0] bg-[#F0E9DE]/70 py-16 lg:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <div className="grid items-center gap-10 rounded-3xl border border-[#E6DDD0] bg-white p-7 shadow-xs sm:p-10 lg:grid-cols-12 lg:p-14">
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F8F5EF] p-8 lg:col-span-4">
                <Image
                  src={SITE_CONFIG.logo}
                  alt={`${SITE_CONFIG.name} Official Logo`}
                  width={220}
                  height={220}
                  loading="lazy"
                  className="h-auto w-44 object-contain sm:w-52"
                />
                <p className="mt-4 text-center text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
                  Founded by {SITE_CONFIG.founder}
                </p>
              </div>

              <div className="space-y-4 lg:col-span-8">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B86D4D]">
                  Founder Story
                </p>
                <h2 className="font-serif text-3xl leading-tight text-[#35251D] sm:text-4xl">
                  From a Mother&apos;s Handmade Swing to a Craft Community
                </h2>
                <p className="text-base leading-relaxed text-[#4A3B32]">
                  MotherWood Toys was born from a simple belief—that childhood
                  should be filled with movement, imagination, and meaningful
                  play. What began as founder Bharathi&apos;s personal project as
                  a self-taught woodworker to build a safe wooden swing for her
                  daughter has grown into a brand trusted by families who value
                  quality, safety, and open-ended play.
                </p>
                <p className="text-base leading-relaxed text-[#4A3B32]">
                  Every MotherWood product is thoughtfully handcrafted using
                  carefully selected solid wood, celebrating the natural beauty
                  of every grain. We believe that the simplest toys often create
                  the richest childhood experiences—crafted with care, built to
                  last, and designed to grow with every child.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <a
                    href={SITE_CONFIG.cataloguePdf}
                    download={SITE_CONFIG.catalogueFileName}
                    className="inline-flex items-center gap-2 rounded-full border border-[#C69A6B] bg-[#F8F5EF] px-5 py-2.5 text-xs font-semibold text-[#35251D] transition-colors hover:bg-[#F0E9DE] sm:text-sm"
                  >
                    <Download className="h-4 w-4 text-[#B86D4D]" />
                    Download Official Catalogue
                  </a>
                  <a
                    href={getWhatsAppUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackWhatsAppEnquiry("founder_story")}
                    className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937] sm:text-sm"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Connect With Us
                  </a>
                </div>
              </div>
            </div>
          </FadeIn>
        </div>
      </section>
    </>
  );
}

