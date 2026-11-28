"use client";

import { useState } from "react";
import { X, Send, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

export default function EnquiryModalTrigger({
  buttonLabel = "Request Callback",
  buttonClassName = "",
  enquiryType = "PRODUCT",
  productId = "",
  productName = "",
  productCode = "",
  source = "website",
  defaultMessage = "",
}) {
  const [open, setOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState(
    defaultMessage ||
      (productName
        ? `I would like to enquire about ${productName}${productCode ? ` (${productCode})` : ""}.`
        : "")
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedId, setSubmittedId] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          phone,
          email,
          enquiryType,
          productId,
          message,
          source,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to submit enquiry.");
        return;
      }

      setSubmittedId(data.enquiry?.id || "saved");
      setCustomerName("");
      setPhone("");
      setEmail("");
    } catch {
      setError("Network error while submitting enquiry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setSubmittedId("");
          setOpen(true);
        }}
        className={buttonClassName}
      >
        {buttonLabel}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#F0E9DE] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#405B45]">
                  MotherWood Toys
                </p>
                <h2 className="mt-0.5 font-serif text-xl text-[#35251D]">
                  {productName ? `Enquire: ${productName}` : "Send an Enquiry"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close enquiry modal"
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {submittedId ? (
              <div className="mt-5 space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-2xl bg-[#405B45]/10 p-4 text-sm text-[#35251D]"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#405B45]" />
                  <div>
                    <p className="font-semibold">Enquiry Received</p>
                    <p className="mt-1 text-xs text-[#4A3B32]">
                      Thank you! Your enquiry has been saved and our team will
                      reach out to you shortly.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-full rounded-full bg-[#35251D] py-2.5 text-xs font-semibold text-white"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Priya"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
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
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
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
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Message *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#405B45] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#324937] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Submit Enquiry
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

