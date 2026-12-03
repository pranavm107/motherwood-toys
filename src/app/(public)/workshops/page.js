import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { getCachedPublicWorkshops } from "@/lib/appwrite/cachedPublic";
import PublicWorkshopsList from "@/components/PublicWorkshopsList";

export const metadata = {
  title: "Workshops",
  description:
    "Hands-on woodworking and carpentry workshops for kids and families by MotherWood Toys.",
  alternates: {
    canonical: "/workshops",
  },
};

async function WorkshopsListContent() {
  let workshops = [];
  try {
    workshops = await getCachedPublicWorkshops();
  } catch {
    workshops = [];
  }

  if (workshops.length === 0) {
    return (
      <div className="mt-10 rounded-2xl border border-[#E6DDD0] bg-white p-8 text-center">
        <p className="font-serif text-xl text-[#35251D]">
          No workshops are currently listed
        </p>
        <p className="mt-2 text-sm text-[#5C4E43]">
          Check back soon for upcoming hands-on woodworking sessions.
        </p>
      </div>
    );
  }

  return <PublicWorkshopsList initialWorkshops={workshops} />;
}

export default function WorkshopsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:px-8 lg:pt-12">
      <nav className="mb-6 flex items-center gap-2 text-sm text-[#6B5A4E]">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-medium text-[#35251D] transition-colors hover:text-[#405B45]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>
        <span>/</span>
        <span className="text-[#B86D4D]">Workshops</span>
      </nav>

      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
          MotherWood Experiences
        </p>
        <h1 className="mt-1.5 font-serif text-3xl text-[#35251D] sm:text-4xl">
          Hands-On Woodworking Workshops
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#5C4E43]">
          Explore our upcoming and past woodworking sessions designed to spark
          creativity, focus, and confidence with real tools and natural wood.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="mt-10 flex items-center gap-2 text-xs text-[#6B5A4E]">
            <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
            Loading workshops...
          </div>
        }
      >
        <WorkshopsListContent />
      </Suspense>
    </div>
  );
}

