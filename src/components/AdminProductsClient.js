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
  Image as ImageIcon,
  Upload,
  X,
  Loader2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Star,
  ArrowUp,
  ArrowDown,
  ExternalLink,
} from "lucide-react";
import { PRODUCTS as OFFICIAL_PRODUCTS } from "@/data/products";
import { adminFetchJson } from "@/lib/adminFetch";
import { evaluateProductReview } from "@/lib/productReview";

function formatUpdatedDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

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
  currency: "₹",
  shortDescription: "",
  description: "",
  material: "",
  dimensions: "",
  ageRecommendation: "",
  weightCapacity: "",
  includes: "",
  finish: "",
  suitableFor: "",
  ageNote: "",
  specs: [],
  specConflictsText: "",
  featured: false,
  displayOrder: "0",
  isPublished: false,
};

function readImageDimensions(file) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !file) {
      resolve({ width: null, height: null });
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const width = img.naturalWidth || null;
      const height = img.naturalHeight || null;
      URL.revokeObjectURL(objectUrl);
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width: null, height: null });
    };
    img.src = objectUrl;
  });
}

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
  const [uploadAltText, setUploadAltText] = useState("");
  const [uploadDisplayOrder, setUploadDisplayOrder] = useState("1");
  const [uploadIsPrimary, setUploadIsPrimary] = useState(false);
  const [busyImageId, setBusyImageId] = useState("");

  // Explicit Publish / Unpublish Confirmation Modal
  const [publishModalProduct, setPublishModalProduct] = useState(null);
  const [publishSaving, setPublishSaving] = useState(false);
  const [publishModalError, setPublishModalError] = useState("");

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
      currency: product.currency || "₹",
      shortDescription: product.shortDescription || "",
      description: product.description || "",
      material: product.material || "",
      dimensions: product.dimensions || "",
      ageRecommendation: product.ageRecommendation || "",
      weightCapacity: product.weightCapacity || "",
      includes: product.includes || "",
      finish: product.finish || "",
      suitableFor: product.suitableFor || "",
      ageNote: product.ageNote || "",
      specs: Array.isArray(product.specs)
        ? product.specs.map((s) => ({
            label: s.label || "",
            value: s.value || "",
          }))
        : [],
      specConflictsText: Array.isArray(product.specConflicts)
        ? product.specConflicts.join("\n")
        : "",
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
      item.description.length > 300
        ? `${item.description.slice(0, 299).trimEnd()}…`
        : item.description;
    const desc =
      item.description.length > 600
        ? `${item.description.slice(0, 599).trimEnd()}…`
        : item.description;
    setForm({
      name: item.name,
      code: item.code,
      slug: item.slug,
      category: item.category,
      price: String(item.price),
      currency: item.currency || "₹",
      shortDescription: shortDesc,
      description: desc,
      material: item.material || "",
      dimensions: item.dimensions || "",
      ageRecommendation: item.ageRecommendation || "",
      weightCapacity: item.weightCapacity || "",
      includes: item.includes || "",
      finish: item.finish || "",
      suitableFor: item.suitableFor || "",
      ageNote: item.ageNote || "",
      specs: Array.isArray(item.specs)
        ? item.specs.map((s) => ({
            label: s.label || "",
            value: s.value || "",
          }))
        : [],
      specConflictsText: Array.isArray(item.specConflicts)
        ? item.specConflicts.join("\n")
        : "",
      featured: false,
      displayOrder:
        item.cataloguePage !== undefined ? String(item.cataloguePage) : "0",
      isPublished: false,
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

      const { specConflictsText, ...formRest } = form;
      const cleanedSpecs = (form.specs || [])
        .map((s) => ({
          label: String(s.label || "").trim(),
          value: String(s.value || "").trim(),
        }))
        .filter((s) => s.label || s.value);
      const cleanedConflicts = String(specConflictsText || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...formRest,
          specs: cleanedSpecs,
          specConflicts: cleanedConflicts,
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

  const openPublishConfirm = (product) => {
    setPublishModalError("");
    setPublishModalProduct(product);
  };

  const confirmTogglePublish = async () => {
    if (!publishModalProduct) return;
    const targetPublished = !publishModalProduct.isPublished;
    setError("");
    setSuccess("");
    setPublishModalError("");
    setPublishSaving(true);
    try {
      const res = await fetch(`/api/admin/products/${publishModalProduct.$id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ isPublished: targetPublished }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setPublishModalError(data.error || "Unable to update publish status.");
        return;
      }
      setPublishModalProduct(null);
      setSuccess(
        data.product.isPublished
          ? `"${data.product.name}" is now published.`
          : `"${data.product.name}" moved to draft.`
      );
      fetchProducts(pagination.page);
    } catch {
      setPublishModalError("Network error while updating status.");
    } finally {
      setPublishSaving(false);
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

  const openImageModal = (product) => {
    const existingImages = product.images || [];
    setImageError("");
    setUploadAltText("");
    setUploadDisplayOrder(String(existingImages.length + 1));
    setUploadIsPrimary(existingImages.length === 0);
    setImageModalProduct(product);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !imageModalProduct) return;

    setImageError("");
    setUploadingImage(true);
    try {
      const dims = await readImageDimensions(file);
      const fd = new FormData();
      fd.append("file", file);
      fd.append(
        "isPrimary",
        String(uploadIsPrimary || (imageModalProduct.images || []).length === 0)
      );
      fd.append("altText", uploadAltText.trim());
      fd.append("displayOrder", uploadDisplayOrder === "" ? "1" : uploadDisplayOrder);
      if (dims.width) fd.append("width", String(dims.width));
      if (dims.height) fd.append("height", String(dims.height));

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

      const prevImages = imageModalProduct.images || [];
      const baseImages = data.image?.isPrimary
        ? prevImages.map((img) => ({
            ...img,
            isPrimary: false,
            imageType: "gallery",
          }))
        : prevImages;
      const updatedImages = [...baseImages, data.image].sort((a, b) => {
        const aP = a.isPrimary ? 0 : 1;
        const bP = b.isPrimary ? 0 : 1;
        if (aP !== bP) return aP - bP;
        return Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0);
      });
      setImageModalProduct({ ...imageModalProduct, images: updatedImages });
      setUploadAltText("");
      setUploadDisplayOrder(String(updatedImages.length + 1));
      setUploadIsPrimary(false);
      setSuccess("Product image uploaded to motherwood_media.");
      fetchProducts(pagination.page);
    } catch {
      setImageError("Network error while uploading image.");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleUpdateImageMeta = async (img, patch) => {
    if (!imageModalProduct) return;
    setImageError("");
    setBusyImageId(img.$id);
    try {
      const res = await fetch(
        `/api/admin/products/${imageModalProduct.$id}/images`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ imageRowId: img.$id, ...patch }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setImageError(data.error || "Unable to update image.");
        return;
      }

      const updatedImages = (imageModalProduct.images || [])
        .map((item) => {
          if (item.$id === img.$id) return data.image;
          if (data.image?.isPrimary) {
            return { ...item, isPrimary: false, imageType: "gallery" };
          }
          return item;
        })
        .sort((a, b) => {
          const aP = a.isPrimary ? 0 : 1;
          const bP = b.isPrimary ? 0 : 1;
          if (aP !== bP) return aP - bP;
          return Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0);
        });

      setImageModalProduct({ ...imageModalProduct, images: updatedImages });
      setSuccess("Product image updated.");
      fetchProducts(pagination.page);
    } catch {
      setImageError("Network error while updating image.");
    } finally {
      setBusyImageId("");
    }
  };

  const handleMoveImageOrder = async (index, direction) => {
    if (!imageModalProduct) return;
    const list = imageModalProduct.images || [];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const current = list[index];
    const swap = list[targetIndex];
    const currentOrder = Number(current.displayOrder ?? index);
    const swapOrder = Number(swap.displayOrder ?? targetIndex);
    const nextCurrentOrder = currentOrder === swapOrder ? targetIndex : swapOrder;
    const nextSwapOrder = currentOrder === swapOrder ? index : currentOrder;

    setImageError("");
    setBusyImageId(current.$id);
    try {
      const [resA, resB] = await Promise.all([
        fetch(`/api/admin/products/${imageModalProduct.$id}/images`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            imageRowId: current.$id,
            displayOrder: nextCurrentOrder,
          }),
        }),
        fetch(`/api/admin/products/${imageModalProduct.$id}/images`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            imageRowId: swap.$id,
            displayOrder: nextSwapOrder,
          }),
        }),
      ]);
      const [dataA, dataB] = await Promise.all([
        resA.json().catch(() => ({})),
        resB.json().catch(() => ({})),
      ]);
      if (!resA.ok || !dataA.ok || !resB.ok || !dataB.ok) {
        setImageError(
          dataA.error || dataB.error || "Unable to reorder product images."
        );
        return;
      }

      const updatedImages = list
        .map((item) => {
          if (item.$id === current.$id) return dataA.image;
          if (item.$id === swap.$id) return dataB.image;
          return item;
        })
        .sort((a, b) => {
          const aP = a.isPrimary ? 0 : 1;
          const bP = b.isPrimary ? 0 : 1;
          if (aP !== bP) return aP - bP;
          return Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0);
        });

      setImageModalProduct({ ...imageModalProduct, images: updatedImages });
      setSuccess("Product image order updated.");
      fetchProducts(pagination.page);
    } catch {
      setImageError("Network error while reordering images.");
    } finally {
      setBusyImageId("");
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
            <option value="All">All Products</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="featured">Featured</option>
            <option value="missing_info">Missing Information</option>
            <option value="needs_review">Needs Review</option>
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
            {products.map((product) => {
              const review = evaluateProductReview(product);
              return (
                <div
                  key={product.$id}
                  className="space-y-3 rounded-2xl border border-[#E6DDD0] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <ProductPrimaryThumb product={product} />
                      <div className="min-w-0 flex-1">
                        <p className="wrap-break-word font-serif text-lg leading-snug text-[#35251D]">
                          {product.name}
                        </p>
                        <p className="mt-0.5 wrap-break-word text-xs text-[#6B5A4E]">
                          {product.code} · {product.category}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          product.isPublished
                            ? "bg-[#405B45]/15 text-[#405B45]"
                            : "bg-[#F0E9DE] text-[#6B5A4E]"
                        }`}
                      >
                        {product.isPublished ? "Published" : "Draft"}
                      </span>
                      {product.featured && (
                        <span className="rounded-full bg-[#C69A6B]/20 px-2 py-0.5 text-[10px] font-semibold text-[#8C5A32]">
                          Featured
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B5A4E]">
                    <span className="font-serif text-base text-[#35251D]">
                      {product.currency || "₹"}
                      {Number(product.price || 0).toLocaleString("en-IN")}
                    </span>
                    <span>Updated {formatUpdatedDate(product.$updatedAt)}</span>
                  </div>
                  {review.needsReview ? (
                    <p className="flex items-center gap-1.5 rounded-xl bg-[#FDF6E7] px-3 py-1.5 text-[11px] font-medium text-[#6B4A14]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Needs Review ({review.businessWarnings.length})
                    </p>
                  ) : review.hasMissingInfo ? (
                    <p className="rounded-xl bg-[#F5ECE0] px-3 py-1.5 text-[11px] font-medium text-[#6B5A4E]">
                      Missing Info ({review.missingFields.length})
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/admin/products/${product.$id}/preview`}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#35251D]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Preview
                    </Link>
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#35251D]"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openImageModal(product)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#35251D]"
                    >
                      <ImageIcon className="h-3.5 w-3.5" /> Images ({product.images?.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => openPublishConfirm(product)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1.5 text-xs font-semibold text-[#405B45]"
                    >
                      {product.isPublished ? "Unpublish" : "Publish"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(product)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#B86D4D]/30 px-3 py-1.5 text-xs font-semibold text-[#B86D4D]"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E6DDD0] bg-[#F8F5EF] text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Images</th>
                  <th className="px-5 py-3.5">Status & Review</th>
                  <th className="px-5 py-3.5">Updated</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E9DE]">
                {products.map((product) => {
                  const review = evaluateProductReview(product);
                  return (
                    <tr key={product.$id} className="hover:bg-[#F8F5EF]/60">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <ProductPrimaryThumb product={product} />
                          <div>
                            <p className="font-medium text-[#35251D]">{product.name}</p>
                            <p className="text-xs text-[#6B5A4E]">{product.code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-[#5C4E43]">
                        {product.category}
                      </td>
                      <td className="px-5 py-4 font-serif text-[#35251D]">
                        {product.currency || "₹"}
                        {Number(product.price || 0).toLocaleString("en-IN")}
                      </td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => openImageModal(product)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFD4C4] px-3 py-1 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE]"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[#405B45]" />
                          {product.images?.length || 0}
                        </button>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              product.isPublished
                                ? "bg-[#405B45]/15 text-[#405B45]"
                                : "bg-[#F0E9DE] text-[#6B5A4E]"
                            }`}
                          >
                            {product.isPublished ? "Published" : "Draft"}
                          </span>
                          {product.featured && (
                            <span className="rounded-full bg-[#C69A6B]/20 px-2 py-0.5 text-[11px] font-semibold text-[#8C5A32]">
                              Featured
                            </span>
                          )}
                          {review.needsReview ? (
                            <span
                              title={review.businessWarnings.join(" • ")}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FDF6E7] px-2 py-0.5 text-[11px] font-semibold text-[#6B4A14]"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Review
                            </span>
                          ) : review.hasMissingInfo ? (
                            <span
                              title={`Missing: ${review.missingFields.join(", ")}`}
                              className="rounded-full bg-[#F5ECE0] px-2 py-0.5 text-[11px] font-medium text-[#6B5A4E]"
                            >
                              Missing Info
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-[#6B5A4E]">
                        {formatUpdatedDate(product.$updatedAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/admin/products/${product.$id}/preview`}
                            title="Preview public presentation"
                            className="rounded-lg p-2 text-[#405B45] hover:bg-[#F0E9DE]"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openPublishConfirm(product)}
                            title={product.isPublished ? "Unpublish" : "Publish"}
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
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#5C4E43]">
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

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Age Recommendation
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.ageRecommendation}
                    onChange={(e) =>
                      setForm({ ...form, ageRecommendation: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Currency
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={form.currency}
                    onChange={(e) =>
                      setForm({ ...form, currency: e.target.value })
                    }
                    placeholder="₹"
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

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Weight Capacity
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.weightCapacity}
                    onChange={(e) =>
                      setForm({ ...form, weightCapacity: e.target.value })
                    }
                    placeholder="e.g. Up to 30 kg"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Finish
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    value={form.finish}
                    onChange={(e) =>
                      setForm({ ...form, finish: e.target.value })
                    }
                    placeholder="e.g. Child-safe, non-toxic natural finish"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Includes / Accessories
                  </label>
                  <input
                    type="text"
                    maxLength={255}
                    value={form.includes}
                    onChange={(e) =>
                      setForm({ ...form, includes: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Suitable For
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    value={form.suitableFor}
                    onChange={(e) =>
                      setForm({ ...form, suitableFor: e.target.value })
                    }
                    placeholder="e.g. Indoor & Outdoor Use"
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
                  Description * (max 600)
                </label>
                <textarea
                  rows={4}
                  required
                  maxLength={600}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-sm"
                />
              </div>

              {/* Structured Specifications */}
              <div className="rounded-2xl border border-[#E6DDD0] bg-[#FCFBF8] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#35251D]">
                    Structured Specifications
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        specs: [...(form.specs || []), { label: "", value: "" }],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C4] bg-white px-3 py-1 text-xs font-semibold text-[#405B45] hover:bg-[#F0E9DE]"
                  >
                    <Plus className="h-3 w-3" /> Add Spec
                  </button>
                </div>
                {(form.specs || []).length === 0 ? (
                  <p className="mt-2 text-xs text-[#6B5A4E]">
                    No structured specification rows added yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {form.specs.map((spec, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2">
                        <input
                          type="text"
                          placeholder="Label (e.g. Material)"
                          value={spec.label}
                          onChange={(e) => {
                            const next = [...form.specs];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setForm({ ...form, specs: next });
                          }}
                          className="col-span-5 rounded-xl border border-[#DFD4C4] bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Value"
                          value={spec.value}
                          onChange={(e) => {
                            const next = [...form.specs];
                            next[idx] = { ...next[idx], value: e.target.value };
                            setForm({ ...form, specs: next });
                          }}
                          className="col-span-6 rounded-xl border border-[#DFD4C4] bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              specs: form.specs.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="Remove spec row"
                          className="col-span-1 flex items-center justify-center rounded-lg text-[#B86D4D] hover:bg-[#F0E9DE]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Internal Review Notes */}
              <div className="rounded-2xl border border-[#E6DDD0] bg-[#F8F5EF] p-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5A4E]">
                  Internal Review Notes (Admin Only — Never Public)
                </p>
                {(() => {
                  const modalReview = evaluateProductReview({
                    ...form,
                    specConflicts: String(form.specConflictsText || "")
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean),
                    images: editingProduct?.images || [],
                  });
                  if (modalReview.businessWarnings.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-[#E3C996] bg-[#FDF6E7] p-3 text-xs text-[#6B4A14]">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Unresolved Catalogue Review Warnings:
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {modalReview.businessWarnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}
                <div>
                  <label className="block text-xs font-semibold text-[#35251D]">
                    Age Badge Note
                  </label>
                  <input
                    type="text"
                    maxLength={255}
                    value={form.ageNote}
                    onChange={(e) =>
                      setForm({ ...form, ageNote: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#35251D]">
                    Specification Conflicts (one note per line)
                  </label>
                  <textarea
                    rows={2}
                    value={form.specConflictsText}
                    onChange={(e) =>
                      setForm({ ...form, specConflictsText: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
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
                <span className="text-xs text-[#6B5A4E]">
                  Publishing is controlled via the explicit Publish action in the product list.
                </span>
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
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#35251D]">
                    Image Alt Text
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={uploadAltText}
                    onChange={(e) => setUploadAltText(e.target.value)}
                    placeholder="Describe the image for accessibility"
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#35251D]">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={uploadDisplayOrder}
                    onChange={(e) => setUploadDisplayOrder(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFD4C4] bg-[#F8F5EF] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#35251D]">
                <input
                  type="checkbox"
                  checked={uploadIsPrimary}
                  onChange={(e) => setUploadIsPrimary(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#405B45]"
                />
                Set as primary product image
              </label>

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
                <ul className="space-y-3">
                  {imageModalProduct.images.map((img, idx) => (
                    <ProductImageRow
                      key={img.$id}
                      img={img}
                      index={idx}
                      total={imageModalProduct.images.length}
                      productName={imageModalProduct.name}
                      busy={busyImageId === img.$id}
                      onSaveAlt={(nextAlt) =>
                        handleUpdateImageMeta(img, { altText: nextAlt })
                      }
                      onSetPrimary={() =>
                        handleUpdateImageMeta(img, { isPrimary: true })
                      }
                      onMoveUp={() => handleMoveImageOrder(idx, -1)}
                      onMoveDown={() => handleMoveImageOrder(idx, 1)}
                      onDelete={() => handleDeleteImage(img)}
                    />
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Explicit Publish / Unpublish Confirmation Modal */}
      {publishModalProduct && (
        <PublishConfirmModal
          product={publishModalProduct}
          saving={publishSaving}
          error={publishModalError}
          onClose={() => setPublishModalProduct(null)}
          onConfirm={confirmTogglePublish}
        />
      )}
    </div>
  );
}

function PublishConfirmModal({ product, saving, error, onClose, onConfirm }) {
  const isPublishing = !product.isPublished;
  const review = evaluateProductReview(product);
  const blocked = isPublishing && !review.canPublish;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252821]/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl border border-[#E6DDD0] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-[#F0E9DE] pb-3">
          <h2 className="font-serif text-xl text-[#35251D]">
            {isPublishing ? "Confirm Product Publication" : "Confirm Unpublish"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation modal"
            className="rounded-full p-1.5 text-[#5C4E43] hover:bg-[#F0E9DE]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm text-[#35251D]">
          <p>
            {isPublishing ? (
              <>
                You are about to publish{" "}
                <strong>{product.name}</strong> ({product.code}) to the public
                website. Featured status remains{" "}
                <strong>{product.featured ? "Featured" : "Not Featured"}</strong>.
              </>
            ) : (
              <>
                Move <strong>{product.name}</strong> ({product.code}) back to{" "}
                <strong>Draft</strong>? It will immediately be hidden from the
                public website.
              </>
            )}
          </p>

          {isPublishing && review.technicalErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-2xl border border-[#B86D4D]/40 bg-[#FBEAE7] p-3.5 text-xs text-[#8E3224]"
            >
              <p className="font-semibold">
                Technical Validation Blockers (Must Fix Before Publishing):
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {review.technicalErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {isPublishing && review.businessWarnings.length > 0 && (
            <div className="rounded-2xl border border-[#E3C996] bg-[#FDF6E7] p-3.5 text-xs text-[#6B4A14]">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Business Review Warnings (Admin Notice):
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {review.businessWarnings.map((warn) => (
                  <li key={warn}>{warn}</li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-medium text-[#B86D4D]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-[#F0E9DE] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#DFD4C4] px-5 py-2 text-xs font-semibold text-[#35251D]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || blocked}
            onClick={onConfirm}
            className="rounded-full bg-[#405B45] px-6 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving
              ? "Updating..."
              : isPublishing
                ? "Confirm & Publish"
                : "Confirm Unpublish"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductPrimaryThumb({ product }) {
  const [failed, setFailed] = useState(false);
  const primary =
    product.images?.find((img) => img?.isPrimary || img?.imageType === "primary") ||
    product.images?.[0] ||
    null;
  const src = primary?.url || primary?.src || "";

  if (!src || failed) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E6DDD0] bg-[#F8F5EF] text-[#9B8978]">
        <ImageIcon className="h-4 w-4" />
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt={primary?.altText || product.name}
      onError={() => setFailed(true)}
      className="h-10 w-10 shrink-0 rounded-lg border border-[#E6DDD0] object-cover"
    />
  );
}

function ProductImageRow({
  img,
  index,
  total,
  productName,
  busy,
  onSaveAlt,
  onSetPrimary,
  onMoveUp,
  onMoveDown,
  onDelete,
}) {
  const [altDraft, setAltDraft] = useState(img.altText || "");

  return (
    <li className="space-y-2.5 rounded-xl border border-[#E6DDD0] bg-[#FCFBF8] p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 overflow-hidden">
          {img.url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={img.url}
              alt={img.altText || productName}
              className="h-12 w-12 shrink-0 rounded-lg object-cover"
            />
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#35251D]">
              {img.fileId}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px]">
              {img.isPrimary ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#405B45]">
                  <Star className="h-3 w-3 fill-current" /> Primary
                </span>
              ) : (
                <span className="text-[#6B5A4E]">Gallery</span>
              )}
              <span className="text-[#6B5A4E]">Order: {img.displayOrder}</span>
              {img.width && img.height && (
                <span className="text-[#6B5A4E]">
                  {img.width}×{img.height}
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          aria-label="Delete image"
          className="rounded-lg p-1.5 text-[#B86D4D] hover:bg-[#F0E9DE] disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="flex gap-1.5">
        <input
          type="text"
          maxLength={200}
          value={altDraft}
          onChange={(e) => setAltDraft(e.target.value)}
          placeholder="Image alt text..."
          aria-label="Edit image alt text"
          className="min-w-0 flex-1 rounded-lg border border-[#DFD4C4] bg-white px-2.5 py-1 text-xs"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => onSaveAlt(altDraft)}
          className="rounded-lg border border-[#DFD4C4] bg-white px-2.5 py-1 text-xs font-semibold text-[#35251D] hover:bg-[#F0E9DE] disabled:opacity-40"
        >
          Save Alt
        </button>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy || index === 0}
            onClick={onMoveUp}
            aria-label="Move image earlier"
            className="rounded-lg border border-[#DFD4C4] bg-white p-1 text-[#5C4E43] hover:bg-[#F0E9DE] disabled:opacity-40"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={busy || index === total - 1}
            onClick={onMoveDown}
            aria-label="Move image later"
            className="rounded-lg border border-[#DFD4C4] bg-white p-1 text-[#5C4E43] hover:bg-[#F0E9DE] disabled:opacity-40"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>
        {!img.isPrimary && (
          <button
            type="button"
            disabled={busy}
            onClick={onSetPrimary}
            className="rounded-lg border border-[#DFD4C4] bg-white px-2.5 py-1 text-xs font-semibold text-[#405B45] hover:bg-[#E7F2E8] disabled:opacity-40"
          >
            Make Primary
          </button>
        )}
      </div>
    </li>
  );
}
