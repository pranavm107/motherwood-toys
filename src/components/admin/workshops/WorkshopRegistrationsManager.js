"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  Download,
  Eye,
  XCircle,
  MessageCircle,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import { fetchWorkshopRegistrations } from "@/lib/adminWorkshopRegistrationsClient";
import {
  adminApiRequest,
  formatInr,
  formatWorkshopDateTime,
} from "@/lib/adminWorkshopsClient";
import { getWorkshopRegistrantWhatsAppUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

const REG_STATUSES = ["CONFIRMED", "PENDING", "ATTENDED", "CANCELLED"];

function parseChildren(reg) {
  if (reg.participantsSnapshot) {
    try {
      const parsed = JSON.parse(reg.participantsSnapshot);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fallback
    }
  }
  if (reg.childName) {
    return [{ name: reg.childName, age: reg.childAge ?? null }];
  }
  return [];
}

export default function WorkshopRegistrationsManager({
  workshopId,
  workshopTitle = "",
  batches = [],
  onUnauthorized,
}) {
  const [registrations, setRegistrations] = useState([]);
  const [summary, setSummary] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);

  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [regError, setRegError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedReg, setSelectedReg] = useState(null);
  const [cancellingId, setCancellingId] = useState("");

  const regRequestSeqRef = useRef(0);
  const regsRef = useRef(registrations);
  useEffect(() => {
    regsRef.current = registrations;
  }, [registrations]);

  const loadRegistrations = useCallback(
    async ({ cursor = "", append = false, reset = false } = {}) => {
      const seq = ++regRequestSeqRef.current;
      if (reset) {
        setRegistrations([]);
      }
      if (append) setLoadingMore(true);
      else setLoading(true);

      const res = await fetchWorkshopRegistrations({
        workshopId,
        batchId: batchFilter,
        search,
        status: statusFilter,
        cursor,
        limit: 25,
        currentRegistrations: reset ? [] : regsRef.current,
      });

      if (seq !== regRequestSeqRef.current) return;

      if (append) setLoadingMore(false);
      else setLoading(false);

      if (!res.ok) {
        setRegError(res.error || "Unable to load registrations.");
        return;
      }

      setRegError("");
      setRegistrations((prev) =>
        append ? [...prev, ...res.registrations] : res.registrations
      );
      if (res.summary) setSummary(res.summary);
      setNextCursor(res.nextCursor || null);
      setHasMore(Boolean(res.hasMore));
    },
    [workshopId, batchFilter, search, statusFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadRegistrations({ append: false, reset: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [loadRegistrations]);

  const handleCancelRegistration = async (reg) => {
    if (cancellingId || reg.status === "CANCELLED") return;
    setCancellingId(reg.$id);
    setRegError("");
    setSuccess("");

    const res = await adminApiRequest(
      `/api/admin/workshops/${workshopId}/registrations/${reg.$id}`,
      { method: "PATCH", body: { status: "CANCELLED" } }
    );
    setCancellingId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setRegError(res.error || "Unable to cancel registration.");
      return;
    }

    setSuccess(`Registration for ${reg.customerName} cancelled and seats released.`);
    setSelectedReg(null);
    await loadRegistrations({ append: false });
  };

  const batchMap = new Map(batches.map((b) => [b.$id, b.batchName]));
  const csvParams = new URLSearchParams({
    format: "csv",
    status: statusFilter,
  });
  if (batchFilter) csvParams.set("batchId", batchFilter);
  if (search.trim()) csvParams.set("search", search.trim());

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5">
          <p className="text-[11px] font-medium uppercase text-[#7A685B]">Active Registrations</p>
          <p className="mt-1 text-xl font-semibold text-[#2F251E]">
            {summary?.registrationCount ?? registrations.filter((r) => r.status !== "CANCELLED").length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5">
          <p className="text-[11px] font-medium uppercase text-[#7A685B]">Total Participants</p>
          <p className="mt-1 text-xl font-semibold text-[#2F251E]">
            {summary?.totalParticipants ?? "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5">
          <p className="text-[11px] font-medium uppercase text-[#7A685B]">Physical Seats Consumed</p>
          <p className="mt-1 text-xl font-semibold text-[#405B45]">
            {summary?.seatsBooked ?? "—"}
          </p>
        </div>
      </div>

      {regError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#F0C8C0] bg-[#FBEAE7] p-3 text-sm text-[#8E3224]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{regError}</span>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-[#C8DFCB] bg-[#E7F2E8] p-3 text-sm text-[#2F5233]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Filters + CSV Export */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7A6B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name or phone..."
            aria-label="Search registrations"
            className="w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          aria-label="Filter by batch"
          className="rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
        >
          <option value="">All Batches</option>
          {batches.map((b) => (
            <option key={b.$id} value={b.$id}>
              {b.batchName}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by registration status"
          className="rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm"
        >
          <option value="ALL">All Statuses</option>
          {REG_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <a
          href={`/api/admin/workshops/${encodeURIComponent(workshopId)}/registrations?${csvParams.toString()}`}
          className="inline-flex items-center gap-2 rounded-xl border border-[#DDD1C1] bg-[#FAF7F2] px-3.5 py-2 text-xs font-medium text-[#2F251E] hover:bg-[#EFE7DA]"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </a>
      </div>

      {/* Registrations List */}
      {loading ? (
        <div className="space-y-2 rounded-2xl border border-[#E3D9CB] bg-white p-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-[#F3EDE3]" />
          ))}
        </div>
      ) : registrations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D8CBB8] bg-white p-10 text-center text-sm text-[#6B5A4E]">
          No registrations match the current filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E3D9CB] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAE1D4] bg-[#FBF9F5] text-xs font-semibold uppercase text-[#6B5A4E]">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Batch & Package</th>
                <th className="px-4 py-3">Participants / Seats</th>
                <th className="px-4 py-3">Final Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Registered</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E9DE]">
              {registrations.map((reg) => {
                const kids = parseChildren(reg);
                const seats = reg.seatsConsumed ?? reg.numberOfParticipants ?? 1;
                const totalP = reg.totalParticipants ?? seats;
                return (
                  <tr key={reg.$id} className="hover:bg-[#FCFBF8]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#2F251E]">{reg.customerName}</p>
                      <p className="text-xs text-[#6B5A4E]">{reg.phone}</p>
                      {kids.length > 0 && (
                        <p className="text-[11px] text-[#7A685B]">
                          Children: {kids.map((k) => `${k.name}${k.age ? ` (${k.age}y)` : ""}`).join(", ")}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5C4E43]">
                      <p className="font-medium text-[#2F251E]">
                        {reg.batchId ? batchMap.get(reg.batchId) || reg.batchId : "Default Session"}
                      </p>
                      <p>{reg.pricingLabel || "Standard"}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#2F251E]">
                      <p>{totalP} participant(s)</p>
                      <p className="text-[#405B45] font-medium">{seats} seat(s)</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#2F251E]">
                      {reg.finalAmountSnapshot !== null && reg.finalAmountSnapshot !== undefined
                        ? formatInr(reg.finalAmountSnapshot)
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          reg.status === "CANCELLED"
                            ? "bg-[#FBEAE7] text-[#8E3224]"
                            : "bg-[#E7F2E8] text-[#2F5233]"
                        }`}
                      >
                        {reg.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-[#7A685B]">
                      {formatWorkshopDateTime(reg.$createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedReg(reg)}
                          title="View details"
                          aria-label={`View registration ${reg.customerName}`}
                          className="rounded-lg p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <a
                          href={getWorkshopRegistrantWhatsAppUrl(reg, workshopTitle)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => trackWhatsAppEnquiry("admin_workshop_registrations")}
                          title="Message on WhatsApp"
                          className="rounded-lg p-1.5 text-[#405B45] hover:bg-[#E7F2E8]"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        {reg.status !== "CANCELLED" && (
                          <button
                            type="button"
                            disabled={cancellingId === reg.$id}
                            onClick={() => handleCancelRegistration(reg)}
                            title="Cancel registration"
                            aria-label={`Cancel registration for ${reg.customerName}`}
                            className="rounded-lg p-1.5 text-[#8E3224] hover:bg-[#FBEAE7]"
                          >
                            {cancellingId === reg.$id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <XCircle className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {hasMore && (
            <div className="border-t border-[#F0E9DE] p-3 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadRegistrations({ cursor: nextCursor, append: true })}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DDD1C1] px-4 py-2 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load More Registrations
              </button>
            </div>
          )}
        </div>
      )}

      {/* Registration Details Modal */}
      {selectedReg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reg-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E3D9CB] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <h4 id="reg-detail-title" className="text-lg font-semibold text-[#2F251E]">
                Registration Details
              </h4>
              <button
                type="button"
                onClick={() => setSelectedReg(null)}
                aria-label="Close details"
                className="rounded-lg p-1 text-[#6B5A4E] hover:bg-[#F0E9DE]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[#7A685B]">Customer</dt>
                <dd className="font-medium text-[#2F251E]">{selectedReg.customerName}</dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Phone</dt>
                <dd className="font-medium text-[#2F251E]">{selectedReg.phone}</dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Email</dt>
                <dd className="font-medium text-[#2F251E]">{selectedReg.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Status</dt>
                <dd className="font-semibold text-[#2F251E]">{selectedReg.status}</dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Batch</dt>
                <dd className="font-medium text-[#2F251E]">
                  {selectedReg.batchId
                    ? batchMap.get(selectedReg.batchId) || selectedReg.batchId
                    : "Default Session"}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Package</dt>
                <dd className="font-medium text-[#2F251E]">
                  {selectedReg.pricingLabel || "Standard"}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Participants / Physical Seats</dt>
                <dd className="font-medium text-[#2F251E]">
                  {selectedReg.totalParticipants ?? selectedReg.numberOfParticipants} participants /{" "}
                  {selectedReg.seatsConsumed ?? selectedReg.numberOfParticipants} seats
                </dd>
              </div>
              <div>
                <dt className="text-[#7A685B]">Final Amount Snapshot</dt>
                <dd className="font-semibold text-[#2F251E]">
                  {selectedReg.finalAmountSnapshot !== null &&
                  selectedReg.finalAmountSnapshot !== undefined
                    ? `${formatInr(selectedReg.finalAmountSnapshot)} (Base ${formatInr(
                        selectedReg.baseAmountSnapshot
                      )}, Disc ${formatInr(selectedReg.discountAmountSnapshot)})`
                    : "—"}
                </dd>
              </div>
            </dl>

            {parseChildren(selectedReg).length > 0 && (
              <div className="mt-4 rounded-xl bg-[#FAF7F2] p-3 text-xs">
                <p className="font-semibold text-[#2F251E]">Child Participants</p>
                <ul className="mt-1 list-inside list-disc text-[#5C4E43]">
                  {parseChildren(selectedReg).map((c, idx) => (
                    <li key={idx}>
                      {c.name} {c.age ? `(Age ${c.age})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedReg.message && (
              <div className="mt-3 rounded-xl bg-[#FAF7F2] p-3 text-xs text-[#5C4E43]">
                <p className="font-semibold text-[#2F251E]">Notes</p>
                <p className="mt-1">{selectedReg.message}</p>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              {selectedReg.status !== "CANCELLED" && (
                <button
                  type="button"
                  disabled={cancellingId === selectedReg.$id}
                  onClick={() => handleCancelRegistration(selectedReg)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8E3224] px-4 py-2 text-xs font-medium text-white hover:bg-[#73261B]"
                >
                  {cancellingId === selectedReg.$id && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Cancel Registration & Release Seats
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedReg(null)}
                className="rounded-xl border border-[#DDD1C1] px-4 py-2 text-xs font-medium text-[#5C4E43]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
