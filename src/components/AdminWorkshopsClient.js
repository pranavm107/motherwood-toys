"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  Users,
  Download,
  MessageCircle,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { getWorkshopRegistrantWhatsAppUrl, trackWhatsAppEnquiry } from "@/lib/whatsapp";

const REGISTRATION_STATUSES = [
  "CONFIRMED",
  "PENDING",
  "ATTENDED",
  "CANCELLED",
];

const EMPTY_FORM = {
  title: "",
  slug: "",
  description: "",
  location: "",
  eventDate: "",
  startTime: "10:00 AM",
  endTime: "12:00 PM",
  price: "0",
  capacity: "12",
  isPublished: false,
};

function formatDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
  } catch {
    return iso;
  }
}

export default function AdminWorkshopsClient() {
  const [summary, setSummary] = useState({
    totalWorkshops: 0,
    publishedWorkshops: 0,
    draftWorkshops: 0,
    upcomingWorkshops: 0,
    totalRegistrations: 0,
  });
  const [workshops, setWorkshops] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [timeframe, setTimeframe] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Create / Edit Workshop Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);

  // Registrations Modal
  const [regWorkshop, setRegWorkshop] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regSearch, setRegSearch] = useState("");
  const [regStatus, setRegStatus] = useState("ALL");

  const loadWorkshops = useCallback(
    async (targetPage = 1) => {
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: "10",
          status: statusFilter,
          timeframe,
        });
        if (search.trim()) params.set("search", search.trim());

        const res = await fetch(`/api/admin/workshops?${params.toString()}`, {
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load workshops.");
          return;
        }
        setError("");
        if (data.summary) setSummary(data.summary);
        setWorkshops(data.workshops || []);
        if (data.pagination) setPagination(data.pagination);
      } catch {
        setError("Network error while loading workshops.");
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, timeframe, search]
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: "1",
      limit: "10",
      status: statusFilter,
      timeframe,
    });
    if (search.trim()) params.set("search", search.trim());

    fetch(`/api/admin/workshops?${params.toString()}`, {
      credentials: "same-origin",
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load workshops.");
          return;
        }
        setError("");
        if (data.summary) setSummary(data.summary);
        setWorkshops(data.workshops || []);
        if (data.pagination) setPagination(data.pagination);
      })
      .catch(() => {
        if (active) setError("Network error while loading workshops.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, timeframe, search]);

  const loadRegistrations = useCallback(async (ws, s = "", st = "ALL") => {
    if (!ws) return;
    setRegLoading(true);
    try {
      const params = new URLSearchParams({ status: st });
      if (s.trim()) params.set("search", s.trim());

      const res = await fetch(
        `/api/admin/workshops/${ws.$id}/registrations?${params.toString()}`,
        { credentials: "same-origin" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setRegistrations(data.registrations || []);
      }
    } finally {
      setRegLoading(false);
    }
  }, []);

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalError("");
    setModalOpen(true);
  };

  const openEditModal = (ws) => {
    setEditing(ws);
    setForm({
      title: ws.title || "",
      slug: ws.slug || "",
      description: ws.description || "",
      location: ws.location || "",
      eventDate: ws.eventDate ? ws.eventDate.slice(0, 10) : "",
      startTime: ws.startTime || "",
      endTime: ws.endTime || "",
      price: String(ws.price ?? 0),
      capacity: String(ws.capacity ?? 10),
      isPublished: Boolean(ws.isPublished),
    });
    setModalError("");
    setModalOpen(true);
  };

  const handleSaveWorkshop = async (e) => {
    e.preventDefault();
    setModalError("");
    setSuccess("");
    setSaving(true);
    try {
      const url = editing
        ? `/api/admin/workshops/${editing.$id}`
        : "/api/admin/workshops";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...form,
          price: Number(form.price || 0),
          capacity: Number(form.capacity || 1),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Unable to save workshop.");
        return;
      }

      setModalOpen(false);
      setSuccess(
        editing
          ? `Updated workshop "${data.workshop.title}".`
          : `Created workshop "${data.workshop.title}".`
      );
      loadWorkshops(pagination.page);
    } catch {
      setModalError("Network error while saving workshop.");
    } finally {
      setSaving(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setModalError("");
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/workshops/${editing.$id}/image`, {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Cover upload failed.");
        return;
      }
      setEditing(data.workshop);
      setSuccess("Workshop cover image uploaded to motherwood_media.");
      loadWorkshops(pagination.page);
    } finally {
      setUploadingCover(false);
      e.target.value = "";
    }
  };

  const handleTogglePublish = async (ws) => {
    setError("");
    setSuccess("");
    const res = await fetch(`/api/admin/workshops/${ws.$id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ isPublished: !ws.isPublished }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setError(data.error || "Unable to update publish status.");
      return;
    }
    setSuccess(
      data.workshop.isPublished
        ? `"${data.workshop.title}" is now published.`
        : `"${data.workshop.title}" moved to draft.`
    );
    loadWorkshops(pagination.page);
  };

  const handleDeleteWorkshop = async (ws) => {
    if (
      !window.confirm(
        `Delete "${ws.title}" and all associated registrations & cover image?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/workshops/${ws.$id}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setError(data.error || "Unable to delete workshop.");
      return;
    }
    setSuccess(`Deleted workshop "${ws.title}".`);
    loadWorkshops(pagination.page);
  };

  const handleRegistrationStatusChange = async (reg, newStatus) => {
    if (!regWorkshop || newStatus === reg.status) return;
    if (
      newStatus === "CANCELLED" &&
      !window.confirm(`Cancel registration for "${reg.customerName}"?`)
    ) {
      return;
    }

    const res = await fetch(
      `/api/admin/workshops/${regWorkshop.$id}/registrations/${reg.$id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: newStatus }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      loadRegistrations(regWorkshop, regSearch, regStatus);
      loadWorkshops(pagination.page);
    }
  };

  const summaryCards = [
    { label: "Total Workshops", value: summary.totalWorkshops },
    { label: "Published", value: summary.publishedWorkshops },
    { label: "Drafts", value: summary.draftWorkshops },
    { label: "Upcoming", value: summary.upcomingWorkshops },
    { label: "Total Registrations", value: summary.totalRegistrations },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
            Events &amp; Sessions
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#35251D]">Workshops</h1>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#324937]"
        >
          <Plus className="h-4 w-4" />
          Add Workshop
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {summaryCards.map((c) => (
          <div
            key={c.label}
            className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-2xs"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
              {c.label}
            </p>
            <p className="mt-2 font-serif text-3xl text-[#35251D]">{c.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5A4E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, location, or description..."
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] py-2 pl-9 pr-3 text-sm text-[#252821]"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            aria-label="Filter by publish status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="ALL">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            aria-label="Filter by upcoming or past"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="ALL">All Dates</option>
            <option value="upcoming">Upcoming</option>
            <option value="past">Past</option>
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
          Loading workshops...
        </div>
      ) : workshops.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C4] bg-white p-10 text-center">
          <p className="font-serif text-xl text-[#35251D]">No workshops found</p>
          <p className="mt-1 text-sm text-[#6B5A4E]">
            Create a workshop session to start accepting registrations.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E6DDD0] bg-[#F8F5EF] text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                <tr>
                  <th className="px-5 py-3.5">Workshop</th>
                  <th className="px-5 py-3.5">Date &amp; Time</th>
                  <th className="px-5 py-3.5">Seats</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9DE]">
                {workshops.map((ws) => (
                  <tr key={ws.$id} className="hover:bg-[#F8F5EF]/60">
                    <td className="px-5 py-4">
                      <p className="font-medium text-[#35251D]">{ws.title}</p>
                      <p className="text-xs text-[#6B5A4E]">{ws.location}</p>
                    </td>
                    <td className="px-5 py-4 text-xs text-[#4A3B32]">
                      <p>{formatDate(ws.eventDate)}</p>
                      <p className="text-[#6B5A4E]">
                        {ws.startTime} – {ws.endTime}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <button
                        type="button"
                        onClick={() => {
                          setRegWorkshop(ws);
                          setRegSearch("");
                          setRegStatus("ALL");
                          loadRegistrations(ws, "", "ALL");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]"
                      >
                        <Users className="h-3.5 w-3.5 text-[#405B45]" />
                        {ws.seatsBooked} / {ws.capacity}
                      </button>
                    </td>
                    <td className="px-5 py-4 font-serif text-[#35251D]">
                      {ws.price > 0 ? `₹${ws.price.toLocaleString("en-IN")}` : "Free"}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          ws.isPublished
                            ? "bg-[#405B45]/15 text-[#405B45]"
                            : "bg-[#F0E9DE] text-[#6B5A4E]"
                        }`}
                      >
                        {ws.isPublished ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(ws)}
                          title={ws.isPublished ? "Unpublish" : "Publish"}
                          className="rounded-lg p-2 text-[#405B45] hover:bg-[#F0E9DE]"
                        >
                          {ws.isPublished ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(ws)}
                          title="Edit workshop"
                          className="rounded-lg p-2 text-[#35251D] hover:bg-[#F0E9DE]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWorkshop(ws)}
                          title="Delete workshop"
                          className="rounded-lg p-2 text-[#B86D4D] hover:bg-[#F0E9DE]"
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

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[#5C4E43]">
              <span>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => loadWorkshops(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => loadWorkshops(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Workshop Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F0E9DE] pb-4">
              <h2 className="font-serif text-2xl text-[#35251D]">
                {editing ? "Edit Workshop" : "Create Workshop"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editing && (
              <div className="mt-4 rounded-2xl border border-[#E6DDD0] bg-[#F8F5EF] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Cover Image (motherwood_media)
                </p>
                <div className="mt-2 flex items-center gap-4">
                  {editing.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={editing.imageUrl}
                      alt={editing.title}
                      className="h-14 w-20 rounded-lg object-cover"
                    />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#C69A6B] bg-white px-4 py-2 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]">
                    <Upload className="h-3.5 w-3.5 text-[#B86D4D]" />
                    {uploadingCover ? "Uploading..." : "Upload Cover Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingCover}
                      onChange={handleCoverUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveWorkshop} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Slug *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="weekend-woodworking"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Location *
                </label>
                <input
                  type="text"
                  required
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Event Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.eventDate}
                    onChange={(e) =>
                      setForm({ ...form, eventDate: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Start Time *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.startTime}
                    onChange={(e) =>
                      setForm({ ...form, startTime: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    End Time *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.endTime}
                    onChange={(e) =>
                      setForm({ ...form, endTime: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Capacity (Seats) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.capacity}
                    onChange={(e) =>
                      setForm({ ...form, capacity: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Description *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-[#35251D]">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) =>
                    setForm({ ...form, isPublished: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#405B45]"
                />
                Publish workshop
              </label>

              {modalError && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#B86D4D]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {modalError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F0E9DE] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-[#DFD4C4] px-5 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#405B45] px-6 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Workshop"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Registrations Modal */}
      {regWorkshop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F0E9DE] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#405B45]">
                  Registrations
                </p>
                <h2 className="font-serif text-2xl text-[#35251D]">
                  {regWorkshop.title}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/admin/workshops/${regWorkshop.$id}/registrations?format=csv`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#C69A6B] bg-[#F8F5EF] px-4 py-2 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]"
                >
                  <Download className="h-3.5 w-3.5 text-[#B86D4D]" />
                  Export CSV
                </a>
                <button
                  type="button"
                  onClick={() => setRegWorkshop(null)}
                  className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="search"
                value={regSearch}
                onChange={(e) => {
                  setRegSearch(e.target.value);
                  loadRegistrations(regWorkshop, e.target.value, regStatus);
                }}
                placeholder="Search registrant name or phone..."
                className="rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              />
              <select
                value={regStatus}
                onChange={(e) => {
                  setRegStatus(e.target.value);
                  loadRegistrations(regWorkshop, regSearch, e.target.value);
                }}
                className="rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
              >
                <option value="ALL">All Registration Statuses</option>
                {REGISTRATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4">
              {regLoading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-[#5C4E43]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
                  Loading registrations...
                </div>
              ) : registrations.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#6B5A4E]">
                  No registrations found for this workshop.
                </p>
              ) : (
                <ul className="divide-y divide-[#F0E9DE]">
                  {registrations.map((reg) => (
                    <li
                      key={reg.$id}
                      className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#35251D]">
                          {reg.customerName} ·{" "}
                          <span className="text-xs font-normal text-[#405B45]">
                            {reg.numberOfParticipants} seat(s)
                          </span>
                        </p>
                        <p className="text-xs text-[#6B5A4E]">
                          {reg.phone}
                          {reg.email ? ` · ${reg.email}` : ""}
                        </p>
                        {reg.message && (
                          <p className="mt-1 text-xs text-[#4A3B32]">
                            {reg.message}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <select
                          aria-label={`Status for ${reg.customerName}`}
                          value={reg.status}
                          onChange={(e) =>
                            handleRegistrationStatusChange(reg, e.target.value)
                          }
                          className="rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-2.5 py-1.5 text-xs font-semibold text-[#35251D]"
                        >
                          {REGISTRATION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <a
                          href={getWorkshopRegistrantWhatsAppUrl({
                            customerPhone: reg.phone,
                            customerName: reg.customerName,
                            workshopTitle: regWorkshop.title,
                            eventDate: regWorkshop.eventDate,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            trackWhatsAppEnquiry(
                              "admin_workshop_registrant",
                              reg.$id
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-[#405B45] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#324937]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

