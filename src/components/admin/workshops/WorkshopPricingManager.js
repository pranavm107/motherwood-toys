"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Tag,
} from "lucide-react";
import {
  PRICING_PACKAGE_PRESETS,
  PRICING_TYPE_OPTIONS,
  adminApiRequest,
  computeDisplaySeatBreakdown,
  formatInr,
  formatWorkshopDateTime,
  toDateTimeLocalValue,
} from "@/lib/adminWorkshopsClient";

const EMPTY_PRICING = {
  optionName: "",
  pricingType: "per_child",
  amount: "",
  earlyBirdAmount: "",
  earlyBirdClosingAt: "",
  includedChildren: "1",
  includedAdults: "0",
  seatsPerUnit: "1",
  batchId: "",
  description: "",
  isActive: true,
  sortOrder: "0",
};

export default function WorkshopPricingManager({
  workshopId,
  batches = [],
  onUnauthorized,
}) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingOpt, setEditingOpt] = useState(null);
  const [form, setForm] = useState(EMPTY_PRICING);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const loadOptions = useCallback(async () => {
    setLoading(true);
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/pricing`);
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setError(res.error || "Unable to load pricing options.");
      setLoading(false);
      return;
    }
    setError("");
    setOptions(res.data.pricingOptions || []);
    setLoading(false);
  }, [workshopId, onUnauthorized]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadOptions();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOptions]);

  const breakdown = computeDisplaySeatBreakdown({
    includedChildren: form.includedChildren,
    includedAdults: form.includedAdults,
    seatsPerUnit: form.seatsPerUnit,
  });

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      optionName: prev.optionName || preset.label,
      pricingType: preset.pricingType,
      includedChildren: String(preset.includedChildren),
      includedAdults: String(preset.includedAdults),
      seatsPerUnit: String(preset.seatsPerUnit),
    }));
  };

  const openCreate = () => {
    setEditingOpt(null);
    setForm({ ...EMPTY_PRICING, sortOrder: String(options.length) });
    setFormOpen(true);
    setError("");
    setSuccess("");
  };

  const openEdit = (opt) => {
    setEditingOpt(opt);
    setForm({
      optionName: opt.optionName || "",
      pricingType: opt.pricingType || "per_child",
      amount: String(opt.amount ?? 0),
      earlyBirdAmount:
        opt.earlyBirdAmount !== null && opt.earlyBirdAmount !== undefined
          ? String(opt.earlyBirdAmount)
          : "",
      earlyBirdClosingAt: toDateTimeLocalValue(opt.earlyBirdClosingAt),
      includedChildren: String(opt.includedChildren ?? 1),
      includedAdults: String(opt.includedAdults ?? 0),
      seatsPerUnit: String(opt.seatsPerUnit ?? 1),
      batchId: opt.batchId || "",
      description: opt.description || "",
      isActive: opt.isActive !== false,
      sortOrder: String(opt.sortOrder ?? 0),
    });
    setFormOpen(true);
    setError("");
    setSuccess("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError("");
    setSuccess("");

    if (!breakdown.isValid) {
      setError(
        "Invalid seat configuration: seatsPerUnit must be between includedChildren and (includedChildren + includedAdults)."
      );
      return;
    }

    const amount = Number(form.amount);
    if (!Number.isInteger(amount) || amount < 0) {
      setError("Price must be a non-negative whole integer in INR.");
      return;
    }

    let earlyBirdAmount = null;
    if (form.earlyBirdAmount !== "") {
      earlyBirdAmount = Number(form.earlyBirdAmount);
      if (!Number.isInteger(earlyBirdAmount) || earlyBirdAmount < 0 || earlyBirdAmount > amount) {
        setError("Early-bird price must be an integer between 0 and the base price.");
        return;
      }
    }

    setSaving(true);
    const payload = {
      optionName: form.optionName.trim(),
      pricingType: form.pricingType,
      amount,
      earlyBirdAmount,
      earlyBirdClosingAt: form.earlyBirdClosingAt
        ? new Date(form.earlyBirdClosingAt).toISOString()
        : null,
      includedChildren: breakdown.includedChildren,
      includedAdults: breakdown.includedAdults,
      seatsPerUnit: breakdown.seatsPerUnit,
      batchId: form.batchId || null,
      description: form.description.trim() || null,
      isActive: Boolean(form.isActive),
      sortOrder: Number(form.sortOrder || 0),
    };

    const url = editingOpt
      ? `/api/admin/workshops/${workshopId}/pricing/${editingOpt.$id}`
      : `/api/admin/workshops/${workshopId}/pricing`;

    const res = await adminApiRequest(url, {
      method: editingOpt ? "PATCH" : "POST",
      body: payload,
    });
    setSaving(false);
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setError(res.error || "Unable to save pricing option.");
      return;
    }

    setFormOpen(false);
    setEditingOpt(null);
    setSuccess(editingOpt ? "Pricing option updated." : "Pricing option created.");
    await loadOptions();
  };

  const handleDelete = async (opt) => {
    setBusyId(opt.$id);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(
      `/api/admin/workshops/${workshopId}/pricing/${opt.$id}`,
      { method: "DELETE" }
    );
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) return setError(res.error || "Unable to delete pricing option.");
    setSuccess("Pricing option deleted.");
    await loadOptions();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#2F251E]">
            Pricing Options ({options.length})
          </h3>
          <p className="text-xs text-[#6B5A4E]">
            Configure INR packages, early-bird pricing, and exact child/adult seat rules. Multi-pass applies within one selected batch.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37]"
        >
          <Plus className="h-4 w-4" />
          Add Pricing Option
        </button>
      </div>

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

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[#D8CBB8] bg-white p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#2F251E]">
              {editingOpt ? `Edit: ${editingOpt.optionName}` : "New Pricing Option"}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {PRICING_PACKAGE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-full border border-[#DDD1C1] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-medium text-[#5C4E43] hover:bg-[#EFE7DA]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Option Name <span className="text-[#8E3224]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.optionName}
                onChange={(e) => setForm({ ...form, optionName: e.target.value })}
                placeholder="e.g., Child + Parent Combo"
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Pricing Type <span className="text-[#8E3224]">*</span>
              </label>
              <select
                value={form.pricingType}
                onChange={(e) => setForm({ ...form, pricingType: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              >
                {PRICING_TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Price (INR) <span className="text-[#8E3224]">*</span>
              </label>
              <input
                type="number"
                required
                min={0}
                step={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Early-Bird Price (INR)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.earlyBirdAmount}
                onChange={(e) => setForm({ ...form, earlyBirdAmount: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Early-Bird Closing Date/Time
              </label>
              <input
                type="datetime-local"
                value={form.earlyBirdClosingAt}
                onChange={(e) => setForm({ ...form, earlyBirdClosingAt: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Batch Association (Optional)
              </label>
              <select
                value={form.batchId}
                onChange={(e) => setForm({ ...form, batchId: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              >
                <option value="">All batches (Workshop-level)</option>
                {batches.map((b) => (
                  <option key={b.$id} value={b.$id}>
                    {b.batchName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Included Children</label>
              <input
                type="number"
                min={0}
                value={form.includedChildren}
                onChange={(e) => setForm({ ...form, includedChildren: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Included Adults</label>
              <input
                type="number"
                min={0}
                value={form.includedAdults}
                onChange={(e) => setForm({ ...form, includedAdults: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Physical Seats Per Unit
              </label>
              <input
                type="number"
                min={1}
                value={form.seatsPerUnit}
                onChange={(e) => setForm({ ...form, seatsPerUnit: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Display-only Seat Breakdown */}
          <div
            className={`rounded-xl border p-3 text-xs ${
              breakdown.isValid
                ? "border-[#D8CBB8] bg-[#FAF7F2] text-[#2F251E]"
                : "border-[#F0C8C0] bg-[#FBEAE7] text-[#8E3224]"
            }`}
          >
            <p className="font-semibold">
              Calculated Seat Breakdown (Display Only — Server Authoritative):
            </p>
            <div className="mt-1.5 flex flex-wrap gap-4">
              <span>Included children: <strong>{breakdown.includedChildren}</strong></span>
              <span>Included adults: <strong>{breakdown.includedAdults}</strong></span>
              <span>Seat-consuming adults: <strong>{breakdown.seatConsumingAdults}</strong></span>
              <span>Observer adults: <strong>{breakdown.observerAdults}</strong></span>
              <span>Physical seats/unit: <strong>{breakdown.seatsPerUnit}</strong></span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Description</label>
              <input
                type="text"
                maxLength={500}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Sort Order</label>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5C4E43]">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-[#DDD1C1]"
              />
              Pricing option is active
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-[#DDD1C1] px-4 py-2 text-sm font-medium text-[#5C4E43]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !breakdown.isValid}
                className="inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingOpt ? "Update Pricing" : "Create Pricing"}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#F3EDE3]" />
          ))}
        </div>
      ) : options.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6B5A4E]">
          No pricing options yet. Add packages for single children, parent combos, or multi-pass entries.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {options.map((opt) => {
            const b = computeDisplaySeatBreakdown(opt);
            const batchName = opt.batchId
              ? batches.find((x) => x.$id === opt.batchId)?.batchName || "Specific Batch"
              : "All Batches";
            return (
              <div
                key={opt.$id}
                className="flex flex-col justify-between rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="flex items-center gap-1.5 font-semibold text-[#2F251E]">
                        <Tag className="h-3.5 w-3.5 text-[#405B45]" />
                        {opt.optionName}
                      </h4>
                      <p className="mt-0.5 text-xs text-[#6B5A4E]">
                        {opt.pricingType} • {batchName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold text-[#2F251E]">
                        {formatInr(opt.amount)}
                      </p>
                      {opt.earlyBirdAmount !== null && opt.earlyBirdAmount !== undefined && (
                        <p className="text-[11px] text-[#405B45]">
                          Early bird: {formatInr(opt.earlyBirdAmount)}
                          {opt.earlyBirdClosingAt
                            ? ` (until ${formatWorkshopDateTime(opt.earlyBirdClosingAt)})`
                            : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#5C4E43]">
                    {b.includedChildren} child, {b.includedAdults} adult ({b.observerAdults} observer) →{" "}
                    <strong>{b.seatsPerUnit} physical seat(s)/unit</strong>
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#F0E9DE] pt-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      opt.isActive
                        ? "bg-[#E7F2E8] text-[#2F5233]"
                        : "bg-[#F0E9DE] text-[#6B5A4E]"
                    }`}
                  >
                    {opt.isActive ? "Active" : "Inactive"}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(opt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DDD1C1] px-2.5 py-1 text-xs font-medium text-[#2F251E]"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId === opt.$id}
                      onClick={() => handleDelete(opt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#F0C8C0] px-2.5 py-1 text-xs font-medium text-[#8E3224]"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
