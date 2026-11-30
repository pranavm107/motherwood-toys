"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Users,
  Calendar,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ExternalLink,
  X,
} from "lucide-react";
import {
  WORKSHOP_CATEGORIES,
  adminApiRequest,
  formatWorkshopDate,
} from "@/lib/adminWorkshopsClient";

function getAvailabilityBadgeClass(availability) {
  switch (availability) {
    case "Open":
      return "bg-[#E7F2E8] text-[#2F5233] border-[#C8DFCB]";
    case "Fully Booked":
      return "bg-[#FBEAE7] text-[#8E3224] border-[#F0C8C0]";
    case "Not Open":
      return "bg-[#FDF4E2] text-[#8A5A12] border-[#F0DBB0]";
    default:
      return "bg-[#F0E9DE] text-[#5C4E43] border-[#DFD3C3]";
  }
}

function getLifecycleBadgeClass(lifecycle) {
  switch (lifecycle) {
    case "Upcoming":
      return "bg-[#E7F2E8] text-[#2F5233] border-[#C8DFCB]";
    case "Completed":
      return "bg-[#ECE8E1] text-[#5C4E43] border-[#D8CFC2]";
    case "Cancelled":
      return "bg-[#FBEAE7] text-[#8E3224] border-[#F0C8C0]";
    default:
      return "bg-[#FDF4E2] text-[#8A5A12] border-[#F0DBB0]";
  }
}

export default function AdminWorkshopsClient() {
  const router = useRouter();
  const [summary, setSummary] = useState(null);
  const [workshops, setWorkshops] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [timeframe, setTimeframe] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [togglingId, setTogglingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const controllerRef = useRef(null);
  const seqRef = useRef(0);
  const debounceRef = useRef(null);
  const hasMountedRef = useRef(false);
  const prevSearchRef = useRef(search);

  const loadWorkshops = useCallback(
    async (targetPage = 1) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const seq = ++seqRef.current;

      setLoading(true);

      const params = new URLSearchParams({
        page: String(targetPage),
        limit: "10",
        status: statusFilter,
        category: categoryFilter,
        timeframe,
      });
      if (search.trim()) params.set("search", search.trim());

      const res = await adminApiRequest(
        `/api/admin/workshops?${params.toString()}`,
        {
          signal: controller.signal,
          timeoutMs: 10000,
        }
      );

      if (res.aborted || seq !== seqRef.current) return;

      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok) {
        setError(res.error || "Unable to load workshops.");
        setLoading(false);
        return;
      }
      setError("");
      if (res.data.summary) setSummary(res.data.summary);
      setWorkshops(res.data.workshops || []);
      if (res.data.pagination) setPagination(res.data.pagination);
      setLoading(false);
    },
    [statusFilter, categoryFilter, timeframe, search, router]
  );

  useEffect(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const searchChanged = prevSearchRef.current !== search;
    prevSearchRef.current = search;

    if (!hasMountedRef.current || !searchChanged) {
      hasMountedRef.current = true;
      loadWorkshops(1);
    } else {
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        loadWorkshops(1);
      }, 250);
    }

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      controllerRef.current?.abort();
    };
  }, [loadWorkshops, search]);

  const handleTogglePublish = async (ws) => {
    if (togglingId) return;
    setTogglingId(ws.$id);
    setError("");
    setSuccess("");
    const nextPublished = !ws.isPublished;
    const res = await adminApiRequest(`/api/admin/workshops/${ws.$id}`, {
      method: "PATCH",
      body: {
        published: nextPublished,
        status: nextPublished ? "upcoming" : "draft",
      },
    });
    setTogglingId("");
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) {
      setError(res.error || "Unable to update publishing status.");
      return;
    }
    setSuccess(
      nextPublished
        ? `"${ws.title}" is now published.`
        : `"${ws.title}" moved to draft.`
    );
    await loadWorkshops(pagination.page);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(
      `/api/admin/workshops/${deleteTarget.$id}`,
      { method: "DELETE" }
    );
    setDeleting(false);
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) {
      setError(res.error || "Unable to delete workshop.");
      setDeleteTarget(null);
      return;
    }
    setSuccess(`Deleted "${deleteTarget.title}".`);
    setDeleteTarget(null);
    await loadWorkshops(pagination.page);
  };

  const statCards = [
    { label: "Total Workshops", value: summary?.totalWorkshops ?? null },
    { label: "Published", value: summary?.publishedWorkshops ?? null },
    { label: "Drafts", value: summary?.draftWorkshops ?? null },
    { label: "Upcoming", value: summary?.upcomingWorkshops ?? null },
    { label: "Open Registrations", value: summary?.openRegistrations ?? null },
    { label: "Fully Booked", value: summary?.fullyBookedWorkshops ?? null },
    { label: "Total Registrations", value: summary?.totalRegistrations ?? null },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#2F251E]">
            Workshops
          </h1>
          <p className="mt-1 text-sm text-[#6B5A4E]">
            Manage woodworking workshops, session batches, pricing packages,
            gallery media, and participant registrations.
          </p>
        </div>
        <Link
          href="/admin/workshops/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#405B45] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#334A37] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#405B45] focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" />
          New Workshop
        </Link>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 shadow-xs"
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#7A685B]">
              {card.label}
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-[#2F251E]">
              {loading || card.value === null || card.value === undefined
                ? "—"
                : card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Feedback Banners */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-[#F0C8C0] bg-[#FBEAE7] px-4 py-3 text-sm text-[#8E3224]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="rounded-lg p-1 hover:bg-[#F5D6D0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-2xl border border-[#C8DFCB] bg-[#E7F2E8] px-4 py-3 text-sm text-[#2F5233]"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss message"
            className="rounded-lg p-1 hover:bg-[#D5E9D7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7A6B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by workshop title, location, or category..."
            aria-label="Search workshops"
            className="w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] py-2 pl-9 pr-3 text-sm text-[#2F251E] placeholder:text-[#8C7A6B] focus:border-[#405B45] focus:outline-none focus:ring-2 focus:ring-[#405B45]/20"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm text-[#2F251E] focus:border-[#405B45] focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="upcoming">Upcoming</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm text-[#2F251E] focus:border-[#405B45] focus:outline-none"
        >
          <option value="ALL">All Categories</option>
          {WORKSHOP_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          aria-label="Filter by timeframe"
          className="rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm text-[#2F251E] focus:border-[#405B45] focus:outline-none"
        >
          <option value="ALL">All Dates</option>
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
        </select>
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-6">
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="h-14 animate-pulse rounded-xl bg-[#F3EDE3]"
            />
          ))}
        </div>
      ) : error && workshops.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#F0C8C0] bg-white px-6 py-12 text-center">
          <AlertCircle className="h-10 w-10 text-[#8E3224]" />
          <h2 className="mt-3 text-base font-semibold text-[#2F251E]">
            Unable to load workshops
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#6B5A4E]">
            {error}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadWorkshops(1);
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37]"
          >
            Retry
          </button>
        </div>
      ) : workshops.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8CBB8] bg-white px-6 py-14 text-center">
          <Calendar className="h-10 w-10 text-[#9B8978]" />
          <h2 className="mt-3 text-base font-semibold text-[#2F251E]">
            No workshops found
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#6B5A4E]">
            {search || statusFilter !== "ALL" || categoryFilter !== "ALL"
              ? "Try adjusting your search or filter criteria."
              : "Create your first workshop to configure batches, pricing options, and accept registrations."}
          </p>
          <Link
            href="/admin/workshops/new"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37]"
          >
            <Plus className="h-4 w-4" />
            Create Workshop
          </Link>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E3D9CB] bg-white lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE1D4] bg-[#FBF9F5] text-xs font-semibold uppercase tracking-wide text-[#6B5A4E]">
                <tr>
                  <th className="px-4 py-3.5">Workshop</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Event Date</th>
                  <th className="px-4 py-3.5">Batches</th>
                  <th className="px-4 py-3.5">Registrations</th>
                  <th className="px-4 py-3.5">Availability</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Last Updated</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9DE]">
                {workshops.map((ws) => (
                  <tr
                    key={ws.$id}
                    className="transition hover:bg-[#FCFBF8]"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg border border-[#E3D9CB] bg-[#F4EFE6]">
                          {ws.imageUrl ? (
                            <img
                              src={ws.imageUrl}
                              alt={ws.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#9B8978]">
                              <Calendar className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/admin/workshops/${ws.$id}`}
                            className="block truncate font-medium text-[#2F251E] hover:text-[#405B45]"
                          >
                            {ws.title}
                          </Link>
                          <p className="truncate text-xs text-[#7A685B]">
                            /{ws.slug}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#5C4E43]">
                      {ws.category || "—"}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-[#5C4E43]">
                      {formatWorkshopDate(ws.eventDate)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#2F251E]">
                      {ws.batchCount ?? ws.batches?.length ?? 0}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#2F251E]">
                      {ws.registrationCount ?? 0}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getAvailabilityBadgeClass(
                          ws.registrationAvailability
                        )}`}
                      >
                        {ws.registrationAvailability || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getLifecycleBadgeClass(
                          ws.lifecycleStatus
                        )}`}
                      >
                        {ws.lifecycleStatus || (ws.isPublished ? "Upcoming" : "Draft")}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-[#7A685B]">
                      {formatWorkshopDate(ws.$updatedAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        {ws.isPublished && (
                          <Link
                            href={`/workshops/${ws.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            title="View public page"
                            aria-label={`View ${ws.title}`}
                            className="rounded-lg p-1.5 text-[#6B5A4E] hover:bg-[#F0E9DE] hover:text-[#2F251E]"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        )}
                        <Link
                          href={`/admin/workshops/${ws.$id}`}
                          title="Edit workshop"
                          aria-label={`Edit ${ws.title}`}
                          className="rounded-lg p-1.5 text-[#6B5A4E] hover:bg-[#F0E9DE] hover:text-[#2F251E]"
                        >
                          <Pencil className="h-4 w-4" />
                        </Link>
                        <Link
                          href={`/admin/workshops/${ws.$id}?tab=registrations`}
                          title="View registrations"
                          aria-label={`Registrations for ${ws.title}`}
                          className="rounded-lg p-1.5 text-[#6B5A4E] hover:bg-[#F0E9DE] hover:text-[#2F251E]"
                        >
                          <Users className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(ws)}
                          disabled={togglingId === ws.$id}
                          title={ws.isPublished ? "Unpublish" : "Publish"}
                          aria-label={
                            ws.isPublished
                              ? `Unpublish ${ws.title}`
                              : `Publish ${ws.title}`
                          }
                          className="rounded-lg p-1.5 text-[#6B5A4E] hover:bg-[#F0E9DE] hover:text-[#2F251E] disabled:opacity-50"
                        >
                          {togglingId === ws.$id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : ws.isPublished ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ws)}
                          title="Delete workshop"
                          aria-label={`Delete ${ws.title}`}
                          className="rounded-lg p-1.5 text-[#8E3224] hover:bg-[#FBEAE7]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="space-y-3 lg:hidden">
            {workshops.map((ws) => (
              <div
                key={ws.$id}
                className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E3D9CB] bg-[#F4EFE6]">
                    {ws.imageUrl ? (
                      <img
                        src={ws.imageUrl}
                        alt={ws.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#9B8978]">
                        <Calendar className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/admin/workshops/${ws.$id}`}
                      className="block truncate font-semibold text-[#2F251E]"
                    >
                      {ws.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-[#6B5A4E]">
                      {ws.category || "Uncategorized"} •{" "}
                      {formatWorkshopDate(ws.eventDate)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${getLifecycleBadgeClass(
                          ws.lifecycleStatus
                        )}`}
                      >
                        {ws.lifecycleStatus}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${getAvailabilityBadgeClass(
                          ws.registrationAvailability
                        )}`}
                      >
                        {ws.registrationAvailability}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#FAF7F2] p-2.5 text-center text-xs">
                  <div>
                    <p className="text-[#7A685B]">Batches</p>
                    <p className="font-semibold text-[#2F251E]">
                      {ws.batchCount ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#7A685B]">Registrations</p>
                    <p className="font-semibold text-[#2F251E]">
                      {ws.registrationCount ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#7A685B]">Updated</p>
                    <p className="font-semibold text-[#2F251E]">
                      {formatWorkshopDate(ws.$updatedAt)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#F0E9DE] pt-3">
                  <Link
                    href={`/admin/workshops/${ws.$id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD1C1] px-3 py-1.5 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Link>
                  <Link
                    href={`/admin/workshops/${ws.$id}?tab=registrations`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD1C1] px-3 py-1.5 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Registrations
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(ws)}
                    disabled={togglingId === ws.$id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD1C1] px-3 py-1.5 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2]"
                  >
                    {ws.isPublished ? "Unpublish" : "Publish"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ws)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0C8C0] px-3 py-1.5 text-xs font-medium text-[#8E3224] hover:bg-[#FBEAE7]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between rounded-2xl border border-[#E3D9CB] bg-white px-4 py-3 text-sm">
              <span className="text-xs text-[#6B5A4E]">
                Page {pagination.page} of {pagination.totalPages} (
                {pagination.total} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => loadWorkshops(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DDD1C1] px-3 py-1.5 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => loadWorkshops(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DDD1C1] px-3 py-1.5 text-xs font-medium text-[#2F251E] hover:bg-[#FAF7F2] disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-ws-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3D9CB] bg-white p-6 shadow-xl">
            <h2
              id="delete-ws-title"
              className="text-lg font-semibold text-[#2F251E]"
            >
              Delete workshop?
            </h2>
            <p className="mt-2 text-sm text-[#5C4E43]">
              This will permanently delete{" "}
              <span className="font-semibold">{deleteTarget.title}</span> along
              with its batches, pricing options, gallery references, and
              associated registrations. This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-xl border border-[#DDD1C1] px-4 py-2 text-sm font-medium text-[#5C4E43] hover:bg-[#FAF7F2]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8E3224] px-4 py-2 text-sm font-medium text-white hover:bg-[#73261B] disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete Workshop
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
