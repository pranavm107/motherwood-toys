"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Upload,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { PRODUCTS as OFFICIAL_PRODUCTS } from "@/data/products";
import { adminFetchJson } from "@/lib/adminFetch";

const CATEGORIES = [
  "All",
  "Swings & Movement",
  "Infant & Sensory",
  "Open-Ended Building",
  "Display & Pretend Play",
];

const EMPTY_FORM = {
  name: "",
  code: "",
  slug: "",
  category: "Swings & Movement",
  price: "",
  shortDescription: "",
  description: "",
  material: "",
  dimensions: "",
  ageRecommendation: "",
  featured: false,
  displayOrder: "0",
  isPublished: false,
};

export default function AdminProductsClient() {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const controllerRef = useRef(null);
  const seqRef = useRef(0);
  const debounceRef = useRef(null);
  const hasMountedRef = useRef(false);
  const prevSearchRef = useRef(search);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  // Image Manager Modal
  const [imageModalProduct, setImageModalProduct] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState("");

  const fetchProducts = useCallback(
    async (targetPage = 1) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const seq = ++seqRef.current;

      setLoading(true);

      const params = new URLSearchParams({
        page: String(targetPage),
        limit: "8",
        category,
        status: statusFilter,
      });
      if (search.trim()) params.set("search", search.trim());

      const res = await adminFetchJson(
        `/api/admin/products?${params.toString()}`,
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
        setError(res.error || "Unable to load products.");
        setLoading(false);
        return;
      }

      setError("");
      setProducts(res.data.products || []);
      setPagination(
        res.data.pagination || { page: 1, limit: 8, total: 0, totalPages: 1 }
      );
      setLoading(false);
    },
    [category, statusFilter, search, router]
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
      fetchProducts(1);
    } else {
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        fetchProducts(1);
      }, 250);
    }

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      controllerRef.current?.abort();
    };
  }, [fetchProducts, search]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setModalError("");
    setModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setForm({
      name: product.name || "",
      code: product.code || "",
      slug: product.slug || "",
      category: product.category || "Swings & Movement",
      price: product.price !== undefined ? String(product.price) : "",
      shortDescription: product.shortDescription || "",
      description: product.description || "",
      material: product.material || "",
      dimensions: product.dimensions || "",
      ageRecommendation: product.ageRecommendation || "",
      featured: Boolean(product.featured),
      displayOrder:
        product.displayOrder !== undefined ? String(product.displayOrder) : "0",
      isPublished: Boolean(product.isPublished),
    });
    setModalError("");
    setModalOpen(true);
  };

  const applyOfficialTemplate = (code) => {
    const item = OFFICIAL_PRODUCTS.find((p) => p.code === code);
    if (!item) return;
    const shortDesc =
      item.description.length > 295
        ? `${item.description.slice(0, 294).trimEnd()}…`
        : item.description;
    const desc =
      item.description.length > 255
        ? `${item.description.slice(0, 254).trimEnd()}…`
        : item.description;
    setForm({
      name: item.name,
      code: item.code,
      slug: item.slug,
      category: item.category,
      price: String(item.price),
      shortDescription: shortDesc,
      description: desc,
      material: item.material || "",
      dimensions: item.dimensions || "",
      ageRecommendation: item.ageRecommendation || "",
      featured: false,
      displayOrder: "0",
      isPublished: true,
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError("");
    setSuccess("");
    setSaving(true);

    try {
      const url = editingProduct
        ? `/api/admin/products/${editingProduct.$id}`
        : "/api/admin/products";
      const method = editingProduct ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...form,
          price: Number(form.price),
          displayOrder: Number(form.displayOrder || 0),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setModalError(data.error || "Unable to save product.");
        return;
      }

      setModalOpen(false);
      setSuccess(
        editingProduct
          ? `Updated "${data.product.name}".`
          : `Created "${data.product.name}".`
      );
      fetchProducts(pagination.page);
    } catch {
      setModalError("Network error while saving product.");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (product) => {
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`/api/admin/products/${product.$id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ isPublished: !product.isPublished }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to update publish status.");
        return;
      }
      setSuccess(
        data.product.isPublished
          ? `"${data.product.name}" is now published.`
          : `"${data.product.name}" moved to draft.`
      );
      fetchProducts(pagination.page);
    } catch {
      setError("Network error while updating status.");
    }
  };

  const handleDelete = async (product) => {
    if (
      !window.confirm(
        `Delete "${product.name}" (${product.code}) and its linked product images?`
      )
    ) {
      return;
    }

    setError("");
    setSuccess("");
    try {
      const res = await fetch(`/api/admin/products/${product.$id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to delete product.");
        return;
      }
      setSuccess(`Deleted "${product.name}".`);
      fetchProducts(pagination.page);
    } catch {
      setError("Network error while deleting product.");
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !imageModalProduct) return;

    setImageError("");
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append(
        "isPrimary",
        String((imageModalProduct.images || []).length === 0)
      );

      const res = await fetch(
        `/api/admin/products/${imageModalProduct.$id}/images`,
        {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setImageError(data.error || "Upload failed.");
        return;
      }

      const updatedImages = [...(imageModalProduct.images || []), data.image];
      setImageModalProduct({ ...imageModalProduct, images: updatedImages });
      setSuccess("Product image uploaded to motherwood_media.");
      fetchProducts(pagination.page);
    } catch {
      setImageError("Network error while uploading image.");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleDeleteImage = async (img) => {
    if (!imageModalProduct) return;
    setImageError("");
    try {
      const res = await fetch(
        `/api/admin/products/${imageModalProduct.$id}/images`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ imageRowId: img.$id, fileId: img.fileId }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setImageError(data.error || "Unable to remove image.");
        return;
      }
      const updatedImages = (imageModalProduct.images || []).filter(
        (i) => i.$id !== img.$id
      );
      setImageModalProduct({ ...imageModalProduct, images: updatedImages });
      fetchProducts(pagination.page);
    } catch {
      setImageError("Network error while deleting image.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#405B45]">
            Catalogue Management
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#35251D]">Products</h1>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#324937]"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5A4E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, or description..."
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] py-2 pl-9 pr-3 text-sm text-[#252821] outline-hidden focus:border-[#405B45] focus:bg-white"
          />
        </div>

        <div className="sm:col-span-4">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821] outline-hidden focus:border-[#405B45] focus:bg-white"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "All" ? "All Categories" : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by publish status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm text-[#252821] outline-hidden focus:border-[#405B45] focus:bg-white"
          >
            <option value="All">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>
      </div>

      {/* Feedback Alerts */}
      {error && products.length > 0 && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#B86D4D]/30 bg-white p-4 text-sm text-[#B86D4D] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchProducts(pagination.page)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#405B45] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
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

      {/* List / Loading / Error / Empty */}
      {loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-[#5C4E43]">
          <Loader2 className="h-4 w-4 animate-spin text-[#405B45]" />
          Loading products from Appwrite...
        </div>
      ) : error && products.length === 0 ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-2xl border border-[#B86D4D]/30 bg-white p-10 text-center"
        >
          <AlertCircle className="h-9 w-9 text-[#B86D4D]" />
          <p className="mt-3 font-serif text-xl text-[#35251D]">
            Unable to load products
          </p>
          <p className="mt-1 max-w-md text-sm text-[#6B5A4E]">{error}</p>
          <button
            type="button"
            onClick={() => fetchProducts(1)}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#324937]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD4C4] bg-white p-10 text-center">
          <p className="font-serif text-xl text-[#35251D]">No products found</p>
          <p className="mt-1 text-sm text-[#6B5A4E]">
            Add a product or load one of the 8 official MotherWood catalogue
            templates.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#405B45] px-5 py-2.5 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:hidden">
            {products.map((product) => (
              <div
                key={product.$id}
                className="space-y-3 rounded-2xl border border-[#E6DDD0] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-serif text-lg text-[#35251D]">
                      {product.name}
                    </p>
                    <p className="text-xs text-[#6B5A4E]">
                      {product.code} · {product.category}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      product.isPublished
                        ? "bg-[#405B45]/15 text-[#405B45]"
                        : "bg-[#F0E9DE] text-[#6B5A4E]"
                    }`}
                  >
                    {product.isPublished ? "Published" : "Draft"}
                  </span>
                </div>
                <p className="font-serif text-base text-[#35251D]">
                  ₹{Number(product.price || 0).toLocaleString("en-IN")}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(product)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#35251D]"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImageError("");
                      setImageModalProduct(product);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#35251D]"
                  >
                    <ImageIcon className="h-3 w-3" /> Images ({product.images?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(product)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#405B45]"
                  >
                    {product.isPublished ? "Unpublish" : "Publish"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(product)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#B86D4D]/30 px-3 py-1.5 text-xs font-semibold text-[#B86D4D]"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E6DDD0] bg-[#F8F5EF] text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Images</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9DE]">
                {products.map((product) => (
                  <tr key={product.$id} className="hover:bg-[#F8F5EF]/60">
                    <td className="px-5 py-4">
                      <p className="font-medium text-[#35251D]">{product.name}</p>
                      <p className="text-xs text-[#6B5A4E]">{product.code}</p>
                    </td>
                    <td className="px-5 py-4 text-xs text-[#5C4E43]">
                      {product.category}
                    </td>
                    <td className="px-5 py-4 font-serif text-[#35251D]">
                      ₹{Number(product.price || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="px-5 py-4">
                      <button
                        type="button"
                        onClick={() => {
                          setImageError("");
                          setImageModalProduct(product);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-[#405B45]" />
                        {product.images?.length || 0}
                      </button>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          product.isPublished
                            ? "bg-[#405B45]/15 text-[#405B45]"
                            : "bg-[#F0E9DE] text-[#6B5A4E]"
                        }`}
                      >
                        {product.isPublished ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(product)}
                          title={
                            product.isPublished ? "Unpublish" : "Publish"
                          }
                          className="rounded-lg p-2 text-[#405B45] hover:bg-[#F0E9DE]"
                        >
                          {product.isPublished ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(product)}
                          title="Edit product"
                          className="rounded-lg p-2 text-[#35251D] hover:bg-[#F0E9DE]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(product)}
                          title="Delete product"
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

          {/* Pagination */}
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
                  onClick={() => fetchProducts(pagination.page - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold text-[#35251D] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchProducts(pagination.page + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1.5 font-semibold text-[#35251D] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl sm:p-8">
            <div className="flex items-center justify-between border-b border-[#F0E9DE] pb-4">
              <h2 className="font-serif text-2xl text-[#35251D]">
                {editingProduct ? "Edit Product" : "Add Product"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!editingProduct && (
              <div className="mt-4 rounded-2xl bg-[#F8F5EF] p-4">
                <label
                  htmlFor="official-template"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#405B45]"
                >
                  Optional: Prefill from Official 8-Product Catalogue
                </label>
                <select
                  id="official-template"
                  defaultValue=""
                  onChange={(e) => applyOfficialTemplate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DFD4C4] bg-white px-3 py-2 text-sm text-[#35251D]"
                >
                  <option value="">Choose an official product...</option>
                  {OFFICIAL_PRODUCTS.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} — {item.name} (₹{item.price})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="MW-KS001"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Slug *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="koala-swing"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== "All").map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.price}
                    onChange={(e) =>
                      setForm({ ...form, price: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Dimensions
                  </label>
                  <input
                    type="text"
                    value={form.dimensions}
                    onChange={(e) =>
                      setForm({ ...form, dimensions: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Material
                  </label>
                  <input
                    type="text"
                    value={form.material}
                    onChange={(e) =>
                      setForm({ ...form, material: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Age Recommendation
                  </label>
                  <input
                    type="text"
                    value={form.ageRecommendation}
                    onChange={(e) =>
                      setForm({ ...form, ageRecommendation: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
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

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Short Description * (max 300)
                </label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={form.shortDescription}
                  onChange={(e) =>
                    setForm({ ...form, shortDescription: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                  Description * (max 255)
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={255}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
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
                  Publish immediately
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
                  Featured product
                </label>
              </div>

              {modalError && (
                <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-[#B86D4D]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {modalError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-[#F0E9DE] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-[#DFD4C4] px-5 py-2 text-xs font-semibold text-[#35251D]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-full bg-[#405B45] px-6 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Images Modal */}
      {imageModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F0E9DE] pb-4">
              <div>
                <h2 className="font-serif text-xl text-[#35251D]">
                  Product Images
                </h2>
                <p className="text-xs text-[#6B5A4E]">
                  {imageModalProduct.name} ({imageModalProduct.code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImageModalProduct(null)}
                aria-label="Close images modal"
                className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#C69A6B] bg-[#F8F5EF] p-5 text-center hover:bg-[#F0E9DE]">
                <Upload className="h-5 w-5 text-[#B86D4D]" />
                <span className="mt-2 text-xs font-semibold text-[#35251D]">
                  {uploadingImage
                    ? "Uploading to motherwood_media..."
                    : "Upload Product Image (JPG/PNG/WEBP, max 5 MB)"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingImage}
                  onChange={handleImageUpload}
                  className="sr-only"
                />
              </label>

              {imageError && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#B86D4D]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {imageError}
                </p>
              )}

              {(imageModalProduct.images || []).length === 0 ? (
                <p className="py-4 text-center text-xs text-[#6B5A4E]">
                  No images linked to this product yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {imageModalProduct.images.map((img) => (
                    <li
                      key={img.$id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E6DDD0] p-2.5"
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        {img.url && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={img.url}
                            alt={imageModalProduct.name}
                            className="h-12 w-12 shrink-0 rounded-lg object-cover"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[#35251D]">
                            {img.fileId}
                          </p>
                          {img.isPrimary && (
                            <span className="text-[10px] font-semibold text-[#405B45]">
                              Primary Image
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteImage(img)}
                        aria-label="Delete image"
                        className="rounded-lg p-1.5 text-[#B86D4D] hover:bg-[#F0E9DE]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
