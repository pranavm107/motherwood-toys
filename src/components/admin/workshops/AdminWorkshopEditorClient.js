"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Save,
  Eye,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import {
  WORKSHOP_CATEGORIES,
  adminApiRequest,
  slugifyWorkshopTitle,
  toDateInputValue,
  toDateTimeLocalValue,
} from "@/lib/adminWorkshopsClient";
import WorkshopImagesManager from "./WorkshopImagesManager";
import WorkshopBatchesManager from "./WorkshopBatchesManager";
import WorkshopPricingManager from "./WorkshopPricingManager";
import WorkshopRegistrationsManager from "./WorkshopRegistrationsManager";

const TABS = [
  { id: "details", label: "Details & Publishing" },
  { id: "images", label: "Images & Gallery" },
  { id: "batches", label: "Batches" },
  { id: "pricing", label: "Pricing" },
  { id: "registrations", label: "Registrations" },
];

const INITIAL_FORM = {
  title: "",
  slug: "",
  shortDescription: "",
  description: "",
  category: "Woodworking Workshop",
  location: "",
  venueName: "",
  fullAddress: "",
  city: "",
  state: "",
  googleMapsUrl: "",
  venueContactPerson: "",
  eventDate: "",
  startTime: "10:00 AM",
  endTime: "1:00 PM",
  registrationOpenAt: "",
  registrationCloseAt: "",
  price: "0",
  capacity: "12",
  activitiesIncluded: "",
  toolsAndMaterials: "",
  takeHomeProject: "",
  safetyInformation: "",
  refreshmentsIncluded: "",
  parentInstructions: "",
  itemsToBring: "",
  status: "draft",
  published: false,
  isFeatured: false,
  showRegistrationButton: true,
  displayOnHomepage: false,
};

function mapWorkshopToForm(ws) {
  return {
    title: ws.title || "",
    slug: ws.slug || "",
    shortDescription: ws.shortDescription || "",
    description: ws.description || "",
    category: ws.category || "Woodworking Workshop",
    location: ws.location || "",
    venueName: ws.venueName || "",
    fullAddress: ws.fullAddress || "",
    city: ws.city || "",
    state: ws.state || "",
    googleMapsUrl: ws.googleMapsUrl || "",
    venueContactPerson: ws.venueContactPerson || "",
    eventDate: toDateInputValue(ws.eventDate),
    startTime: ws.startTime || "10:00 AM",
    endTime: ws.endTime || "1:00 PM",
    registrationOpenAt: toDateTimeLocalValue(ws.registrationOpenAt),
    registrationCloseAt: toDateTimeLocalValue(ws.registrationCloseAt),
    price: String(ws.price ?? 0),
    capacity: String(ws.capacity ?? 12),
    activitiesIncluded: ws.activitiesIncluded || "",
    toolsAndMaterials: ws.toolsAndMaterials || "",
    takeHomeProject: ws.takeHomeProject || "",
    safetyInformation: ws.safetyInformation || "",
    refreshmentsIncluded: ws.refreshmentsIncluded || "",
    parentInstructions: ws.parentInstructions || "",
    itemsToBring: ws.itemsToBring || "",
    status: ws.status || (ws.isPublished ? "upcoming" : "draft"),
    published: Boolean(ws.isPublished),
    isFeatured: Boolean(ws.isFeatured),
    showRegistrationButton: ws.showRegistrationButton !== false,
    displayOnHomepage: Boolean(ws.displayOnHomepage),
  };
}

export default function AdminWorkshopEditorClient({
  mode = "create",
  workshopId = null,
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "details";

  const [activeTab, setActiveTab] = useState(
    TABS.some((t) => t.id === initialTab) ? initialTab : "details"
  );
  const [workshop, setWorkshop] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
  }, [router]);

  const loadWorkshop = useCallback(async () => {
    if (mode !== "edit" || !workshopId) return;
    setLoading(true);
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}`);
    if (res.unauthorized) return handleUnauthorized();
    if (!res.ok) {
      setError(res.error || "Unable to load workshop.");
      setLoading(false);
      return;
    }
    setWorkshop(res.data.workshop);
    setForm(mapWorkshopToForm(res.data.workshop));
    setDirty(false);
    setLoading(false);
  }, [mode, workshopId, handleUnauthorized]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadWorkshop();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkshop]);

  // Unsaved-changes browser navigation guard
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const updateField = (key, value) => {
    setDirty(true);
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "title" && !slugTouched) {
        next.slug = slugifyWorkshopTitle(value);
      }
      if (key === "status") {
        if (value === "draft" || value === "cancelled") {
          next.published = false;
        } else if (value === "upcoming" || value === "completed") {
          next.published = true;
        }
      }
      if (key === "published") {
        if (value && (next.status === "draft" || next.status === "cancelled")) {
          next.status = "upcoming";
        } else if (!value && next.status === "upcoming") {
          next.status = "draft";
        }
      }
      return next;
    });
  };

  const incompleteForPublish =
    !form.title.trim() ||
    !form.slug.trim() ||
    !form.description.trim() ||
    !form.location.trim() ||
    !form.eventDate ||
    !form.startTime.trim() ||
    !form.endTime.trim() ||
    Number(form.capacity || 0) < 1;

  const handleSave = async ({ publishOverride = null } = {}) => {
    if (saving) return;
    setError("");
    setSuccess("");

    const targetPublished =
      publishOverride !== null ? publishOverride : form.published;
    const targetStatus =
      publishOverride === true
        ? "upcoming"
        : publishOverride === false
          ? "draft"
          : form.status;

    if (targetPublished && incompleteForPublish) {
      setError(
        "Complete all required fields (title, slug, description, location, event date, times, and capacity) before publishing."
      );
      return;
    }

    setSaving(true);
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      shortDescription: form.shortDescription.trim() || null,
      description: form.description.trim(),
      category: form.category || null,
      location: form.location.trim(),
      venueName: form.venueName.trim() || null,
      fullAddress: form.fullAddress.trim() || null,
      city: form.city.trim() || null,
      state: form.state.trim() || null,
      googleMapsUrl: form.googleMapsUrl.trim() || null,
      venueContactPerson: form.venueContactPerson.trim() || null,
      eventDate: form.eventDate ? new Date(form.eventDate).toISOString() : "",
      startTime: form.startTime.trim(),
      endTime: form.endTime.trim(),
      registrationOpenAt: form.registrationOpenAt
        ? new Date(form.registrationOpenAt).toISOString()
        : null,
      registrationCloseAt: form.registrationCloseAt
        ? new Date(form.registrationCloseAt).toISOString()
        : null,
      price: Math.max(0, Math.round(Number(form.price || 0))),
      capacity: Math.max(1, Math.round(Number(form.capacity || 1))),
      activitiesIncluded: form.activitiesIncluded.trim() || null,
      toolsAndMaterials: form.toolsAndMaterials.trim() || null,
      takeHomeProject: form.takeHomeProject.trim() || null,
      safetyInformation: form.safetyInformation.trim() || null,
      refreshmentsIncluded: form.refreshmentsIncluded.trim() || null,
      parentInstructions: form.parentInstructions.trim() || null,
      itemsToBring: form.itemsToBring.trim() || null,
      status: targetStatus,
      published: targetStatus === "cancelled" ? false : targetPublished,
      isFeatured: Boolean(form.isFeatured),
      showRegistrationButton: Boolean(form.showRegistrationButton),
      displayOnHomepage: Boolean(form.displayOnHomepage),
    };

    const url =
      mode === "create"
        ? "/api/admin/workshops"
        : `/api/admin/workshops/${workshopId}`;

    const res = await adminApiRequest(url, {
      method: mode === "create" ? "POST" : "PATCH",
      body: payload,
    });
    setSaving(false);

    if (res.unauthorized) return handleUnauthorized();
    if (!res.ok) {
      setError(
        res.conflict
          ? res.error || "A workshop with this slug already exists."
          : res.error || "Unable to save workshop."
      );
      return;
    }

    setDirty(false);
    if (mode === "create") {
      router.replace(`/admin/workshops/${res.data.workshop.$id}`);
      return;
    }

    setWorkshop(res.data.workshop);
    setForm(mapWorkshopToForm(res.data.workshop));
    setSuccess(
      publishOverride === true
        ? "Workshop published."
        : publishOverride === false
          ? "Workshop saved as draft."
          : "Workshop changes saved."
    );
  };

  if (loading) {
    return (
      <div className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-6">
        <div className="h-8 w-64 animate-pulse rounded-xl bg-[#F3EDE3]" />
        <div className="h-64 animate-pulse rounded-xl bg-[#F3EDE3]" />
      </div>
    );
  }

  if (mode === "edit" && error && !workshop) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[#F0C8C0] bg-white p-10 text-center">
        <AlertCircle className="h-10 w-10 text-[#8E3224]" />
        <h1 className="mt-3 text-lg font-semibold text-[#2F251E]">
          Unable to load workshop
        </h1>
        <p className="mt-1 max-w-md text-sm text-[#6B5A4E]">{error}</p>
        <div className="mt-5 flex gap-3">
          <Link
            href="/admin/workshops"
            className="rounded-xl border border-[#DDD1C1] px-4 py-2 text-sm font-medium text-[#5C4E43]"
          >
            Back to Workshops
          </Link>
          <button
            type="button"
            onClick={loadWorkshop}
            className="rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/workshops"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD1C1] bg-white px-3 py-2 text-xs font-medium text-[#5C4E43] hover:bg-[#FAF7F2]"
          >
            <ArrowLeft className="h-4 w-4" />
            All Workshops
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-[#2F251E]">
              {mode === "create" ? "Create Workshop" : workshop?.title || "Edit Workshop"}
            </h1>
            {workshop && (
              <p className="text-xs text-[#6B5A4E]">
                Lifecycle: <strong>{workshop.lifecycleStatus}</strong> • Availability:{" "}
                <strong>{workshop.registrationAvailability}</strong>
                {dirty && " • Unsaved changes"}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && workshop?.isPublished && (
            <Link
              href={`/workshops/${workshop.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD1C1] bg-white px-3.5 py-2 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Preview
            </Link>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave({ publishOverride: false })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD1C1] bg-white px-3.5 py-2 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2] disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#405B45] px-4 py-2 text-xs font-medium text-white hover:bg-[#334A37] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {mode === "create" ? "Create Workshop" : "Save Changes"}
          </button>
          {mode === "edit" && !form.published && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave({ publishOverride: true })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5233] px-4 py-2 text-xs font-medium text-white hover:bg-[#234027] disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              Publish
            </button>
          )}
        </div>
      </div>

      {/* Tabs (Edit mode) */}
      {mode === "edit" && (
        <div
          role="tablist"
          aria-label="Workshop Management Sections"
          className="flex gap-1 overflow-x-auto rounded-2xl border border-[#E3D9CB] bg-white p-1.5"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-medium transition ${
                activeTab === tab.id
                  ? "bg-[#405B45] text-white"
                  : "text-[#5C4E43] hover:bg-[#F5EFE6]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#F0C8C0] bg-[#FBEAE7] p-3 text-sm text-[#8E3224]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-[#C8DFCB] bg-[#E7F2E8] p-3 text-sm text-[#2F5233]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Tab Content */}
      {activeTab === "details" && (
        <div className="space-y-6">
          {incompleteForPublish && (
            <div className="flex items-start gap-2 rounded-xl border border-[#F0DBB0] bg-[#FDF4E2] p-3 text-xs text-[#8A5A12]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Workshop cannot be published until all required fields (title, slug, full description, location, event date, start/end times, and capacity) are completed.
              </span>
            </div>
          )}

          {/* Section A: Basic Information */}
          <section className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
            <h2 className="text-base font-semibold text-[#2F251E]">
              Section A: Basic Information
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Workshop Title <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  URL Slug <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    updateField("slug", slugifyWorkshopTitle(e.target.value));
                  }}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => updateField("category", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                >
                  {WORKSHOP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Short Description
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={form.shortDescription}
                  onChange={(e) => updateField("shortDescription", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Full Description <span className="text-[#8E3224]">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.description}
                  onChange={(e) => updateField("description", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Section B: Venue */}
          <section className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
            <h2 className="text-base font-semibold text-[#2F251E]">
              Section B: Venue & Location
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Location Summary <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.location}
                  onChange={(e) => updateField("location", e.target.value)}
                  placeholder="e.g., Indiranagar, Bengaluru"
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">Venue Name</label>
                <input
                  type="text"
                  value={form.venueName}
                  onChange={(e) => updateField("venueName", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">Venue Contact</label>
                <input
                  type="text"
                  value={form.venueContactPerson}
                  onChange={(e) => updateField("venueContactPerson", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5C4E43]">Full Address</label>
                <input
                  type="text"
                  value={form.fullAddress}
                  onChange={(e) => updateField("fullAddress", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">Google Maps URL</label>
                <input
                  type="url"
                  value={form.googleMapsUrl}
                  onChange={(e) => updateField("googleMapsUrl", e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField("city", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => updateField("state", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Section D: Workshop Content */}
          <section className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
            <h2 className="text-base font-semibold text-[#2F251E]">
              Section D: Workshop Content & Parent Guidance
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {[
                ["activitiesIncluded", "Activities Included"],
                ["toolsAndMaterials", "Tools and Materials Provided"],
                ["takeHomeProject", "Take-Home Project"],
                ["safetyInformation", "Safety & Supervision Information"],
                ["refreshmentsIncluded", "Refreshments Included"],
                ["parentInstructions", "Special Instructions for Parents"],
                ["itemsToBring", "What Participants Should Bring"],
              ].map(([key, label]) => (
                <div key={key} className={key === "itemsToBring" ? "sm:col-span-2" : ""}>
                  <label className="block text-xs font-medium text-[#5C4E43]">{label}</label>
                  <textarea
                    rows={2}
                    value={form[key]}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Scheduling & Publishing Settings */}
          <section className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
            <h2 className="text-base font-semibold text-[#2F251E]">
              Scheduling, Publishing & Registration Settings
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Primary Event Date <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={form.eventDate}
                  onChange={(e) => updateField("eventDate", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Start Time <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.startTime}
                  onChange={(e) => updateField("startTime", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  End Time <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.endTime}
                  onChange={(e) => updateField("endTime", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Lifecycle Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => updateField("status", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled (Hidden from public)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Registration Opens At (Workshop-level)
                </label>
                <input
                  type="datetime-local"
                  value={form.registrationOpenAt}
                  onChange={(e) => updateField("registrationOpenAt", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Registration Closes At (Workshop-level)
                </label>
                <input
                  type="datetime-local"
                  value={form.registrationCloseAt}
                  onChange={(e) => updateField("registrationCloseAt", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Default Price (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.price}
                  onChange={(e) => updateField("price", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Default Capacity <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.capacity}
                  onChange={(e) => updateField("capacity", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-5 border-t border-[#F0E9DE] pt-4 text-xs font-medium text-[#5C4E43]">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.published}
                  onChange={(e) => updateField("published", e.target.checked)}
                  className="h-4 w-4 rounded border-[#DDD1C1]"
                />
                Publish on website
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.showRegistrationButton}
                  onChange={(e) => updateField("showRegistrationButton", e.target.checked)}
                  className="h-4 w-4 rounded border-[#DDD1C1]"
                />
                Show registration button
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => updateField("isFeatured", e.target.checked)}
                  className="h-4 w-4 rounded border-[#DDD1C1]"
                />
                Featured workshop
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.displayOnHomepage}
                  onChange={(e) => updateField("displayOnHomepage", e.target.checked)}
                  className="h-4 w-4 rounded border-[#DDD1C1]"
                />
                Display on homepage
              </label>
            </div>
          </section>
        </div>
      )}

      {mode === "edit" && activeTab === "images" && (
        <WorkshopImagesManager
          workshopId={workshopId}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {mode === "edit" && activeTab === "batches" && (
        <WorkshopBatchesManager
          workshopId={workshopId}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {mode === "edit" && activeTab === "pricing" && (
        <WorkshopPricingManager
          workshopId={workshopId}
          batches={workshop?.batches || []}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {mode === "edit" && activeTab === "registrations" && (
        <WorkshopRegistrationsManager
          workshopId={workshopId}
          workshopTitle={workshop?.title || ""}
          batches={workshop?.batches || []}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </div>
  );
}
