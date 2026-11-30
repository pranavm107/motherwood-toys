import crypto from "node:crypto";
import path from "node:path";
import { Permission, Query, Role } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";

export const MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const MEDIA_CATEGORIES = {
  product: {
    prefix: "prd-",
    isPublic: true,
    label: "Product Image",
  },
  workshop: {
    prefix: "wrk-",
    isPublic: true,
    label: "Workshop Image",
  },
  instagram: {
    prefix: "igg-",
    isPublic: true,
    label: "Instagram Image",
  },
  reference: {
    prefix: "ref-",
    isPublic: false,
    label: "Customer Reference Image",
  },
};

const ALLOWED_MIME_EXTENSIONS = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

const VALID_FILE_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export function isValidStorageId(id) {
  return typeof id === "string" && VALID_FILE_ID_REGEX.test(id);
}

/**
 * Builds strict response headers for admin-served storage objects.
 * Permits inline rendering only for verified raster image MIME types
 * (JPEG, PNG, WebP) and forces attachment download otherwise.
 */
export function buildSafeMediaResponseHeaders(mimeType) {
  const normalized =
    typeof mimeType === "string"
      ? mimeType.split(";")[0].trim().toLowerCase()
      : "";
  const isSafeInlineImage = Object.hasOwn(ALLOWED_MIME_EXTENSIONS, normalized);

  return {
    "Content-Type": isSafeInlineImage ? normalized : "application/octet-stream",
    "Content-Disposition": isSafeInlineImage ? "inline" : "attachment",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

export function isValidMediaCategory(category) {
  return Boolean(category && Object.hasOwn(MEDIA_CATEGORIES, category));
}

export function isPrivateReferenceFileId(fileId) {
  return typeof fileId === "string" && fileId.startsWith(MEDIA_CATEGORIES.reference.prefix);
}

export function inferCategoryFromFileId(fileId) {
  if (typeof fileId !== "string") return null;
  for (const [category, meta] of Object.entries(MEDIA_CATEGORIES)) {
    if (fileId.startsWith(meta.prefix)) {
      return category;
    }
  }
  return null;
}

export function generateMediaFileId(category) {
  if (!isValidMediaCategory(category)) {
    throw new Error("Invalid media category.");
  }
  const { prefix } = MEDIA_CATEGORIES[category];
  return `${prefix}${crypto.randomBytes(12).toString("hex")}`;
}

export function getPermissionsForCategory(category) {
  if (!isValidMediaCategory(category)) {
    throw new Error("Invalid media category.");
  }
  // Customer reference images are strictly private (no public read).
  if (!MEDIA_CATEGORIES[category].isPublic) {
    return [];
  }
  return [Permission.read(Role.any())];
}

export function getPublicMediaUrl(fileId) {
  if (!fileId || isPrivateReferenceFileId(fileId)) {
    return null;
  }
  const category = inferCategoryFromFileId(fileId);
  if (!category || !MEDIA_CATEGORIES[category].isPublic) {
    return null;
  }
  return `${appwriteConfig.endpoint}/storage/buckets/${encodeURIComponent(
    appwriteConfig.imagesBucketId
  )}/files/${encodeURIComponent(fileId)}/view?project=${encodeURIComponent(
    appwriteConfig.projectId
  )}`;
}

export function validateMediaFile({ file, category }) {
  if (!isValidMediaCategory(category)) {
    throw new Error(
      "Invalid media category. Allowed: product, workshop, instagram, reference."
    );
  }

  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("A valid image file is required.");
  }

  const mimeType = (file.type || "").toLowerCase();
  const allowedExts = ALLOWED_MIME_EXTENSIONS[mimeType];
  if (!allowedExts) {
    throw new Error("Unsupported image type. Allowed: JPG, PNG, WEBP.");
  }

  const originalName = typeof file.name === "string" ? file.name : "image";
  const ext = path.extname(originalName).toLowerCase();
  if (!ext || !allowedExts.includes(ext)) {
    throw new Error("File extension does not match the image MIME type.");
  }

  if (typeof file.size !== "number" || file.size <= 0) {
    throw new Error("Uploaded file is empty.");
  }

  if (file.size > MAX_MEDIA_FILE_BYTES) {
    throw new Error("File exceeds the 5 MB upload limit.");
  }

  return { mimeType, ext };
}

function sanitizeFilename(fileId, ext, customName) {
  const base =
    typeof customName === "string" && customName.trim()
      ? customName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 40)
      : fileId;
  return `${base || fileId}${ext}`;
}

function hasValidImageMagicBytes(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function uploadMediaFile({ file, category, customName }) {
  const { mimeType, ext } = validateMediaFile({ file, category });
  const { storage } = getAppwriteServer();

  // Never trust client-provided file IDs or permissions.
  const fileId = generateMediaFileId(category);
  const permissions = getPermissionsForCategory(category);
  const safeName = sanitizeFilename(fileId, ext, customName);

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!hasValidImageMagicBytes(buffer, mimeType)) {
    throw new Error("Invalid image file signature.");
  }

  const inputFile = InputFile.fromBuffer(buffer, safeName);

  try {
    const created = await storage.createFile({
      bucketId: appwriteConfig.imagesBucketId,
      fileId,
      file: inputFile,
      permissions,
    });

    const isPublic = MEDIA_CATEGORIES[category].isPublic;

    return {
      fileId: created.$id,
      category,
      isPublic,
      name: created.name,
      mimeType: created.mimeType,
      sizeOriginal: created.sizeOriginal,
      createdAt: created.$createdAt,
      url: isPublic ? getPublicMediaUrl(created.$id) : null,
    };
  } catch (error) {
    // Best-effort cleanup if Appwrite created a partial record before failing.
    try {
      await storage.deleteFile({
        bucketId: appwriteConfig.imagesBucketId,
        fileId,
      });
    } catch {
      // Ignore cleanup errors when file was not created.
    }

    logger.error("appwrite.storage.upload_failed", {
      service: "appwrite-storage",
      operation: "uploadMediaFile",
      outcome: "failed",
      category,
      ...sanitizeError(error),
    });
    throw new Error("Failed to upload media file.");
  }
}

export async function listMediaFiles({
  category,
  limit = 25,
  cursor = null,
  storageOverride = null,
} = {}) {
  if (category && !isValidMediaCategory(category)) {
    throw new Error("Invalid media category filter.");
  }

  if (cursor && !isValidStorageId(cursor)) {
    const err = new Error("Invalid pagination cursor.");
    err.statusCode = 400;
    throw err;
  }

  const storage = storageOverride || getAppwriteServer().storage;
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);

  const mapMediaFile = (file) => {
    const inferred = inferCategoryFromFileId(file.$id);
    const isPublic = inferred ? MEDIA_CATEGORIES[inferred].isPublic : false;
    return {
      fileId: file.$id,
      category: inferred,
      isPublic,
      name: file.name,
      mimeType: file.mimeType,
      sizeOriginal: file.sizeOriginal,
      createdAt: file.$createdAt,
      // Never expose public URLs for private reference images.
      url: isPublic ? getPublicMediaUrl(file.$id) : null,
    };
  };

  if (!category) {
    const queries = [Query.limit(safeLimit)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }

    const response = await withReadTimeout(
      () =>
        storage.listFiles({
          bucketId: appwriteConfig.imagesBucketId,
          queries,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "listMediaFiles.listFiles",
      }
    );

    const rawFiles = response.files || [];
    const files = rawFiles.map(mapMediaFile);
    const nextCursor =
      rawFiles.length === safeLimit ? rawFiles[rawFiles.length - 1].$id : null;

    return {
      total: files.length,
      files,
      nextCursor,
      hasMore: Boolean(nextCursor),
    };
  }

  // When filtering by category, cursor-paginate through bucket batches until
  // `safeLimit` matching items are collected or the bucket is exhausted.
  const files = [];
  let scanCursor = cursor || null;
  let nextCursor = null;
  let hasMore = false;

  while (files.length < safeLimit) {
    const batchQueries = [Query.limit(100)];
    if (scanCursor) {
      batchQueries.push(Query.cursorAfter(scanCursor));
    }

    const response = await withReadTimeout(
      () =>
        storage.listFiles({
          bucketId: appwriteConfig.imagesBucketId,
          queries: batchQueries,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "listMediaFiles.listFiles",
      }
    );

    const batch = response.files || [];
    if (batch.length === 0) break;

    for (let i = 0; i < batch.length; i++) {
      const mapped = mapMediaFile(batch[i]);
      if (mapped.category === category) {
        files.push(mapped);
        if (files.length === safeLimit) {
          const remainingInBatch = i < batch.length - 1;
          if (remainingInBatch || batch.length === 100) {
            nextCursor = batch[i].$id;
            hasMore = true;
          }
          break;
        }
      }
    }

    if (files.length === safeLimit || batch.length < 100) {
      break;
    }
    scanCursor = batch[batch.length - 1].$id;
  }

  return {
    total: files.length,
    files,
    nextCursor,
    hasMore,
  };
}

export async function getMediaFile(fileId) {
  if (!VALID_FILE_ID_REGEX.test(fileId || "")) {
    throw new Error("Invalid file ID.");
  }

  const { storage } = getAppwriteServer();
  const [metadata, content] = await withReadTimeout(
    () =>
      Promise.all([
        storage.getFile({
          bucketId: appwriteConfig.imagesBucketId,
          fileId,
        }),
        storage.getFileDownload({
          bucketId: appwriteConfig.imagesBucketId,
          fileId,
        }),
      ]),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "getMediaFile.read",
    }
  );

  return {
    metadata,
    content,
  };
}

export async function deleteMediaFile(fileId) {
  if (!VALID_FILE_ID_REGEX.test(fileId || "")) {
    throw new Error("Invalid file ID.");
  }

  const { storage } = getAppwriteServer();
  await storage.deleteFile({
    bucketId: appwriteConfig.imagesBucketId,
    fileId,
  });

  return { deleted: true, fileId };
}

