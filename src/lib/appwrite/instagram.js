import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import {
  deleteMediaFile,
  getPublicMediaUrl,
  isValidStorageId,
  uploadMediaFile,
} from "./storage.js";
import { clampPage, normalizeSearchTerm } from "../requestValidation.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";

const ALLOWED_CONTENT_TYPES = ["IMAGE", "REEL"];
const ALLOWED_INSTAGRAM_HOSTS = ["www.instagram.com", "instagram.com"];
const INSTAGRAM_PATH_REGEX = /^\/(p|reel|reels)\/[A-Za-z0-9_-]+\/?$/;

export function validateInstagramUrl(rawUrl) {
  const input = String(rawUrl || "").trim();
  if (!input) {
    throw new Error("Instagram post or Reel URL is required.");
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error("Please enter a valid Instagram URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Instagram URL must use HTTPS.");
  }

  if (!ALLOWED_INSTAGRAM_HOSTS.includes(parsed.hostname.toLowerCase())) {
    throw new Error("URL must belong to instagram.com.");
  }

  if (!INSTAGRAM_PATH_REGEX.test(parsed.pathname)) {
    throw new Error(
      "URL must be a valid Instagram post (/p/...) or Reel (/reel/...)."
    );
  }

  const normalizedPath = parsed.pathname.endsWith("/")
    ? parsed.pathname
    : `${parsed.pathname}/`;

  return `https://www.instagram.com${normalizedPath}`;
}

export function mapInstagramRow(row) {
  const fileId = row.imageFileId || null;
  const imageUrl =
    fileId && !fileId.startsWith("ref-") ? getPublicMediaUrl(fileId) : null;

  return {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    postUrl: row.postUrl || "",
    contentType: row.contentType === "REEL" ? "REEL" : "IMAGE",
    displayOrder: Number(row.displayOrder ?? 0),
    isPublished: Boolean(row.published),
    featured: Boolean(row.featured),
    imageFileId: fileId,
    imageUrl,
    caption: row.caption || "",
  };
}

function buildInstagramPayload(input, { partial = false } = {}) {
  const payload = {};

  if (!partial || input.postUrl !== undefined) {
    payload.postUrl = validateInstagramUrl(input.postUrl);
  }

  if (!partial || input.contentType !== undefined) {
    const ct = String(input.contentType || "IMAGE").trim().toUpperCase();
    if (!ALLOWED_CONTENT_TYPES.includes(ct)) {
      throw new Error("Content type must be IMAGE or REEL.");
    }
    payload.contentType = ct;
  }

  if (!partial || input.displayOrder !== undefined) {
    const order = Number(input.displayOrder ?? 0);
    if (!Number.isFinite(order)) {
      throw new Error("Display order must be an integer.");
    }
    payload.displayOrder = Math.round(order);
  }

  const rawPublished = input.isPublished ?? input.published;
  if (rawPublished !== undefined) {
    payload.published = Boolean(rawPublished);
  } else if (!partial) {
    payload.published = false;
  }

  if (input.featured !== undefined) {
    payload.featured = Boolean(input.featured);
  } else if (!partial) {
    payload.featured = false;
  }

  if (input.caption !== undefined) {
    const cap = String(input.caption || "").trim();
    payload.caption = cap ? cap.slice(0, 1000) : null;
  }

  if (input.imageFileId !== undefined) {
    const fid = input.imageFileId ? String(input.imageFileId).trim() : "";
    if (fid && !fid.startsWith("igg-")) {
      throw new Error("Selected media file must be a valid Instagram image.");
    }
    payload.imageFileId = fid || null;
  }

  return payload;
}

async function isFileReferencedElsewhere(tablesDB, fileId, excludeRowId) {
  if (!fileId) return false;
  try {
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.instagramPostsTableId,
      queries: [Query.equal("imageFileId", fileId), Query.limit(10)],
      total: false,
    });
    return (res.rows || []).some((r) => r.$id !== excludeRowId);
  } catch {
    return true;
  }
}

export async function listAdminInstagramPosts({
  search = "",
  contentType = "ALL",
  status = "ALL",
  sort = "displayOrder",
  page = 1,
  limit = 12,
  cursor = "",
  tablesDBOverride = null,
} = {}) {
  if (cursor && !isValidStorageId(cursor)) {
    const err = new Error("Invalid pagination cursor.");
    err.statusCode = 400;
    throw err;
  }

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 50);
  const safePage = clampPage(page, 1);

  const orderQueries =
    sort === "newest"
      ? [Query.orderDesc("$createdAt"), Query.orderDesc("$id")]
      : [Query.orderAsc("displayOrder"), Query.orderAsc("$id")];

  const allRows = [];
  let currentCursor = cursor || null;

  while (true) {
    const queries = [...orderQueries, Query.limit(100)];
    if (currentCursor) {
      queries.push(Query.cursorAfter(currentCursor));
    }

    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.instagramPostsTableId,
          queries,
          total: false,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "listAdminInstagramPosts.listRows",
      }
    );

    const batch = res.rows || [];
    allRows.push(...batch);
    if (batch.length < 100) break;
    currentCursor = batch[batch.length - 1].$id;
  }

  const totalPosts = allRows.length;
  const publishedPosts = allRows.filter((r) => Boolean(r.published)).length;
  const draftPosts = Math.max(0, totalPosts - publishedPosts);
  const imagePosts = allRows.filter((r) => r.contentType !== "REEL").length;
  const reelPosts = allRows.filter((r) => r.contentType === "REEL").length;

  let filtered = allRows;
  if (contentType === "IMAGE" || contentType === "REEL") {
    filtered = filtered.filter((r) => r.contentType === contentType);
  }
  if (status === "published") {
    filtered = filtered.filter((r) => Boolean(r.published));
  } else if (status === "draft") {
    filtered = filtered.filter((r) => !r.published);
  }

  const term = normalizeSearchTerm(search);
  if (term) {
    filtered = filtered.filter(
      (r) =>
        String(r.caption || "").toLowerCase().includes(term) ||
        String(r.postUrl || "").toLowerCase().includes(term)
    );
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const clampedPage = Math.min(safePage, totalPages);
  const offset = (clampedPage - 1) * safeLimit;
  const posts = filtered.slice(offset, offset + safeLimit).map(mapInstagramRow);

  return {
    summary: {
      totalPosts,
      publishedPosts,
      draftPosts,
      imagePosts,
      reelPosts,
    },
    posts,
    pagination: {
      page: clampedPage,
      limit: safeLimit,
      total,
      totalPages,
    },
  };
}

export async function getAdminInstagramPost(id) {
  const { tablesDB } = getAppwriteServer();
  const row = await withReadTimeout(
    () =>
      tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.instagramPostsTableId,
        rowId: id,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "getAdminInstagramPost.getRow",
    }
  );
  return mapInstagramRow(row);
}

export async function createAdminInstagramPost(input) {
  const { tablesDB, storage } = getAppwriteServer();
  const data = buildInstagramPayload(input, { partial: false });

  if (data.imageFileId) {
    // Verify the referenced existing igg-* file exists in motherwood_media
    await storage.getFile({
      bucketId: appwriteConfig.imagesBucketId,
      fileId: data.imageFileId,
    });
  }

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: ID.unique(),
    data,
  });

  return mapInstagramRow(created);
}

export async function updateAdminInstagramPost(id, input) {
  const { tablesDB, storage } = getAppwriteServer();
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: id,
  });

  const data = buildInstagramPayload(input, { partial: true });

  if (data.imageFileId && data.imageFileId !== existing.imageFileId) {
    await storage.getFile({
      bucketId: appwriteConfig.imagesBucketId,
      fileId: data.imageFileId,
    });
  }

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: id,
    data,
  });

  if (
    existing.imageFileId &&
    data.imageFileId !== undefined &&
    data.imageFileId !== existing.imageFileId
  ) {
    const referenced = await isFileReferencedElsewhere(
      tablesDB,
      existing.imageFileId,
      id
    );
    if (!referenced) {
      await deleteMediaFile(existing.imageFileId).catch(() => {});
    }
  }

  return mapInstagramRow(updated);
}

export async function uploadInstagramCoverImage(id, file) {
  const { tablesDB } = getAppwriteServer();
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: id,
  });

  const uploaded = await uploadMediaFile({
    file,
    category: "instagram",
    customName: `instagram-${id}`,
  });

  try {
    const updated = await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.instagramPostsTableId,
      rowId: id,
      data: { imageFileId: uploaded.fileId },
    });

    if (existing.imageFileId && existing.imageFileId !== uploaded.fileId) {
      const referenced = await isFileReferencedElsewhere(
        tablesDB,
        existing.imageFileId,
        id
      );
      if (!referenced) {
        await deleteMediaFile(existing.imageFileId).catch(() => {});
      }
    }

    return mapInstagramRow(updated);
  } catch (error) {
    await deleteMediaFile(uploaded.fileId).catch(() => {});
    throw error;
  }
}

export async function deleteAdminInstagramPost(id) {
  const { tablesDB } = getAppwriteServer();
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: id,
  });

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.instagramPostsTableId,
    rowId: id,
  });

  if (existing.imageFileId) {
    const referenced = await isFileReferencedElsewhere(
      tablesDB,
      existing.imageFileId,
      id
    );
    if (!referenced) {
      await deleteMediaFile(existing.imageFileId).catch(() => {});
    }
  }

  return { deleted: true, id };
}

export async function listPublicInstagramPosts({ throwOnError = false } = {}) {
  try {
    const { tablesDB } = getAppwriteServer();
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.instagramPostsTableId,
      queries: [
        Query.equal("published", true),
        Query.orderAsc("displayOrder"),
        Query.limit(24),
      ],
      total: false,
    });

    return (res.rows || []).map(mapInstagramRow);
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

