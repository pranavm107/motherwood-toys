"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
} from "lucide-react";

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

export default function PublicWorkshopsList() {
  const [workshops, setWorkshops] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedWorkshop, setSelectedWorkshop] = useState(null);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [numberOfParticipants, setNumberOfParticipants] = useState(1);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");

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
    loadWorkshops();
  }, []);

  const openModal = (ws) => {
    setSelectedWorkshop(ws);
    setError("");
    setRegistered(null);
    setNumberOfParticipants(1);
    setMessage("");
    setIdempotencyKey(
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : ""
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedWorkshop) return;
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch(
        `/api/workshops/${selectedWorkshop.$id}/registrations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          },
          body: JSON.stringify({
            customerName,
            phone,
            email,
            numberOfParticipants: Number(numberOfParticipants),
            message,
            idempotencyKey,
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to complete registration.");
        return;
      }

      setRegistered(data.registration);
      setCustomerName("");
      setPhone("");
      setEmail("");
      setMessage("");
      loadWorkshops();
    } catch {
      setError("Network error while submitting registration.");
    } finally {
      setSubmitting(false);
    }
  };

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
      <h3 className="font-serif text-2xl text-[#35251D]">
        Published Workshop Sessions
      </h3>
      <div className="mt-5 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {workshops.map((ws) => {
          const closed = ws.isPast || ws.isFull;
          return (
            <article
              key={ws.$id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white shadow-2xs"
            >
              {ws.imageUrl && (
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F0E9DE]">
                  <Image
                    src={ws.imageUrl}
                    alt={ws.title}
                    width={800}
                    height={500}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-serif text-xl text-[#35251D]">
                    {ws.title}
                  </h4>
                  <span className="shrink-0 font-serif text-base font-semibold text-[#405B45]">
                    {ws.price > 0
                      ? `₹${ws.price.toLocaleString("en-IN")}`
                      : "Free"}
                  </span>
                </div>

                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-[#5C4E43]">
                  {ws.description}
                </p>

                <div className="mt-4 space-y-1.5 border-t border-[#F0E9DE] pt-3 text-xs text-[#4A3B32]">
                  <p className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-[#405B45]" />
                    {formatEventDate(ws.eventDate)}
                  </p>
                  <p className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-[#405B45]" />
                    {ws.startTime} – {ws.endTime}
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-[#B86D4D]" />
                    {ws.location}
                  </p>
                  <p className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-[#405B45]" />
                    {ws.isPast
                      ? "Session completed"
                      : ws.isFull
                        ? "Fully booked"
                        : `${ws.seatsRemaining} of ${ws.capacity} seats available`}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={closed}
                  onClick={() => openModal(ws)}
                  className="mt-4 w-full rounded-full bg-[#405B45] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937] disabled:cursor-not-allowed disabled:bg-[#DFD4C4] disabled:text-[#6B5A4E]"
                >
                  {ws.isPast
                    ? "Workshop Ended"
                    : ws.isFull
                      ? "Seats Full"
                      : "Register Now"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Registration Modal */}
      {selectedWorkshop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#F0E9DE] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#405B45]">
                  Workshop Registration
                </p>
                <h4 className="mt-0.5 font-serif text-xl text-[#35251D]">
                  {selectedWorkshop.title}
                </h4>
                <p className="mt-0.5 text-xs text-[#6B5A4E]">
                  {formatEventDate(selectedWorkshop.eventDate)} ·{" "}
                  {selectedWorkshop.seatsRemaining} seats left
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWorkshop(null)}
                aria-label="Close registration modal"
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {registered ? (
              <div className="mt-5 space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-2xl bg-[#405B45]/10 p-4 text-sm text-[#35251D]"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#405B45]" />
                  <div>
                    <p className="font-semibold">Registration Confirmed</p>
                    <p className="mt-1 text-xs text-[#4A3B32]">
                      We have reserved {registered.numberOfParticipants} seat(s)
                      for you. Our team will reach out with session details.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWorkshop(null)}
                  className="w-full rounded-full bg-[#35251D] py-2.5 text-xs font-semibold text-white"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Participant / Parent Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Meera"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Phone / WhatsApp Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXX XXXXX"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                      Participants *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={Math.min(20, selectedWorkshop.seatsRemaining || 1)}
                      required
                      value={numberOfParticipants}
                      onChange={(e) => setNumberOfParticipants(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                      Email (Optional)
                    </label>
                    <input
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Message / Child&apos;s Age (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>

                {error && (
                  <p role="alert" className="flex items-center gap-1.5 text-xs text-[#B86D4D]">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#405B45] py-3 text-sm font-semibold text-white hover:bg-[#324937] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Confirming...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Confirm Registration
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

