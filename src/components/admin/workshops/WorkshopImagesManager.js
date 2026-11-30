"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Upload,
  Trash2,
  Star,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";
import { adminApiRequest } from "@/lib/adminWorkshopsClient";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

export default function WorkshopImagesManager({ workshopId, onUnauthorized }) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [uploadType, setUploadType] = useState("featured");
  const [altText, setAltText] = useState("");
  const [makePrimary, setMakePrimary] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [busyId, setBusyId] = useState("");

  const loadImages = useCallback(async () => {
    setLoading(true);
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/images`);
    if (res.unauthorized) {
      onUnauthorized?.();
      return;
    }
    if (!res.ok) {
      setError(res.error || "Unable to load workshop images.");
      setLoading(false);
      return;
    }
    setError("");
    setImages(res.data.images || []);
    setLoading(false);
  }, [workshopId, onUnauthorized]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadImages();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadImages]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError("");
    setSuccess("");

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Unsupported image type. Please upload JPEG, PNG, or WebP.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      setError("Image must be non-empty and 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setUploadProgress(25);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("imageType", uploadType);
      formData.append("isPrimary", String(makePrimary || uploadType === "featured"));
      formData.append("altText", altText.trim());
      formData.append("displayOrder", String(images.length));

      setUploadProgress(60);
      const res = await fetch(`/api/admin/workshops/${workshopId}/images`, {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      setUploadProgress(90);
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to upload image.");
        return;
      }
      setAltText("");
      setMakePrimary(false);
      setSuccess("Workshop image uploaded.");
      await loadImages();
    } catch {
      setError("Network error while uploading image.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleSetPrimary = async (img) => {
    setBusyId(img.$id);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/images`, {
      method: "PATCH",
      body: { imageRowId: img.$id, isPrimary: true },
    });
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) return setError(res.error || "Unable to update primary image.");
    setSuccess("Primary image updated.");
    await loadImages();
  };

  const handleSaveAlt = async (img, nextAlt) => {
    setBusyId(img.$id);
    setError("");
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/images`, {
      method: "PATCH",
      body: { imageRowId: img.$id, altText: nextAlt },
    });
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) return setError(res.error || "Unable to update alt text.");
    setSuccess("Alt text saved.");
    await loadImages();
  };

  const handleMoveOrder = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= images.length) return;
    const current = images[index];
    const swap = images[targetIndex];
    setBusyId(current.$id);
    setError("");
    await Promise.all([
      adminApiRequest(`/api/admin/workshops/${workshopId}/images`, {
        method: "PATCH",
        body: { imageRowId: current.$id, displayOrder: targetIndex },
      }),
      adminApiRequest(`/api/admin/workshops/${workshopId}/images`, {
        method: "PATCH",
        body: { imageRowId: swap.$id, displayOrder: index },
      }),
    ]);
    setBusyId("");
    await loadImages();
  };

  const handleRemove = async (img) => {
    setBusyId(img.$id);
    setError("");
    setSuccess("");
    const res = await adminApiRequest(`/api/admin/workshops/${workshopId}/images`, {
      method: "DELETE",
      body: { imageRowId: img.$id },
    });
    setBusyId("");
    if (res.unauthorized) return onUnauthorized?.();
    if (!res.ok) {
      setError(res.error || "Unable to remove image. You can retry safely.");
      return;
    }
    setSuccess("Image removed.");
    await loadImages();
  };

  return (
    <div className="space-y-6">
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

      {/* Upload Card */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
        <h3 className="text-base font-semibold text-[#2F251E]">Upload Workshop Media</h3>
        <p className="mt-1 text-xs text-[#6B5A4E]">
          JPEG, PNG, or WebP up to 5 MB. Files are validated and stored securely via the server.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-[#5C4E43]">Image Type</label>
            <select
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm text-[#2F251E]"
            >
              <option value="featured">Featured Cover</option>
              <option value="poster">Workshop Poster</option>
              <option value="gallery">Gallery Photo</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C4E43]">Alt Text</label>
            <input
              type="text"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              maxLength={200}
              placeholder="Describe the image for accessibility"
              className="mt-1 w-full rounded-xl border border-[#DDD1C1] bg-[#FCFBF8] px-3 py-2 text-sm text-[#2F251E]"
            />
          </div>
          <div className="flex items-end">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#5C4E43]">
              <input
                type="checkbox"
                checked={makePrimary}
                onChange={(e) => setMakePrimary(e.target.checked)}
                className="h-4 w-4 rounded border-[#DDD1C1] text-[#405B45]"
              />
              Set as primary cover image
            </label>
          </div>
        </div>

        <div className="mt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#405B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#334A37]">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            <span>{uploading ? `Uploading (${uploadProgress}%)...` : "Choose Image File"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={uploading}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {/* Gallery List */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-5">
        <h3 className="text-base font-semibold text-[#2F251E]">
          Workshop Images ({images.length})
        </h3>

        {loading ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl bg-[#F3EDE3]" />
            ))}
          </div>
        ) : images.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-[#D8CBB8] py-10 text-center text-sm text-[#6B5A4E]">
            <ImageIcon className="h-8 w-8 text-[#9B8978]" />
            <p className="mt-2">No workshop images uploaded yet.</p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((img, idx) => (
              <ImageCard
                key={img.$id}
                img={img}
                index={idx}
                total={images.length}
                busy={busyId === img.$id}
                onSetPrimary={() => handleSetPrimary(img)}
                onSaveAlt={(nextAlt) => handleSaveAlt(img, nextAlt)}
                onMoveUp={() => handleMoveOrder(idx, -1)}
                onMoveDown={() => handleMoveOrder(idx, 1)}
                onRemove={() => handleRemove(img)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ImageCard({
  img,
  index,
  total,
  busy,
  onSetPrimary,
  onSaveAlt,
  onMoveUp,
  onMoveDown,
  onRemove,
}) {
  const [altDraft, setAltDraft] = useState(img.altText || "");

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[#E3D9CB] bg-[#FCFBF8]">
      <div className="relative h-44 bg-[#F0E9DE]">
        {img.url ? (
          <img
            src={img.url}
            alt={img.altText || "Workshop image"}
            className="h-full w-full object-cover"
          />
        ) : null}
        <div className="absolute left-2 top-2 flex gap-1.5">
          <span className="rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium capitalize text-white">
            {img.imageType}
          </span>
          {img.isPrimary && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#405B45] px-2.5 py-0.5 text-[11px] font-medium text-white">
              <Star className="h-3 w-3 fill-current" /> Primary
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value)}
            placeholder="Alt text..."
            aria-label="Image alt text"
            className="min-w-0 flex-1 rounded-lg border border-[#DDD1C1] bg-white px-2.5 py-1 text-xs text-[#2F251E]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveAlt(altDraft)}
            className="rounded-lg border border-[#DDD1C1] bg-white px-2.5 py-1 text-xs font-medium text-[#2F251E] hover:bg-[#F0E9DE]"
          >
            Save
          </button>
        </div>

        <div className="mt-auto flex items-center justify-between pt-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={busy || index === 0}
              onClick={onMoveUp}
              title="Move earlier"
              aria-label="Move image earlier"
              className="rounded-lg border border-[#DDD1C1] p-1 text-[#5C4E43] hover:bg-[#F0E9DE] disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy || index === total - 1}
              onClick={onMoveDown}
              title="Move later"
              aria-label="Move image later"
              className="rounded-lg border border-[#DDD1C1] p-1 text-[#5C4E43] hover:bg-[#F0E9DE] disabled:opacity-40"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            {!img.isPrimary && (
              <button
                type="button"
                disabled={busy}
                onClick={onSetPrimary}
                className="rounded-lg border border-[#DDD1C1] px-2 py-1 text-xs font-medium text-[#405B45] hover:bg-[#E7F2E8]"
              >
                Make Primary
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onRemove}
            aria-label="Remove image"
            className="rounded-lg p-1.5 text-[#8E3224] hover:bg-[#FBEAE7]"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
