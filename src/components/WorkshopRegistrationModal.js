"use client";

import { useEffect, useState } from "react";
import {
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

function getEffectiveOptionPrice(opt) {
  if (!opt) return 0;
  const now = Date.now();
  const hasEarlyBird =
    opt.earlyBirdAmount != null &&
    opt.earlyBirdClosingAt &&
    new Date(opt.earlyBirdClosingAt).getTime() > now;
  return hasEarlyBird ? Number(opt.earlyBirdAmount) : Number(opt.amount ?? 0);
}

export default function WorkshopRegistrationModal({
  workshop,
  initialBatchId = "",
  initialPricingOptionId = "",
  onClose,
  onSuccess,
}) {
  const [detailedWorkshop, setDetailedWorkshop] = useState(workshop);
  const [loadingDetails, setLoadingDetails] = useState(() =>
    Boolean(workshop && !Array.isArray(workshop.batches) && workshop.slug)
  );

  const [selectedBatchId, setSelectedBatchId] = useState(() => {
    if (initialBatchId) return initialBatchId;
    if (!Array.isArray(workshop?.batches)) return "";
    const openBatch =
      workshop.batches.find(
        (b) =>
          b.isActive !== false &&
          Number(b.capacity ?? 0) - Number(b.seatsBooked ?? 0) > 0
      ) || workshop.batches[0];
    return openBatch?.$id || "";
  });

  const [selectedPricingOptionId, setSelectedPricingOptionId] = useState(() => {
    if (initialPricingOptionId) return initialPricingOptionId;
    const opts = Array.isArray(workshop?.pricingOptions)
      ? workshop.pricingOptions
      : [];
    const matchingOpt =
      opts.find((o) => !o.batchId || o.batchId === initialBatchId) || opts[0];
    return matchingOpt?.$id || "";
  });

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [numberOfParticipants, setNumberOfParticipants] = useState(1);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(null);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : ""
  );

  // If opened from a listing card without batches/pricingOptions hydrated, fetch full detail
  useEffect(() => {
    if (!workshop || Array.isArray(workshop.batches) || !workshop.slug) return;
    let cancelled = false;
    fetch(`/api/workshops/${encodeURIComponent(workshop.slug)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !data.ok || !data.workshop) return;
        const full = data.workshop;
        setDetailedWorkshop(full);
        const batches = Array.isArray(full.batches) ? full.batches : [];
        const openBatch =
          batches.find(
            (b) =>
              b.isActive !== false &&
              Number(b.capacity ?? 0) - Number(b.seatsBooked ?? 0) > 0
          ) || batches[0];
        if (openBatch) {
          setSelectedBatchId((prev) => prev || openBatch.$id);
        }
        const opts = Array.isArray(full.pricingOptions) ? full.pricingOptions : [];
        const matchingOpt =
          opts.find((o) => !o.batchId || o.batchId === openBatch?.$id) || opts[0];
        if (matchingOpt) {
          setSelectedPricingOptionId((prev) => prev || matchingOpt.$id);
        }
      })
      .catch(() => {
        // Keep base workshop data if detail fetch fails
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [workshop]);

  if (!workshop) return null;

  const activeWorkshop = detailedWorkshop || workshop;
  const batches = Array.isArray(activeWorkshop.batches)
    ? activeWorkshop.batches
    : [];
  const hasBatches = batches.length > 0;
  const selectedBatch =
    batches.find((b) => b.$id === selectedBatchId) || batches[0] || null;

  const allPricingOptions = Array.isArray(activeWorkshop.pricingOptions)
    ? activeWorkshop.pricingOptions
    : [];
  const availablePricingOptions = selectedBatch
    ? allPricingOptions.filter(
        (o) => !o.batchId || o.batchId === selectedBatch.$id
      )
    : allPricingOptions;

  const batchSeatsRemaining = selectedBatch
    ? Math.max(
        0,
        Number(selectedBatch.capacity ?? 0) - Number(selectedBatch.seatsBooked ?? 0)
      )
    : activeWorkshop.seatsRemaining;

  const handleBatchChange = (nextBatchId) => {
    setSelectedBatchId(nextBatchId);
    const matching = allPricingOptions.filter(
      (o) => !o.batchId || o.batchId === nextBatchId
    );
    if (!matching.some((o) => o.$id === selectedPricingOptionId)) {
      setSelectedPricingOptionId(matching[0]?.$id || "");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!activeWorkshop) return;
    setError("");
    setSubmitting(true);

    try {
      const payload = {
        customerName,
        phone,
        email,
        numberOfParticipants: Number(numberOfParticipants),
        message,
        idempotencyKey,
        ...(hasBatches && selectedBatchId
          ? {
              batchId: selectedBatchId,
              pricingOptionId: selectedPricingOptionId,
              quantity: Number(numberOfParticipants),
            }
          : {}),
      };

      const res = await fetch(
        `/api/workshops/${activeWorkshop.$id}/registrations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          },
          body: JSON.stringify(payload),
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
      if (typeof onSuccess === "function") {
        onSuccess(data.registration);
      }
    } catch {
      setError("Network error while submitting registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-[#F0E9DE] pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#405B45]">
              Workshop Registration
            </p>
            <h4 className="mt-0.5 font-serif text-xl text-[#35251D]">
              {activeWorkshop.title}
            </h4>
            <p className="mt-0.5 text-xs text-[#6B5A4E]">
              {formatEventDate(
                selectedBatch?.eventDate || activeWorkshop.eventDate
              )}{" "}
              · {batchSeatsRemaining} seats left
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                  We have reserved {registered.numberOfParticipants} seat(s) for
                  you. Our team will reach out with session details.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-full bg-[#35251D] py-2.5 text-xs font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {loadingDetails && (
              <div className="flex items-center gap-2 text-xs text-[#6B5A4E]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#405B45]" />
                Loading batch options...
              </div>
            )}

            {hasBatches && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Select Batch *
                </label>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#35251D]"
                >
                  {batches.map((b) => {
                    const rem = Math.max(
                      0,
                      Number(b.capacity ?? 0) - Number(b.seatsBooked ?? 0)
                    );
                    return (
                      <option
                        key={b.$id}
                        value={b.$id}
                        disabled={b.isActive === false || rem === 0}
                      >
                        {b.batchName} ({b.startTime}
                        {b.endTime ? ` – ${b.endTime}` : ""}) — {rem} seats left
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {hasBatches && availablePricingOptions.length > 0 && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Pricing Package *
                </label>
                <select
                  required
                  value={selectedPricingOptionId}
                  onChange={(e) => setSelectedPricingOptionId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#35251D]"
                >
                  {availablePricingOptions.map((opt) => {
                    const effPrice = getEffectiveOptionPrice(opt);
                    return (
                      <option key={opt.$id} value={opt.$id}>
                        {opt.optionName} — ₹{effPrice.toLocaleString("en-IN")}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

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
                  {hasBatches ? "Packages *" : "Participants *"}
                </label>
                <input
                  type="number"
                  min="1"
                  max={Math.min(20, batchSeatsRemaining || 1)}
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
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs text-[#B86D4D]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#405B45] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#324937] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {submitting ? "Submitting..." : "Confirm Registration"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
