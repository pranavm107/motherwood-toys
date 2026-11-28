"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  MessageCircle,
  Eye,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Paperclip,
} from "lucide-react";
import { getCustomerFollowUpWhatsAppUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";
import EnquiryNotesPanel from "@/components/EnquiryNotesPanel";
import { createEnquiryFetchController } from "@/lib/enquiryFetchController";

const STATUS_OPTIONS = [
  "NEW",
  "CONTACTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

const STATUS_STYLES = {
  NEW: "bg-[#B86D4D]/15 text-[#B86D4D]",
  CONTACTED: "bg-[#C69A6B]/20 text-[#35251D]",
  IN_PROGRESS: "bg-[#405B45]/15 text-[#405B45]",
  COMPLETED: "bg-[#405B45] text-white",
  CANCELLED: "bg-[#F0E9DE] text-[#6B5A4E]",
};

const TYPE_STYLES = {
  GENERAL: "bg-[#F0E9DE] text-[#35251D]",
  PRODUCT: "bg-[#405B45]/10 text-[#405B45]",
  CUSTOM_DESIGN: "bg-[#B86D4D]/10 text-[#B86D4D]",
  INSTITUTIONAL: "bg-[#35251D]/10 text-[#35251D]",
};

function formatDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export default function AdminEnquiriesClient() {
  const [summary, setSummary] = useState({
    total: 0,
    NEW: 0,
    CONTACTED: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
  });
  const [enquiries, setEnquiries] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState("");
  const [enquiryType, setEnquiryType] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sort, setSort] = useState("newest");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [attachmentFailed, setAttachmentFailed] = useState(false);

  const hasMountedRef = useRef(false);
  const prevSearchRef = useRef(search);
  const fetchControllerRef = useRef(null);

  const getController = useCallback(() => {
    if (fetchControllerRef.current === null) {
      fetchControllerRef.current = createEnquiryFetchController({
        debounceMs: 300,
        onSuccess: (data) => {
          setError("");
          if (data.summary) setSummary(data.summary);
          setEnquiries(data.enquiries || []);
          if (data.pagination) setPagination(data.pagination);
        },
        onError: (err) => {
          setError(
            typeof err === "string"
              ? err
              : err?.message || "Unable to load enquiries."
          );
        },
        onFinally: () => {
          setLoading(false);
        },
      });
    }
    return fetchControllerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      fetchControllerRef.current?.cancelPending();
    };
  }, []);

  const loadEnquiries = useCallback(
    (targetPage = 1, { includeSummary = false } = {}) => {
      return getController().execute({
        page: targetPage,
        limit: 10,
        enquiryType,
        status: statusFilter,
        sort,
        search,
        includeSummary,
      });
    },
    [enquiryType, statusFilter, sort, search, getController]
  );

  useEffect(() => {
    const controller = getController();
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevSearchRef.current = search;
      controller.execute({
        page: 1,
        limit: 10,
        enquiryType,
        status: statusFilter,
        sort,
        search,
        includeSummary: true,
      });
      return;
    }

    const searchChanged = search !== prevSearchRef.current;
    prevSearchRef.current = search;

    if (searchChanged) {
      controller.scheduleSearch({
        page: 1,
        limit: 10,
        enquiryType,
        status: statusFilter,
        sort,
        search,
        includeSummary: false,
      });
      return;
    }

    controller.execute({
      page: 1,
      limit: 10,
      enquiryType,
      status: statusFilter,
      sort,
      search,
      includeSummary: false,
    });
  }, [enquiryType, statusFilter, sort, search, getController]);

  const openDetail = async (item) => {
    setAttachmentFailed(false);
    setSelected(item);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/enquiries/${item.$id}`, {
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.enquiry) {
        setSelected(data.enquiry);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (!selected || newStatus === selected.status) return;

    if (
      newStatus === "CANCELLED" &&
      !window.confirm(
        `Mark enquiry from "${selected.customerName}" as CANCELLED?`
      )
    ) {
      return;
    }

    setUpdatingStatus(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`/api/admin/enquiries/${selected.$id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to update status.");
        return;
      }

      setSelected(data.enquiry);
      setSuccess(
        `Updated status for ${data.enquiry.customerName} to ${newStatus}.`
      );
      loadEnquiries(pagination.page, { includeSummary: true });
    } catch {
      setError("Network error while updating status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const formatSummaryValue = (val) =>
    val === null || val === undefined ? "—" : val;

  const summaryCards = [
    { label: "Total Enquiries", value: formatSummaryValue(summary.total) },
    { label: "New", value: formatSummaryValue(summary.NEW) },
    { label: "Contacted", value: formatSummaryValue(summary.CONTACTED) },
    { label: "In Progress", value: formatSummaryValue(summary.IN_PROGRESS) },
    { label: "Completed", value: formatSummaryValue(summary.COMPLETED) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
          Customer Requests
        </p>
        <h1 className="mt-1 font-serif text-3xl text-[#35251D]">Enquiries</h1>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
              {card.label}
            </p>
            <p className="mt-2 font-serif text-3xl text-[#35251D]">
              {card.value}
            </p>
          </div>
        ))}
      </div>
      {summary.partial && (
        <p className="text-xs text-[#8C5A32]">
          Some summary counts are temporarily unavailable.
        </p>
      )}

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5A4E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or phone..."
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] py-2 pl-9 pr-3 text-sm text-[#252821] outline-hidden focus:border-[#405B45] focus:bg-white"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by enquiry type"
            value={enquiryType}
            onChange={(e) => setEnquiryType(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="ALL">All Types</option>
            <option value="GENERAL">General Enquiry</option>
            <option value="PRODUCT">Product Enquiry</option>
            <option value="CUSTOM_DESIGN">Custom Design</option>
            <option value="INSTITUTIONAL">Institutional Enquiry</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="ALL">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <select
            aria-label="Sort enquiries by date"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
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

      {/* List / Loading / Empty */}
      {loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-[#5C4E43]">
          <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
          Loading enquiries from Appwrite...
        </div>
      ) : enquiries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C4] bg-white p-10 text-center">
          <p className="font-serif text-xl text-[#35251D]">No enquiries found</p>
          <p className="mt-1 text-sm text-[#6B5A4E]">
            Customer enquiries submitted from the website will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mobile Cards */}
          <div className="grid gap-4 md:hidden">
            {enquiries.map((item) => (
              <div
                key={item.$id}
                className="space-y-3 rounded-2xl border border-[#E6DDD0] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-serif text-lg text-[#35251D]">
                      {item.customerName}
                    </p>
                    <p className="text-xs text-[#6B5A4E]">{item.phone}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      STATUS_STYLES[item.status] || STATUS_STYLES.NEW
                    }`}
                  >
                    {item.status.replace("_", " ")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      TYPE_STYLES[item.enquiryType] || TYPE_STYLES.GENERAL
                    }`}
                  >
                    {item.enquiryTypeLabel}
                  </span>
                  {item.hasReferenceImage && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#405B45]">
                      <Paperclip className="h-3 w-3" /> Attachment
                    </span>
                  )}
                </div>
                <p className="line-clamp-2 text-xs text-[#4A3B32]">
                  {item.message}
                </p>
                <div className="flex items-center justify-between border-t border-[#F0E9DE] pt-3">
                  <span className="text-[11px] text-[#6B5A4E]">
                    {formatDate(item.$createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openDetail(item)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#405B45] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <Eye className="h-3.5 w-3.5" /> View
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E6DDD0] bg-[#F8F5EF] text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                <tr>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Message</th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9DE]">
                {enquiries.map((item) => (
                  <tr key={item.$id} className="hover:bg-[#F8F5EF]/60">
                    <td className="px-5 py-4">
                      <p className="font-medium text-[#35251D]">
                        {item.customerName}
                      </p>
                      <p className="text-xs text-[#6B5A4E]">
                        {item.phone}
                        {item.email ? ` · ${item.email}` : ""}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          TYPE_STYLES[item.enquiryType] || TYPE_STYLES.GENERAL
                        }`}
                      >
                        {item.enquiryTypeLabel}
                      </span>
                    </td>
                    <td className="max-w-xs px-5 py-4">
                      <p className="truncate text-xs text-[#4A3B32]">
                        {item.message}
                      </p>
                      {item.hasReferenceImage && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#405B45]">
                          <Paperclip className="h-3 w-3" /> Private attachment
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-[#6B5A4E]">
                      {formatDate(item.$createdAt)}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_STYLES[item.status] || STATUS_STYLES.NEW
                        }`}
                      >
                        {item.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(item)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3.5 py-1.5 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]"
                      >
                        <Eye className="h-3.5 w-3.5" /> Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.searchTruncated && (
            <p className="pt-2 text-xs text-[#8C5A32]">
              Showing matches from the first{" "}
              {(pagination.scannedLimit || 1000).toLocaleString()} enquiries.
              Narrow your type or status filter to search older records.
            </p>
          )}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[#5C4E43]">
              <span>
                Page {pagination.page} of {pagination.totalPages} (
                {pagination.total} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => loadEnquiries(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold text-[#35251D] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => loadEnquiries(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold text-[#35251D] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl sm:p-8">
            <div className="flex items-start justify-between border-b border-[#F0E9DE] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      TYPE_STYLES[selected.enquiryType] || TYPE_STYLES.GENERAL
                    }`}
                  >
                    {selected.enquiryTypeLabel}
                  </span>
                  <span className="text-xs text-[#6B5A4E]">
                    {formatDate(selected.$createdAt)}
                  </span>
                </div>
                <h2 className="mt-2 font-serif text-2xl text-[#35251D]">
                  {selected.customerName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close enquiry detail"
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-[#5C4E43]">
                <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
                Loading enquiry details...
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="grid gap-4 rounded-2xl bg-[#F8F5EF] p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5A4E]">
                      Phone / WhatsApp
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#35251D]">
                      {selected.phone}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5A4E]">
                      Email
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#35251D]">
                      {selected.email || "Not provided"}
                    </p>
                  </div>
                  {(selected.productName || selected.productId) && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5A4E]">
                        Product
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-[#35251D]">
                        {selected.productName || selected.productId}
                        {selected.productCode ? ` (${selected.productCode})` : ""}
                      </p>
                    </div>
                  )}
                  {selected.budget && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5A4E]">
                        Budget
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-[#35251D]">
                        {selected.budget}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                    Customer Message
                  </p>
                  <p className="mt-2 whitespace-pre-wrap rounded-2xl border border-[#E6DDD0] bg-white p-4 text-sm leading-relaxed text-[#35251D]">
                    {selected.message}
                  </p>
                </div>

                {/* Private Reference Attachment */}
                {selected.hasReferenceImage && selected.referenceFileId && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                      Private Reference Image
                    </p>
                    {attachmentFailed ? (
                      <p className="mt-2 rounded-xl border border-[#E6DDD0] bg-[#F8F5EF] p-3 text-xs text-[#6B5A4E]">
                        Reference attachment could not be loaded (it may have
                        been deleted from storage).
                      </p>
                    ) : (
                      <div className="mt-2 overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#F8F5EF] p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/admin/enquiries/${selected.$id}/attachments/${selected.referenceFileId}`}
                          alt={`Reference image for ${selected.customerName}`}
                          onError={() => setAttachmentFailed(true)}
                          className="max-h-72 w-full rounded-xl object-contain"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Status Management & Explicit WhatsApp Follow-Up */}
                <div className="grid gap-4 border-t border-[#F0E9DE] pt-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="enquiry-status-select"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]"
                    >
                      Status
                    </label>
                    <select
                      id="enquiry-status-select"
                      disabled={updatingStatus}
                      value={selected.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2.5 text-sm font-medium text-[#35251D]"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col justify-end">
                    <a
                      href={getCustomerFollowUpWhatsAppUrl({
                        customerPhone: selected.phone,
                        customerName: selected.customerName,
                        enquiryTypeLabel: selected.enquiryTypeLabel,
                        productName: selected.productName,
                        productCode: selected.productCode,
                        enquiryId: selected.$id,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackWhatsAppEnquiry(
                          "admin_enquiry_followup",
                          selected.$id
                        )
                      }
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#324937]"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Follow Up on WhatsApp
                    </a>
                  </div>
                </div>

                {/* Private Internal Notes (Admin Only) */}
                <EnquiryNotesPanel key={selected.$id} enquiryId={selected.$id} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

