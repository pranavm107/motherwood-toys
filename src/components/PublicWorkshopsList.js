"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Loader2,
  ArrowRight,
} from "lucide-react";
import WorkshopRegistrationModal from "@/components/WorkshopRegistrationModal";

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

export default function PublicWorkshopsList({ initialWorkshops = null }) {
  const hasInitialWorkshops = Array.isArray(initialWorkshops);
  const [workshops, setWorkshops] = useState(
    hasInitialWorkshops ? initialWorkshops : []
  );
  const [loading, setLoading] = useState(!hasInitialWorkshops);
  const [selectedWorkshop, setSelectedWorkshop] = useState(null);

  const loadWorkshops = () => {
    fetch("/api/workshops")
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.workshops)) {
          setWorkshops(data.workshops);
        }
      })
      .catch(() => {
        // Gracefully keep empty list if unavailable
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (hasInitialWorkshops) return;
    loadWorkshops();
  }, [hasInitialWorkshops]);

  if (loading) {
    return (
      <div className="mt-8 flex items-center gap-2 text-xs text-[#6B5A4E]">
        <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
        Checking upcoming workshops...
      </div>
    );
  }

  if (workshops.length === 0) {
    return null;
  }

  return (
    <div className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-2xl text-[#35251D]">
          Published Workshop Sessions
        </h3>
        <Link
          href="/workshops"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#405B45] hover:underline"
        >
          View all workshops
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="mt-5 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {workshops.map((ws) => {
          const closed =
            ws.isPast || ws.isFull || ws.showRegistrationButton === false;
          const detailHref = `/workshops/${encodeURIComponent(ws.slug)}`;
          return (
            <article
              key={ws.$id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white shadow-2xs transition-colors hover:border-[#C69A6B]"
            >
              {ws.imageUrl && (
                <Link
                  href={detailHref}
                  className="relative block aspect-[16/10] w-full overflow-hidden bg-[#F0E9DE]"
                >
                  <Image
                    src={ws.imageUrl}
                    alt={ws.title}
                    width={800}
                    height={500}
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                  />
                </Link>
              )}

              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <Link href={detailHref} className="group">
                    <h4 className="font-serif text-xl text-[#35251D] transition-colors group-hover:text-[#405B45]">
                      {ws.title}
                    </h4>
                  </Link>
                  {ws.price > 0 && (
                    <span className="shrink-0 font-serif text-base font-semibold text-[#405B45]">
                      ₹{ws.price.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>

                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-[#5C4E43]">
                  {ws.shortDescription || ws.description}
                </p>

                <div className="mt-4 space-y-1.5 border-t border-[#F0E9DE] pt-3 text-xs text-[#4A3B32]">
                  {ws.eventDate && (
                    <p className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-[#405B45]" />
                      {formatEventDate(ws.eventDate)}
                    </p>
                  )}
                  {(ws.startTime || ws.endTime) && (
                    <p className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-[#405B45]" />
                      {ws.startTime}
                      {ws.endTime ? ` – ${ws.endTime}` : ""}
                    </p>
                  )}
                  {(ws.venueName || ws.location) && (
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-[#B86D4D]" />
                      {ws.venueName || ws.location}
                    </p>
                  )}
                  <p className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-[#405B45]" />
                    {ws.isPast
                      ? "Session completed"
                      : ws.isFull
                        ? "Fully booked"
                        : `${ws.seatsRemaining} of ${ws.capacity} seats available`}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Link
                    href={detailHref}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-[#DFD4C4] bg-[#F8F5EF] py-2.5 text-xs font-semibold text-[#35251D] transition-colors hover:border-[#405B45] hover:text-[#405B45]"
                  >
                    View Details
                  </Link>
                  <button
                    type="button"
                    disabled={closed}
                    onClick={() => setSelectedWorkshop(ws)}
                    className="flex-1 rounded-full bg-[#405B45] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937] disabled:cursor-not-allowed disabled:bg-[#DFD4C4] disabled:text-[#6B5A4E]"
                  >
                    {ws.isPast
                      ? "Workshop Ended"
                      : ws.isFull
                        ? "Seats Full"
                        : ws.showRegistrationButton === false
                          ? "Closed"
                          : "Register Now"}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {selectedWorkshop && (
        <WorkshopRegistrationModal
          workshop={selectedWorkshop}
          onClose={() => setSelectedWorkshop(null)}
          onSuccess={loadWorkshops}
        />
      )}
    </div>
  );
}
