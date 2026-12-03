import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Users,
  ExternalLink,
  Hammer,
  Wrench,
  Gift,
  ShieldCheck,
  Coffee,
  Info,
  Backpack,
  Tag,
} from "lucide-react";
import { getCachedPublicWorkshopBySlug } from "@/lib/appwrite/cachedPublic";
import { SITE_CONFIG } from "@/config/site";
import WorkshopRegisterButton from "@/components/WorkshopRegisterButton";

function formatEventDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function formatParentParticipation(value) {
  if (!value) return null;
  const map = {
    independent: "Independent (child participates independently)",
    parent_optional: "Parent optional",
    parent_accompanied: "Parent accompanied",
    parent_required: "Parent participation required",
    family: "Family participation",
  };
  return map[value] || value.replace(/_/g, " ");
}

function formatAgeRange(minAge, maxAge) {
  if (minAge != null && maxAge != null) return `Ages ${minAge}–${maxAge} yrs`;
  if (minAge != null) return `Ages ${minAge}+ yrs`;
  if (maxAge != null) return `Up to ${maxAge} yrs`;
  return null;
}

function getEarlyBirdStatus(opt) {
  if (!opt || opt.earlyBirdAmount == null || !opt.earlyBirdClosingAt) {
    return { active: false, effectiveAmount: Number(opt?.amount ?? 0) };
  }
  const closingMs = new Date(opt.earlyBirdClosingAt).getTime();
  const active = Number.isFinite(closingMs) && closingMs > Date.now();
  return {
    active,
    effectiveAmount: active
      ? Number(opt.earlyBirdAmount)
      : Number(opt.amount ?? 0),
  };
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  let workshop = null;
  try {
    workshop = await getCachedPublicWorkshopBySlug(slug);
  } catch {
    workshop = null;
  }

  if (!workshop) {
    return {
      title: "Workshop Not Found",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const description =
    workshop.shortDescription ||
    workshop.description ||
    `Hands-on woodworking workshop by ${SITE_CONFIG.name}.`;

  return {
    title: workshop.title,
    description,
    alternates: {
      canonical: `/workshops/${workshop.slug}`,
    },
    openGraph: {
      title: `${workshop.title} — ${SITE_CONFIG.name}`,
      description,
      ...(workshop.imageUrl
        ? {
            images: [
              {
                url: workshop.imageUrl,
                alt: workshop.title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: `${workshop.title} — ${SITE_CONFIG.name}`,
      description,
      ...(workshop.imageUrl ? { images: [workshop.imageUrl] } : {}),
    },
  };
}

function WorkshopDetailSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 lg:px-8 lg:pt-12">
      <div className="mb-8 h-5 w-48 animate-pulse rounded-full bg-[#E6DDD0]" />
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="aspect-[16/10] animate-pulse rounded-3xl bg-[#F0E9DE] lg:col-span-6" />
        <div className="space-y-4 lg:col-span-6">
          <div className="h-6 w-36 animate-pulse rounded-full bg-[#E6DDD0]" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[#E6DDD0]" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-[#F0E9DE]" />
        </div>
      </div>
    </div>
  );
}

async function WorkshopDetailContent({ params }) {
  const { slug } = await params;

  let workshop = null;
  try {
    workshop = await getCachedPublicWorkshopBySlug(slug);
  } catch {
    workshop = null;
  }

  if (!workshop) {
    notFound();
  }

  const batches = Array.isArray(workshop.batches) ? workshop.batches : [];
  const pricingOptions = Array.isArray(workshop.pricingOptions)
    ? workshop.pricingOptions
    : [];
  const galleryImages = Array.isArray(workshop.images) ? workshop.images : [];
  const hasBatches = batches.length > 0;

  const totalBatchSeatsRemaining = hasBatches
    ? batches.reduce(
        (sum, b) =>
          b.isActive !== false
            ? sum + Math.max(0, Number(b.capacity ?? 0) - Number(b.seatsBooked ?? 0))
            : sum,
        0
      )
    : workshop.seatsRemaining;

  const totalBatchCapacity = hasBatches
    ? batches.reduce(
        (sum, b) => (b.isActive !== false ? sum + Number(b.capacity ?? 0) : sum),
        0
      )
    : workshop.capacity;

  const missingBatchPricing = hasBatches && pricingOptions.length === 0;
  const canRegister =
    !workshop.isPast &&
    !workshop.isFull &&
    workshop.showRegistrationButton !== false &&
    !missingBatchPricing &&
    totalBatchSeatsRemaining > 0;

  let registerLabel = "Register Now";
  if (workshop.isPast) {
    registerLabel = "Workshop Ended";
  } else if (workshop.isFull || totalBatchSeatsRemaining <= 0) {
    registerLabel = "Seats Full";
  } else if (workshop.showRegistrationButton === false || missingBatchPricing) {
    registerLabel = "Registration Unavailable";
  }

  const lowestPrice =
    pricingOptions.length > 0
      ? Math.min(...pricingOptions.map((o) => getEarlyBirdStatus(o).effectiveAmount))
      : workshop.price;

  const cityState = [workshop.city, workshop.state].filter(Boolean).join(", ");

  const experienceItems = [
    {
      key: "activitiesIncluded",
      label: "Activities Included",
      value: workshop.activitiesIncluded,
      icon: Hammer,
    },
    {
      key: "toolsAndMaterials",
      label: "Tools & Materials",
      value: workshop.toolsAndMaterials,
      icon: Wrench,
    },
    {
      key: "takeHomeProject",
      label: "Take-Home Project",
      value: workshop.takeHomeProject,
      icon: Gift,
    },
    {
      key: "safetyInformation",
      label: "Safety Information",
      value: workshop.safetyInformation,
      icon: ShieldCheck,
    },
    {
      key: "refreshmentsIncluded",
      label: "Refreshments",
      value: workshop.refreshmentsIncluded,
      icon: Coffee,
    },
    {
      key: "parentInstructions",
      label: "Parent Instructions",
      value: workshop.parentInstructions,
      icon: Info,
    },
    {
      key: "itemsToBring",
      label: "Items to Bring",
      value: workshop.itemsToBring,
      icon: Backpack,
    },
  ].filter((item) => Boolean(item.value));

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 lg:px-8 lg:pt-12">
      {/* Breadcrumb */}
      <nav className="mb-8 flex items-center gap-2 text-sm text-[#6B5A4E]">
        <Link
          href="/workshops"
          className="inline-flex items-center gap-1.5 font-medium text-[#35251D] transition-colors hover:text-[#405B45]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Workshops
        </Link>
        <span>/</span>
        <span className="truncate text-[#B86D4D]">{workshop.title}</span>
      </nav>

      {/* Hero Section */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Media Column */}
        <div className="space-y-4 lg:col-span-6">
          {workshop.imageUrl ? (
            <div className="relative aspect-[16/11] w-full overflow-hidden rounded-3xl border border-[#E6DDD0] bg-[#F0E9DE]">
              <Image
                src={workshop.imageUrl}
                alt={workshop.title}
                width={1000}
                height={688}
                className="h-full w-full object-cover"
                priority
              />
            </div>
          ) : (
            <div className="flex aspect-[16/11] w-full flex-col items-center justify-center rounded-3xl border border-[#E6DDD0] bg-[#F0E9DE] p-6 text-center">
              <Hammer className="h-10 w-10 text-[#405B45]/50" />
              <p className="mt-3 font-serif text-lg text-[#35251D]">
                MotherWood Workshop
              </p>
              <p className="mt-1 text-xs text-[#6B5A4E]">
                Hands-on woodworking experience
              </p>
            </div>
          )}

          {galleryImages.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {galleryImages.map((img) => (
                <div
                  key={img.$id || img.fileId}
                  className="relative aspect-square overflow-hidden rounded-xl border border-[#E6DDD0] bg-[#F0E9DE]"
                >
                  <Image
                    src={img.url}
                    alt={img.altText || workshop.title}
                    width={300}
                    height={300}
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Core Info Column */}
        <div className="space-y-5 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            {workshop.category && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F5ECE0] px-3 py-1 text-xs font-semibold text-[#8C5A32]">
                <Tag className="h-3 w-3" />
                {workshop.category}
              </span>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                workshop.isPast
                  ? "bg-[#E6DDD0] text-[#5C4E43]"
                  : canRegister
                    ? "bg-[#405B45]/12 text-[#405B45]"
                    : "bg-[#B86D4D]/15 text-[#B86D4D]"
              }`}
            >
              {workshop.isPast
                ? "Completed"
                : workshop.registrationAvailability || "Open"}
            </span>
          </div>

          <div>
            <h1 className="font-serif text-3xl font-bold text-[#35251D] sm:text-4xl">
              {workshop.title}
            </h1>
            {lowestPrice > 0 && (
              <p className="mt-2 font-serif text-2xl font-semibold text-[#405B45]">
                {pricingOptions.length > 1 ? "From " : ""}₹
                {lowestPrice.toLocaleString("en-IN")}
              </p>
            )}
          </div>

          {workshop.shortDescription && (
            <p className="text-base font-medium leading-relaxed text-[#4A3B32]">
              {workshop.shortDescription}
            </p>
          )}

          {workshop.description && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-[#5C4E43]">
              {workshop.description}
            </p>
          )}

          {/* Key Logistics Card */}
          <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs">
            <dl className="space-y-3 text-sm text-[#4A3B32]">
              {workshop.eventDate && (
                <div className="flex items-start gap-3">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#405B45]" />
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#7C634E]">
                      Event Date
                    </dt>
                    <dd className="font-medium text-[#35251D]">
                      {formatEventDate(workshop.eventDate)}
                    </dd>
                  </div>
                </div>
              )}

              {(workshop.startTime || workshop.endTime) && (
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#405B45]" />
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#7C634E]">
                      Timings
                    </dt>
                    <dd className="font-medium text-[#35251D]">
                      {workshop.startTime}
                      {workshop.endTime ? ` – ${workshop.endTime}` : ""}
                    </dd>
                  </div>
                </div>
              )}

              {(workshop.venueName || workshop.fullAddress || workshop.location || cityState) && (
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#B86D4D]" />
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#7C634E]">
                      Venue
                    </dt>
                    <dd className="space-y-0.5 font-medium text-[#35251D]">
                      {workshop.venueName && <p>{workshop.venueName}</p>}
                      {(workshop.fullAddress || workshop.location) && (
                        <p className="font-normal text-[#5C4E43]">
                          {workshop.fullAddress || workshop.location}
                        </p>
                      )}
                      {cityState && (
                        <p className="text-xs text-[#6B5A4E]">{cityState}</p>
                      )}
                      {workshop.googleMapsUrl && (
                        <a
                          href={workshop.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#405B45] hover:underline"
                        >
                          Open in Google Maps
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </dd>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-3">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#405B45]" />
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[#7C634E]">
                    Availability
                  </dt>
                  <dd className="font-medium text-[#35251D]">
                    {workshop.isPast
                      ? "Session completed"
                      : totalBatchSeatsRemaining <= 0
                        ? "Fully booked"
                        : `${totalBatchSeatsRemaining} of ${totalBatchCapacity} seats available`}
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <WorkshopRegisterButton
              workshop={workshop}
              disabled={!canRegister}
              label={registerLabel}
            />
            {!canRegister && !workshop.isPast && (
              <p className="text-xs text-[#6B5A4E]">
                Online registration is currently unavailable for this workshop.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Batches & Pricing Section */}
      {(hasBatches || pricingOptions.length > 0) && (
        <section className="mt-14 grid gap-8 lg:grid-cols-12">
          {hasBatches && (
            <div className={pricingOptions.length > 0 ? "lg:col-span-7" : "lg:col-span-12"}>
              <h2 className="font-serif text-2xl text-[#35251D]">
                Available Batches
              </h2>
              <div className="mt-4 space-y-4">
                {batches.map((batch) => {
                  const batchRemaining = Math.max(
                    0,
                    Number(batch.capacity ?? 0) - Number(batch.seatsBooked ?? 0)
                  );
                  const batchClosed =
                    workshop.isPast ||
                    batch.isActive === false ||
                    batchRemaining === 0 ||
                    missingBatchPricing ||
                    workshop.showRegistrationButton === false;
                  const ageRange = formatAgeRange(
                    batch.minimumAge,
                    batch.maximumAge
                  );
                  const parentReq = formatParentParticipation(
                    batch.parentParticipation
                  );

                  return (
                    <div
                      key={batch.$id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <h3 className="font-serif text-lg font-semibold text-[#35251D]">
                          {batch.batchName}
                        </h3>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5C4E43]">
                          {(batch.eventDate || workshop.eventDate) && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-[#405B45]" />
                              {formatEventDate(batch.eventDate || workshop.eventDate)}
                            </span>
                          )}
                          {(batch.startTime || batch.endTime) && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[#405B45]" />
                              {batch.startTime}
                              {batch.endTime ? ` – ${batch.endTime}` : ""}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-[#405B45]" />
                            {batchRemaining} of {batch.capacity} seats left
                          </span>
                        </div>
                        {(ageRange || parentReq) && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {ageRange && (
                              <span className="rounded-full bg-[#F5ECE0] px-2.5 py-0.5 text-[11px] font-medium text-[#8C5A32]">
                                {ageRange}
                              </span>
                            )}
                            {parentReq && (
                              <span className="rounded-full bg-[#F0E9DE] px-2.5 py-0.5 text-[11px] font-medium text-[#4A3B32]">
                                {parentReq}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <WorkshopRegisterButton
                        workshop={workshop}
                        initialBatchId={batch.$id}
                        disabled={batchClosed}
                        label={
                          workshop.isPast
                            ? "Ended"
                            : batchRemaining === 0
                              ? "Full"
                              : "Select Batch"
                        }
                        className="shrink-0 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937] disabled:cursor-not-allowed disabled:bg-[#DFD4C4] disabled:text-[#6B5A4E]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {pricingOptions.length > 0 && (
            <div className={hasBatches ? "lg:col-span-5" : "lg:col-span-12"}>
              <h2 className="font-serif text-2xl text-[#35251D]">
                Pricing Packages
              </h2>
              <div className="mt-4 space-y-4">
                {pricingOptions.map((opt) => {
                  const eb = getEarlyBirdStatus(opt);
                  return (
                    <div
                      key={opt.$id}
                      className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-serif text-lg font-semibold text-[#35251D]">
                            {opt.optionName}
                          </h3>
                          <p className="mt-0.5 text-xs text-[#6B5A4E]">
                            Includes {opt.includedChildren ?? 1} child
                            {(opt.includedChildren ?? 1) > 1 ? "ren" : ""}
                            {opt.includedAdults > 0
                              ? `, ${opt.includedAdults} adult${
                                  opt.includedAdults > 1 ? "s" : ""
                                }`
                              : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-serif text-xl font-bold text-[#405B45]">
                            ₹{eb.effectiveAmount.toLocaleString("en-IN")}
                          </p>
                          {eb.active && (
                            <p className="text-xs text-[#6B5A4E] line-through">
                              ₹{Number(opt.amount).toLocaleString("en-IN")}
                            </p>
                          )}
                        </div>
                      </div>

                      {eb.active && (
                        <p className="mt-2 inline-block rounded-full bg-[#405B45]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#405B45]">
                          Early-bird price until{" "}
                          {formatShortDate(opt.earlyBirdClosingAt)}
                        </p>
                      )}

                      {opt.description && (
                        <p className="mt-2 text-xs leading-relaxed text-[#5C4E43]">
                          {opt.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Workshop Experience Details */}
      {experienceItems.length > 0 && (
        <section className="mt-14">
          <h2 className="font-serif text-2xl text-[#35251D]">
            Workshop Experience
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {experienceItems.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.key}
                  className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F0E9DE] text-[#405B45]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="font-serif text-lg text-[#35251D]">
                      {item.label}
                    </h3>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#5C4E43]">
                    {item.value}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export default function WorkshopDetailPage({ params }) {
  return (
    <Suspense fallback={<WorkshopDetailSkeleton />}>
      <WorkshopDetailContent params={params} />
    </Suspense>
  );
}

