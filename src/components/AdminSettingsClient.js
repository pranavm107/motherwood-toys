"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Save,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

const TABS = [
  { id: "business", label: "Business Info" },
  { id: "social", label: "Social Media" },
  { id: "homepage", label: "Homepage" },
  { id: "hours", label: "Business Hours" },
  { id: "footer", label: "Footer" },
  { id: "seo", label: "SEO" },
];

const DAYS = [
  ["monday", "Monday"],
  ["tuesday", "Tuesday"],
  ["wednesday", "Wednesday"],
  ["thursday", "Thursday"],
  ["friday", "Friday"],
  ["saturday", "Saturday"],
  ["sunday", "Sunday"],
];

export default function AdminSettingsClient() {
  const [activeTab, setActiveTab] = useState("business");
  const [savedSettings, setSavedSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings", { credentials: "same-origin" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load website settings.");
          return;
        }
        setSavedSettings(data.settings);
        setForm(data.settings);
      })
      .catch(() => {
        if (active) setError("Network error while loading settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedSettings || !form) return false;
    return JSON.stringify(savedSettings) !== JSON.stringify(form);
  }, [savedSettings, form]);

  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateDayHour = (dayKey, field, value) => {
    setForm((prev) => ({
      ...prev,
      business_hours: {
        ...(prev.business_hours || {}),
        [dayKey]: {
          ...(prev.business_hours?.[dayKey] || {
            open: "",
            close: "",
            closed: false,
          }),
          [field]: value,
        },
      },
    }));
  };

  const handleReset = () => {
    if (!savedSettings) return;
    setForm(savedSettings);
    setError("");
    setSuccess("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form) return;
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ settings: form }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to save settings.");
        return;
      }
      setSavedSettings(data.settings);
      setForm(data.settings);
      setSuccess("Website settings saved to Appwrite.");
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-[#5C4E43]">
        <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
        Loading website settings...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
            Configuration
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#35251D]">
            Website Settings
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="rounded-full bg-[#B86D4D]/15 px-3 py-1 text-xs font-semibold text-[#B86D4D]">
              Unsaved changes
            </span>
          )}
          <button
            type="button"
            disabled={!hasUnsavedChanges || saving}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] bg-white px-4 py-2 text-xs font-semibold text-[#35251D] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#405B45] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#324937] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-[#E6DDD0] pb-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? "bg-[#35251D] text-white"
                : "border border-[#DFD4C4] bg-white text-[#35251D] hover:bg-[#F0E9DE]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-[#B86D4D]/30 bg-white p-4 text-sm text-[#B86D4D]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl border border-[#405B45]/25 bg-[#405B45]/10 p-4 text-sm text-[#35251D]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#405B45]" />
          <span>{success}</span>
        </div>
      )}

      <div className="rounded-2xl border border-[#E6DDD0] bg-white p-6 shadow-2xs">
        {activeTab === "business" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Business Name *
              </label>
              <input
                type="text"
                required
                value={form.business_name || ""}
                onChange={(e) => updateField("business_name", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Founder Name *
              </label>
              <input
                type="text"
                required
                value={form.founder_name || ""}
                onChange={(e) => updateField("founder_name", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Business Email
              </label>
              <input
                type="email"
                value={form.business_email || ""}
                onChange={(e) => updateField("business_email", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Business Phone
              </label>
              <input
                type="tel"
                value={form.business_phone || ""}
                onChange={(e) => updateField("business_phone", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                WhatsApp Number *
              </label>
              <input
                type="tel"
                required
                value={form.whatsapp_number || ""}
                onChange={(e) => updateField("whatsapp_number", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                City / Location
              </label>
              <input
                type="text"
                value={form.business_location || ""}
                onChange={(e) => updateField("business_location", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Business Address
              </label>
              <textarea
                rows={2}
                value={form.business_address || ""}
                onChange={(e) => updateField("business_address", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {activeTab === "social" && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Instagram URL (HTTPS)
              </label>
              <input
                type="url"
                value={form.instagram_url || ""}
                onChange={(e) => updateField("instagram_url", e.target.value)}
                placeholder="https://www.instagram.com/motherwood_toys/"
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Facebook URL (HTTPS)
              </label>
              <input
                type="url"
                value={form.facebook_url || ""}
                onChange={(e) => updateField("facebook_url", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                YouTube URL (HTTPS)
              </label>
              <input
                type="url"
                value={form.youtube_url || ""}
                onChange={(e) => updateField("youtube_url", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {activeTab === "homepage" && (
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm font-medium text-[#35251D]">
              <input
                type="checkbox"
                checked={Boolean(form.announcement_enabled)}
                onChange={(e) =>
                  updateField("announcement_enabled", e.target.checked)
                }
                className="h-4 w-4 rounded accent-[#405B45]"
              />
              Show Homepage Announcement Banner
            </label>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Announcement Text
              </label>
              <input
                type="text"
                maxLength={200}
                value={form.announcement_text || ""}
                onChange={(e) => updateField("announcement_text", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Hero Heading *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.hero_heading || ""}
                onChange={(e) => updateField("hero_heading", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Hero Description *
              </label>
              <textarea
                rows={2}
                required
                maxLength={320}
                value={form.hero_description || ""}
                onChange={(e) => updateField("hero_description", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Primary CTA Text *
                </label>
                <input
                  type="text"
                  required
                  value={form.primary_cta_text || ""}
                  onChange={(e) => updateField("primary_cta_text", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Primary CTA URL *
                </label>
                <input
                  type="text"
                  required
                  value={form.primary_cta_url || ""}
                  onChange={(e) => updateField("primary_cta_url", e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Secondary CTA Text *
                </label>
                <input
                  type="text"
                  required
                  value={form.secondary_cta_text || ""}
                  onChange={(e) =>
                    updateField("secondary_cta_text", e.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Secondary CTA URL *
                </label>
                <input
                  type="text"
                  required
                  value={form.secondary_cta_url || ""}
                  onChange={(e) =>
                    updateField("secondary_cta_url", e.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "hours" && (
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm font-medium text-[#35251D]">
              <input
                type="checkbox"
                checked={Boolean(form.show_business_hours)}
                onChange={(e) =>
                  updateField("show_business_hours", e.target.checked)
                }
                className="h-4 w-4 rounded accent-[#405B45]"
              />
              Display Business Hours in Footer
            </label>

            <div className="divide-y divide-[#F0E9DE]">
              {DAYS.map(([dayKey, label]) => {
                const day = form.business_hours?.[dayKey] || {
                  open: "",
                  close: "",
                  closed: false,
                };
                return (
                  <div
                    key={dayKey}
                    className="grid items-center gap-3 py-3 sm:grid-cols-12"
                  >
                    <span className="text-sm font-medium text-[#35251D] sm:col-span-3">
                      {label}
                    </span>
                    <label className="flex items-center gap-2 text-xs text-[#5C4E43] sm:col-span-3">
                      <input
                        type="checkbox"
                        checked={Boolean(day.closed)}
                        onChange={(e) =>
                          updateDayHour(dayKey, "closed", e.target.checked)
                        }
                        className="h-4 w-4 rounded accent-[#405B45]"
                      />
                      Closed
                    </label>
                    <input
                      type="text"
                      disabled={day.closed}
                      value={day.open || ""}
                      onChange={(e) =>
                        updateDayHour(dayKey, "open", e.target.value)
                      }
                      placeholder="10:00 AM"
                      className="rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-1.5 text-xs disabled:opacity-40 sm:col-span-3"
                    />
                    <input
                      type="text"
                      disabled={day.closed}
                      value={day.close || ""}
                      onChange={(e) =>
                        updateDayHour(dayKey, "close", e.target.value)
                      }
                      placeholder="06:00 PM"
                      className="rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-1.5 text-xs disabled:opacity-40 sm:col-span-3"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "footer" && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Footer Brand Description *
              </label>
              <textarea
                rows={3}
                required
                maxLength={400}
                value={form.footer_description || ""}
                onChange={(e) =>
                  updateField("footer_description", e.target.value)
                }
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Copyright Text *
              </label>
              <input
                type="text"
                required
                maxLength={150}
                value={form.copyright_text || ""}
                onChange={(e) => updateField("copyright_text", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {activeTab === "seo" && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Website Title *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.seo_title || ""}
                onChange={(e) => updateField("seo_title", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Meta Description *
              </label>
              <textarea
                rows={2}
                required
                maxLength={320}
                value={form.seo_description || ""}
                onChange={(e) => updateField("seo_description", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Open Graph Title *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.og_title || ""}
                onChange={(e) => updateField("og_title", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                Open Graph Description *
              </label>
              <textarea
                rows={2}
                required
                maxLength={320}
                value={form.og_description || ""}
                onChange={(e) => updateField("og_description", e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

