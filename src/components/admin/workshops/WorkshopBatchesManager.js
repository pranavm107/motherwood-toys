"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Power,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Clock,
  Info,
} from "lucide-react";
import {
  PARENT_PARTICIPATION_OPTIONS,
  adminApiRequest,
  formatWorkshopDate,
  toDateInputValue,
} from "@/lib/adminWorkshopsClient";

const EMPTY_BATCH = {
  batchName: "",
  eventDate: "",
  startTime: "10:00 AM",
  endTime: "1:00 PM",
  minimumAge: "",
  maximumAge: "",
  parentParticipation: "with_parents",
  projectActivity: "",
  capacity: "12",
  isActive: true,
  sortOrder: "0",
};

export default function WorkshopBatchesManager({ workshopId, onUnauthorized }) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [editingBatch, setEditingBatch] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_BATCH);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const loadBatches = useCallback(async () => {
    setLoading(true);
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/batches`);
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setError(res.error || "Unable to load batches.");
      setLoading(false);
      return;
    }
    setError("");
    setBatches(res.data.batches || []);
    setLoading(false);
  }, [workshopId, onUnauthorized]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadBatches();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadBatches]);

  const activeCount = batches.filter((b) => b.isActive !== false).length;

  const openCreate = () => {
    setEditingBatch(null);
    setForm({ ...EMPTY_BATCH, sortOrder: String(batches.length) });
    setFormOpen(true);
    setError("");
    setSuccess("");
  };

  const openEdit = (batch) => {
    setEditingBatch(batch);
    setForm({
      batchName: batch.batchName || "",
      eventDate: toDateInputValue(batch.eventDate),
      startTime: batch.startTime || "10:00 AM",
      endTime: batch.endTime || "1:00 PM",
      minimumAge: batch.minimumAge ?? "",
      maximumAge: batch.maximumAge ?? "",
      parentParticipation: batch.parentParticipation || "both",
      projectActivity: batch.projectActivity || "",
      capacity: String(batch.capacity ?? 10),
      isActive: batch.isActive !== false,
      sortOrder: String(batch.sortOrder ?? 0),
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

    const cap = Number(form.capacity);
    if (!Number.isInteger(cap) || cap < 1) {
      setError("Capacity must be a positive whole number.");
      return;
    }
    if (editingBatch && cap < Number(editingBatch.capacity || 0)) {
      setError(
        "Capacity cannot be reduced. Deactivate this batch and create a new batch with the lower capacity."
      );
      return;
    }

    setSaving(true);
    const payload = {
      batchName: form.batchName.trim(),
      eventDate: form.eventDate ? new Date(form.eventDate).toISOString() : null,
      startTime: form.startTime.trim(),
      endTime: form.endTime.trim(),
      minimumAge: form.minimumAge === "" ? null : Number(form.minimumAge),
      maximumAge: form.maximumAge === "" ? null : Number(form.maximumAge),
      parentParticipation: form.parentParticipation,
      projectActivity: form.projectActivity.trim() || null,
      capacity: cap,
      isActive: Boolean(form.isActive),
      sortOrder: Number(form.sortOrder || 0),
    };

    const url = editingBatch
      ? `/api/admin/workshops/${workshopId}/batches/${editingBatch.$id}`
      : `/api/admin/workshops/${workshopId}/batches`;

    const res = await adminApiRequest(url, {
      method: editingBatch ? "PATCH" : "POST",
      body: payload,
    });
    setSaving(false);
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setError(res.error || "Unable to save batch.");
      return;
    }

    setFormOpen(false);
    setEditingBatch(null);
    setSuccess(editingBatch ? "Batch updated." : "Batch created.");
    await loadBatches();
  };

  const handleToggleActive = async (batch) => {
    setBusyId(batch.$id);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(
      `/api/admin/workshops/${workshopId}/batches/${batch.$id}`,
      { method: "PATCH", body: { isActive: !batch.isActive } }
    );
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) return setError(res.error || "Unable to update batch status.");
    setSuccess(batch.isActive ? "Batch deactivated." : "Batch activated.");
    await loadBatches();
  };

  const handleDelete = async (batch) => {
    setBusyId(batch.$id);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(
      `/api/admin/workshops/${workshopId}/batches/${batch.$id}`,
      { method: "DELETE" }
    );
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) return setError(res.error || "Unable to delete batch.");
    setSuccess("Batch deleted.");
    await loadBatches();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#2F251E]">
            Session Batches ({activeCount}/10 active)
          </h3>
          <p className="text-xs text-[#6B5A4E]">
            Configure multiple dates, age groups, parent participation rules, and per-batch capacities.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={activeCount >= 10}
          className="inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Batch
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
          <h4 className="text-sm font-semibold text-[#2F251E]">
            {editingBatch ? `Edit Batch: ${editingBatch.batchName}` : "New Batch"}
          </h4>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Batch Name <span className="text-[#8E3224]">*</span>
              </label>
              <input
                type="text"
                required
                value={form.batchName}
                onChange={(e) => setForm({ ...form, batchName: e.target.value })}
                placeholder="e.g., Morning – Ages 3–6 with Parents"
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Event Date</label>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#5C4E43]">
                  Start Time <span className="text-[#8E3224]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  placeholder="10:00 AM"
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
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  placeholder="1:00 PM"
                  className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Minimum Age (yrs)</label>
              <input
                type="number"
                min={0}
                max={99}
                value={form.minimumAge}
                onChange={(e) => setForm({ ...form, minimumAge: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Maximum Age (yrs)</label>
              <input
                type="number"
                min={0}
                max={99}
                value={form.maximumAge}
                onChange={(e) => setForm({ ...form, maximumAge: e.target.value })}
                placeholder="Blank = no upper limit"
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Parent Participation</label>
              <select
                value={form.parentParticipation}
                onChange={(e) => setForm({ ...form, parentParticipation: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              >
                {PARENT_PARTICIPATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">
                Physical Seat Capacity <span className="text-[#8E3224]">*</span>
              </label>
              <input
                type="number"
                required
                min={editingBatch ? Number(editingBatch.capacity || 1) : 1}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
              />
              {editingBatch && (
                <p className="mt-1 flex items-start gap-1 text-[11px] text-[#7A685B]">
                  <Info className="mt-0.5 h-3 w-3 shrink-0" />
                  Capacity can only be increased. To lower capacity, deactivate this batch and create a new one.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C4E43]">Activity Description</label>
              <input
                type="text"
                value={form.projectActivity}
                onChange={(e) => setForm({ ...form, projectActivity: e.target.value })}
                maxLength={255}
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
              Batch is active for registration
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
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingBatch ? "Update Batch" : "Create Batch"}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#F3EDE3]" />
          ))}
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6B5A4E]">
          No batches configured yet. Add a batch to enable session scheduling and per-batch seat tracking.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {batches.map((b) => {
            const booked = Number(b.seatsBooked ?? 0);
            const cap = Number(b.capacity ?? 0);
            const remaining = Math.max(0, cap - booked);
            const isFull = cap > 0 && remaining === 0;
            return (
              <div
                key={b.$id}
                className="flex flex-col justify-between rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-[#2F251E]">{b.batchName}</h4>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6B5A4E]">
                        <Clock className="h-3.5 w-3.5" />
                        {b.eventDate ? formatWorkshopDate(b.eventDate) : "Workshop Date"} •{" "}
                        {b.startTime} – {b.endTime}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          b.isActive
                            ? "bg-[#E7F2E8] text-[#2F5233]"
                            : "bg-[#F0E9DE] text-[#6B5A4E]"
                        }`}
                      >
                        {b.isActive ? "Active" : "Inactive"}
                      </span>
                      {isFull && (
                        <span className="rounded-full bg-[#FBEAE7] px-2.5 py-0.5 text-[11px] font-medium text-[#8E3224]">
                          Fully Booked
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#FAF7F2] p-2.5 text-center text-xs">
                    <div>
                      <p className="text-[#7A685B]">Capacity</p>
                      <p className="font-semibold text-[#2F251E]">{cap}</p>
                    </div>
                    <div>
                      <p className="text-[#7A685B]">Booked</p>
                      <p className="font-semibold text-[#2F251E]">{booked}</p>
                    </div>
                    <div>
                      <p className="text-[#7A685B]">Remaining</p>
                      <p className="font-semibold text-[#405B45]">{remaining}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#F0E9DE] pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DDD1C1] px-2.5 py-1 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.$id}
                    onClick={() => handleToggleActive(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DDD1C1] px-2.5 py-1 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {b.isActive ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.$id}
                    onClick={() => handleDelete(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#F0C8C0] px-2.5 py-1 text-xs font-medium text-[#8E3224] hover:bg-[#FBEAE7]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
