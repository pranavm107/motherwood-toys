"use client";

import { useState } from "react";
import Image from "next/image";
import {
  Upload,
  X,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Loader2,
  Send,
} from "lucide-react";
import { FadeIn } from "@/components/MotionPrimitives";
import { getCustomDesignEnquiryUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const CUSTOM_CATEGORIES = [
  "Custom Wooden Swing",
  "Montessori Play Gym / Climber",
  "Balance & Movement Toy",
  "Display Case / Shelf",
  "Wooden Doll House / Pretend Play",
  "Other Custom Wooden Creation",
];

export default function CustomCreationsSection() {
  const [formData, setFormData] = useState({
    name: "",
    whatsapp: "",
    email: "",
    category: CUSTOM_CATEGORIES[0],
    description: "",
    budget: "",
  });
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileError, setFileError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [savedEnquiry, setSavedEnquiry] = useState(null);
  const [lastSubmittedData, setLastSubmittedData] = useState(null);

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    setFileError("");
    if (!selected) return;

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setFileError("Please choose a JPG, PNG, or WEBP image.");
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setFileError("Reference image must be 5 MB or smaller.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl("");
    setFileError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSavedEnquiry(null);

    if (!formData.name.trim() || !formData.whatsapp.trim() || !formData.description.trim()) {
      setFormError("Please fill in your name, WhatsApp number, and design description.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("customerName", formData.name.trim());
      fd.append("phone", formData.whatsapp.trim());
      if (formData.email.trim()) fd.append("email", formData.email.trim());
      fd.append("enquiryType", "CUSTOM_DESIGN");
      if (formData.budget.trim()) fd.append("budget", formData.budget.trim());
      fd.append(
        "message",
        `[${formData.category}] ${formData.description.trim()}`
      );
      fd.append("source", "custom_creations");
      if (file) {
        fd.append("referenceFile", file);
      }

      const res = await fetch("/api/enquiries", {
        method: "POST",
        body: fd,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setFormError(data.error || "Unable to submit custom design enquiry.");
        return;
      }

      setSavedEnquiry(data.enquiry);
      setLastSubmittedData({
        ...formData,
        fileName: file?.name,
      });
      setFormData({
        name: "",
        whatsapp: "",
        email: "",
        category: CUSTOM_CATEGORIES[0],
        description: "",
        budget: "",
      });
      clearFile();
    } catch {
      setFormError("Network error while submitting your custom enquiry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="custom-creations"
      className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24"
    >
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Column */}
        <div className="space-y-6 lg:col-span-5">
          <FadeIn>
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#B86D4D]">
              <Sparkles className="h-3.5 w-3.5" />
              Bespoke Woodworking
            </p>
            <h2 className="mt-2 font-serif text-3xl leading-tight text-[#35251D] sm:text-4xl">
              Have a Design in Mind? Let&apos;s Create It.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#4A3B32]">
              Found something that inspires you? Share your idea or reference
              with us. We will explore how it can become a thoughtfully
              handcrafted wooden creation.
            </p>
          </FadeIn>

          <FadeIn delay={0.1}>
            <div className="grid grid-cols-2 gap-3.5">
              <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]">
                <Image
                  src="/images/products/cubes-and-planks/cubes-and-planks-2.jpg"
                  alt="Custom balanced wooden architecture crafted by MotherWood"
                  width={648}
                  height={1152}
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 20vw"
                />
              </div>
              <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]">
                <Image
                  src="/images/products/hot-wheels-display-case/hot-wheels-display-case-2.jpg"
                  alt="Handcrafted wooden joinery and compartments in MotherWood workshop"
                  width={1461}
                  height={1096}
                  className="h-full w-full object-cover"
                  sizes="(max-width: 1024px) 45vw, 20vw"
                />
              </div>
            </div>
          </FadeIn>

          <FadeIn delay={0.15}>
            <div className="space-y-3 rounded-2xl border border-[#E6DDD0] bg-[#F0E9DE]/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#405B45]">
                How Custom Orders Work
              </p>
              <ol className="space-y-2 text-sm text-[#35251D]">
                <li>
                  <span className="font-semibold text-[#405B45]">1.</span> Share
                  your Pinterest, Instagram, or sketch inspiration.
                </li>
                <li>
                  <span className="font-semibold text-[#405B45]">2.</span> We
                  review wood selection, child-safe dimensions &amp; feasibility.
                </li>
                <li>
                  <span className="font-semibold text-[#405B45]">3.</span>{" "}
                  Receive a confirmed quote &amp; timeline before crafting begins.
                </li>
              </ol>
            </div>
          </FadeIn>
        </div>

        {/* Right Interactive Form */}
        <div className="lg:col-span-7">
          <FadeIn delay={0.1}>
            <form
              onSubmit={handleSubmit}
              noValidate
              className="space-y-5 rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xs sm:p-8"
            >
              <div>
                <h3 className="font-serif text-2xl text-[#35251D]">
                  Create Your Custom Design
                </h3>
                <p className="mt-1 text-sm text-[#5C4E43]">
                  Tell us what you envision. Your enquiry opens directly in
                  WhatsApp with all details pre-filled.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="custom-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                  >
                    Your Name *
                  </label>
                  <input
                    id="custom-name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    placeholder="e.g. Ananya"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="custom-whatsapp"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                  >
                    WhatsApp Number *
                  </label>
                  <input
                    id="custom-whatsapp"
                    type="tel"
                    required
                    value={formData.whatsapp}
                    onChange={(e) =>
                      setFormData({ ...formData, whatsapp: e.target.value })
                    }
                    placeholder="+91 98XXX XXXXX"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="custom-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                >
                  Email Address (Optional)
                </label>
                <input
                  id="custom-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="custom-category"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                  >
                    Product Category
                  </label>
                  <select
                    id="custom-category"
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({ ...formData, category: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                  >
                    {CUSTOM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="custom-budget"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                  >
                    Approximate Budget (Optional)
                  </label>
                  <input
                    id="custom-budget"
                    type="text"
                    value={formData.budget}
                    onChange={(e) =>
                      setFormData({ ...formData, budget: e.target.value })
                    }
                    placeholder="e.g. ₹2,500 – ₹5,000"
                    className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                  />
                </div>
              </div>

              {/* Reference Image Upload Interface (Prepared for future Supabase Storage) */}
              <div>
                <label
                  htmlFor="custom-reference"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                >
                  Reference Image (Optional, JPG/PNG/WEBP up to 5 MB)
                </label>

                {!previewUrl ? (
                  <label
                    htmlFor="custom-reference"
                    className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#C69A6B] bg-[#F8F5EF]/70 px-4 py-6 text-center transition-colors hover:bg-[#F0E9DE]/70"
                  >
                    <Upload className="h-6 w-6 text-[#B86D4D]" />
                    <span className="mt-2 text-sm font-medium text-[#35251D]">
                      Tap to select a reference photo or sketch
                    </span>
                    <span className="mt-0.5 text-xs text-[#6B5A4E]">
                      Previewed locally — you can attach it directly in WhatsApp
                    </span>
                    <input
                      id="custom-reference"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                ) : (
                  <div className="mt-1.5 flex items-center justify-between gap-4 rounded-2xl border border-[#DFD4C4] bg-[#F8F5EF] p-3">
                    <div className="flex items-center gap-3 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Selected custom design reference preview"
                        className="h-14 w-14 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#35251D]">
                          {file?.name}
                        </p>
                        <p className="text-xs text-[#6B5A4E]">
                          Ready locally — remember to attach this image in WhatsApp
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearFile}
                      aria-label="Remove selected reference image"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#35251D] hover:bg-[#F0E9DE]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {fileError && (
                  <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-[#B86D4D]">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {fileError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="custom-description"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                >
                  Describe Your Idea *
                </label>
                <textarea
                  id="custom-description"
                  rows={3}
                  required
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  placeholder="Share dimensions, child's age, wood preference, or where you saw the inspiration..."
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3.5 py-2.5 text-sm text-[#252821] outline-hidden transition-colors focus:border-[#405B45] focus:bg-white"
                />
              </div>

              {formError && (
                <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-[#B86D4D]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {formError}
                </p>
              )}

              {savedEnquiry && (
                <div
                  role="status"
                  className="space-y-3 rounded-xl bg-[#405B45]/10 p-4 text-xs leading-relaxed text-[#35251D]"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#405B45]" />
                    <span>
                      Your custom design enquiry has been saved securely! Our
                      team will review it and reach out shortly.
                    </span>
                  </div>
                  {lastSubmittedData && (
                    <a
                      href={getCustomDesignEnquiryUrl(lastSubmittedData)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackWhatsAppEnquiry(
                          "custom_creation_followup",
                          lastSubmittedData.category
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#405B45]/30 bg-white px-4 py-1.5 text-xs font-semibold text-[#405B45] hover:bg-[#F0E9DE]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Also Chat on WhatsApp
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-7 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#324937] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Enquiry...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Submit Custom Design Enquiry
                    </>
                  )}
                </button>
                <p className="text-[11px] leading-relaxed text-[#6B5A4E]">
                  Customization feasibility, pricing &amp; delivery are subject to
                  confirmation.
                </p>
              </div>
            </form>
          </FadeIn>
        </div>
      </div>
    </section>
  );
}

