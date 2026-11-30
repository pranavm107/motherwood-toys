"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  Play,
  ExternalLink,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  createInitialMediaPickerState,
  fetchMediaPickerPage,
} from "@/lib/adminMediaPickerClient";

const EMPTY_FORM = {
  postUrl: "",
  caption: "",
  contentType: "IMAGE",
  displayOrder: "0",
  imageFileId: "",
  isPublished: false,
  featured: false,
};

export default function AdminInstagramClient() {
  const [summary, setSummary] = useState({
    totalPosts: 0,
    publishedPosts: 0,
    draftPosts: 0,
    imagePosts: 0,
    reelPosts: 0,
  });
  const [posts, setPosts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState("");
  const [contentType, setContentType] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sort, setSort] = useState("displayOrder");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [mediaPicker, setMediaPicker] = useState(createInitialMediaPickerState);
  const mediaPickerRef = useRef(mediaPicker);
  const mediaInFlightRef = useRef(false);
  const mediaCategoryRef = useRef("instagram");

  useEffect(() => {
    mediaPickerRef.current = mediaPicker;
  }, [mediaPicker]);

  const loadPosts = useCallback(
    async (targetPage = 1) => {
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: "12",
          contentType,
          status: statusFilter,
          sort,
        });
        if (search.trim()) params.set("search", search.trim());

        const res = await fetch(`/api/admin/instagram?${params.toString()}`, {
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load Instagram posts.");
          return;
        }
        setError("");
        if (data.summary) setSummary(data.summary);
        setPosts(data.posts || []);
        if (data.pagination) setPagination(data.pagination);
      } catch {
        setError("Network error while loading Instagram posts.");
      } finally {
        setLoading(false);
      }
    },
    [contentType, statusFilter, sort, search]
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: "1",
      limit: "12",
      contentType,
      status: statusFilter,
      sort,
    });
    if (search.trim()) params.set("search", search.trim());

    fetch(`/api/admin/instagram?${params.toString()}`, {
      credentials: "same-origin",
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.ok) {
          setError(data.error || "Unable to load Instagram posts.");
          return;
        }
        setError("");
        if (data.summary) setSummary(data.summary);
        setPosts(data.posts || []);
        if (data.pagination) setPagination(data.pagination);
      })
      .catch(() => {
        if (active) setError("Network error while loading Instagram posts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [contentType, statusFilter, sort, search]);

  const loadCompatibleMedia = async ({ append = false, category = "instagram" } = {}) => {
    if (mediaInFlightRef.current) return;

    const categoryChanged = mediaCategoryRef.current !== category;
    const baseState =
      !append || categoryChanged
        ? createInitialMediaPickerState()
        : mediaPickerRef.current;

    if (categoryChanged) {
      mediaCategoryRef.current = category;
    }

    if (append && (!baseState.hasMore || !baseState.nextCursor)) {
      return;
    }

    mediaInFlightRef.current = true;
    const pendingState = {
      ...baseState,
      loading: !append,
      loadingMore: append,
      error: "",
    };
    mediaPickerRef.current = pendingState;
    setMediaPicker(pendingState);

    try {
      const result = await fetchMediaPickerPage({
        state: baseState,
        category,
        limit: 50,
        append,
      });
      if (!result.skipped) {
        mediaPickerRef.current = result.nextState;
        setMediaPicker(result.nextState);
      }
    } finally {
      mediaInFlightRef.current = false;
    }
  };

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalError("");
    setModalOpen(true);
    loadCompatibleMedia();
  };

  const openEditModal = (post) => {
    setEditing(post);
    setForm({
      postUrl: post.postUrl || "",
      caption: post.caption || "",
      contentType: post.contentType || "IMAGE",
      displayOrder: String(post.displayOrder ?? 0),
      imageFileId: post.imageFileId || "",
      isPublished: Boolean(post.isPublished),
      featured: Boolean(post.featured),
    });
    setModalError("");
    setModalOpen(true);
    loadCompatibleMedia();
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError("");
    setSuccess("");
    setSaving(true);
    try {
      const url = editing
        ? `/api/admin/instagram/${editing.$id}`
        : "/api/admin/instagram";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...form,
          displayOrder: Number(form.displayOrder || 0),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Unable to save Instagram post.");
        return;
      }

      setModalOpen(false);
      setSuccess(
        editing ? "Instagram post updated." : "Instagram post created."
      );
      loadPosts(pagination.page);
    } catch {
      setModalError("Network error while saving post.");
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
      const res = await fetch(`/api/admin/instagram/${editing.$id}/image`, {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Cover upload failed.");
        return;
      }
      setEditing(data.post);
      setForm((prev) => ({ ...prev, imageFileId: data.post.imageFileId || "" }));
      setSuccess("Cover image uploaded to motherwood_media.");
      loadPosts(pagination.page);
      loadCompatibleMedia();
    } finally {
      setUploadingCover(false);
      e.target.value = "";
    }
  };

  const handleTogglePublish = async (post) => {
    setError("");
    setSuccess("");
    const res = await fetch(`/api/admin/instagram/${post.$id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ isPublished: !post.isPublished }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setError(data.error || "Unable to update publish status.");
      return;
    }
    setSuccess(
      data.post.isPublished
        ? "Instagram post is now published."
        : "Instagram post moved to draft."
    );
    loadPosts(pagination.page);
  };

  const handleDelete = async (post) => {
    if (!window.confirm("Delete this Instagram post from the gallery?")) {
      return;
    }
    const res = await fetch(`/api/admin/instagram/${post.$id}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setError(data.error || "Unable to delete post.");
      return;
    }
    setSuccess("Instagram post deleted.");
    loadPosts(pagination.page);
  };

  const summaryCards = [
    { label: "Total Posts", value: summary.totalPosts },
    { label: "Published", value: summary.publishedPosts },
    { label: "Drafts", value: summary.draftPosts },
    { label: "Images", value: summary.imagePosts },
    { label: "Reels", value: summary.reelPosts },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
            @motherwood_toys
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#35251D]">
            Instagram Gallery
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#324937]"
        >
          <Plus className="h-4 w-4" />
          Add Post / Reel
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
        <div className="relative sm:col-span-5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5A4E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search captions or Instagram URL..."
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] py-2 pl-9 pr-3 text-sm text-[#252821]"
          />
        </div>
        <div className="sm:col-span-2">
          <select
            aria-label="Filter by content type"
            value={contentType}
            onChange={(e) => setContentType(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="ALL">All Types</option>
            <option value="IMAGE">Image</option>
            <option value="REEL">Reel</option>
          </select>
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
        <div className="sm:col-span-2">
          <select
            aria-label="Sort posts"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821]"
          >
            <option value="displayOrder">Display Order</option>
            <option value="newest">Newest First</option>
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

      {loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-[#5C4E43]">
          <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
          Loading Instagram gallery...
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C4] bg-white p-10 text-center">
          <p className="font-serif text-xl text-[#35251D]">
            No Instagram posts yet
          </p>
          <p className="mt-1 text-sm text-[#6B5A4E]">
            Add verified @motherwood_toys post or Reel links to manage the
            homepage gallery.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {posts.map((post) => (
              <div
                key={post.$id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white shadow-2xs"
              >
                <div className="relative aspect-[3/4] w-full bg-[#F0E9DE]">
                  {post.imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={post.imageUrl}
                      alt={post.caption || "Instagram cover"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#6B5A4E]">
                      No cover image uploaded
                    </div>
                  )}

                  <span
                    className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      post.isPublished
                        ? "bg-[#405B45] text-white"
                        : "bg-white/90 text-[#35251D]"
                    }`}
                  >
                    {post.isPublished ? "Published" : "Draft"}
                  </span>

                  {post.contentType === "REEL" && (
                    <span className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[#35251D]">
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between text-[11px] text-[#6B5A4E]">
                    <span>
                      {post.contentType} · Order #{post.displayOrder}
                    </span>
                    <a
                      href={post.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#405B45] hover:underline"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <p className="mt-2 line-clamp-2 flex-1 text-xs text-[#35251D]">
                    {post.caption || "No caption"}
                  </p>

                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-[#F0E9DE] pt-3">
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(post)}
                      title={post.isPublished ? "Unpublish" : "Publish"}
                      className="rounded-lg p-2 text-[#405B45] hover:bg-[#F0E9DE]"
                    >
                      {post.isPublished ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(post)}
                      title="Edit post"
                      className="rounded-lg p-2 text-[#35251D] hover:bg-[#F0E9DE]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(post)}
                      title="Delete post"
                      className="rounded-lg p-2 text-[#B86D4D] hover:bg-[#F0E9DE]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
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
                  onClick={() => loadPosts(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => loadPosts(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F0E9DE] pb-4">
              <h2 className="font-serif text-2xl text-[#35251D]">
                {editing ? "Edit Instagram Post" : "Add Instagram Post"}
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
                      alt={editing.caption || "Cover"}
                      className="h-16 w-12 rounded-lg object-cover"
                    />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#C69A6B] bg-white px-4 py-2 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]">
                    <Upload className="h-3.5 w-3.5 text-[#B86D4D]" />
                    {uploadingCover ? "Uploading..." : "Upload New Cover"}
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

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Instagram Post or Reel URL *
                </label>
                <input
                  type="url"
                  required
                  value={form.postUrl}
                  onChange={(e) => setForm({ ...form, postUrl: e.target.value })}
                  placeholder="https://www.instagram.com/reel/..."
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Content Type *
                  </label>
                  <select
                    value={form.contentType}
                    onChange={(e) =>
                      setForm({ ...form, contentType: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  >
                    <option value="IMAGE">Image</option>
                    <option value="REEL">Reel</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Display Order *
                  </label>
                  <input
                    type="number"
                    required
                    value={form.displayOrder}
                    onChange={(e) =>
                      setForm({ ...form, displayOrder: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {(mediaPicker.loading ||
                mediaPicker.files.length > 0 ||
                mediaPicker.error ||
                mediaPicker.initialized) && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Or Select Existing Instagram Media
                  </label>

                  {mediaPicker.loading && mediaPicker.files.length === 0 ? (
                    <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-xs text-[#5C4E43]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#405B45]" />
                      Loading Instagram media...
                    </div>
                  ) : mediaPicker.files.length > 0 ? (
                    <select
                      value={form.imageFileId}
                      onChange={(e) =>
                        setForm({ ...form, imageFileId: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                    >
                      <option value="">None / Upload after saving</option>
                      {mediaPicker.files.map((m) => (
                        <option key={m.fileId} value={m.fileId}>
                          {m.name} ({m.fileId})
                        </option>
                      ))}
                    </select>
                  ) : (
                    !mediaPicker.error && (
                      <p className="mt-1.5 text-xs text-[#6B5A4E]">
                        No compatible Instagram media found.
                      </p>
                    )
                  )}

                  {mediaPicker.error && (
                    <div
                      role="alert"
                      className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#E7C6B8] bg-[#FDF6F3] px-3 py-2 text-xs text-[#9C5234]"
                    >
                      <span className="flex items-center gap-1.5">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        {mediaPicker.error}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          loadCompatibleMedia({
                            append: mediaPicker.files.length > 0,
                          })
                        }
                        className="shrink-0 font-semibold underline hover:no-underline"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#6B5A4E]">
                    <span>
                      {mediaPicker.files.length > 0 && !mediaPicker.hasMore
                        ? `All matching media loaded (${mediaPicker.files.length}).`
                        : mediaPicker.files.length > 0
                          ? `Showing ${mediaPicker.files.length} media file(s).`
                          : ""}
                    </span>
                    {mediaPicker.hasMore && (
                      <button
                        type="button"
                        disabled={mediaPicker.loadingMore || mediaPicker.loading}
                        onClick={() => loadCompatibleMedia({ append: true })}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-1 font-semibold text-[#35251D] hover:bg-[#F0E9DE] disabled:opacity-50"
                      >
                        {mediaPicker.loadingMore ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Loading more...
                          </>
                        ) : (
                          "Load more media"
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Caption
                </label>
                <textarea
                  rows={3}
                  value={form.caption}
                  onChange={(e) => setForm({ ...form, caption: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 text-sm font-medium text-[#35251D]">
                  <input
                    type="checkbox"
                    checked={form.isPublished}
                    onChange={(e) =>
                      setForm({ ...form, isPublished: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-[#405B45]"
                  />
                  Publish to homepage
                </label>

                <label className="flex items-center gap-2 text-sm font-medium text-[#35251D]">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) =>
                      setForm({ ...form, featured: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-[#405B45]"
                  />
                  Featured
                </label>
              </div>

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
                  {saving ? "Saving..." : "Save Post"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

