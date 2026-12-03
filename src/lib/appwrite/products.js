import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { deleteMediaFile, getPublicMediaUrl, uploadMediaFile } from "./storage.js";
import { clampPage, normalizeSearchTerm } from "../requestValidation.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";
import {
  evaluateProductReview,
  matchesAdminStatusFilter,
} from "../productReview.js";

export const ALLOWED_CATEGORIES = [
  "Swings & Movement",
  "Infant & Sensory",
  "Open-Ended Building",
  "Display & Pretend Play",
];

export const MAX_PRODUCT_NAME_LENGTH = 150;
export const MAX_PRODUCT_CODE_LENGTH = 50;
export const MAX_PRODUCT_SLUG_LENGTH = 150;
export const MAX_PRODUCT_SHORT_DESCRIPTION_LENGTH = 300;
export const MAX_PRODUCT_DESCRIPTION_LENGTH = 600;
export const MAX_IMAGE_ALT_TEXT_LENGTH = 200;

const LEGACY_OPTIONAL_STRING_LIMITS = {
  material: 150,
  dimensions: 150,
  ageRecommendation: 100,
};

const EXTENDED_OPTIONAL_STRING_LIMITS = {
  currency: 10,
  weightCapacity: 100,
  includes: 255,
  finish: 150,
  suitableFor: 150,
  ageNote: 255,
};

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_PRODUCT_SLUG_LENGTH);
}

function truncate(value, maxLen) {
  const str = String(value || "").trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1).trimEnd()}…`;
}

function parseJsonArraySafe(raw, itemGuard) {
  if (Array.isArray(raw)) {
    return raw.filter(itemGuard);
  }
  if (typeof raw !== "string" || !raw.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(itemGuard) : [];
  } catch {
    return [];
  }
}

function isValidSpecEntry(item) {
  return (
    item &&
    typeof item === "object" &&
    !Array.isArray(item) &&
    typeof item.label === "string" &&
    item.label.trim().length > 0 &&
    typeof item.value === "string" &&
    item.value.trim().length > 0
  );
}

function isValidConflictEntry(item) {
  return typeof item === "string" && item.trim().length > 0;
}

/**
 * Validates and serializes structured product specifications for persistence.
 */
export function normalizeProductSpecsInput(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Specifications must be valid JSON.");
    }
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Specifications must be an array of { label, value } objects.");
  }

  const normalized = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Each specification entry must be an object with label and value.");
    }
    const label = String(entry.label ?? "").trim();
    const value = String(entry.value ?? "").trim();
    if (!label || !value) {
      throw new Error("Each specification entry requires both label and value.");
    }
    normalized.push({ label, value });
  }

  return normalized.length > 0 ? JSON.stringify(normalized) : null;
}

/**
 * Validates and serializes internal specification conflict notes for persistence.
 */
export function normalizeSpecConflictsInput(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Specification conflicts must be valid JSON.");
    }
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Specification conflicts must be an array of strings.");
  }

  const normalized = [];
  for (const entry of parsed) {
    if (typeof entry !== "string") {
      throw new Error("Each specification conflict entry must be a string.");
    }
    const trimmed = entry.trim();
    if (trimmed) {
      normalized.push(trimmed);
    }
  }

  return normalized.length > 0 ? JSON.stringify(normalized) : null;
}

function sortProductImages(images) {
  return [...(images || [])].sort((a, b) => {
    const aPrimary = a?.imageType === "primary" ? 0 : 1;
    const bPrimary = b?.imageType === "primary" ? 0 : 1;
    if (aPrimary !== bPrimary) return aPrimary - bPrimary;
    return Number(a?.displayOrder ?? 0) - Number(b?.displayOrder ?? 0);
  });
}

export function mapProductImageToDto(img) {
  const url = getPublicMediaUrl(img.fileId);
  const altText = img.altText || "";
  const width =
    Number.isFinite(Number(img.width)) && Number(img.width) > 0
      ? Math.round(Number(img.width))
      : 1000;
  const height =
    Number.isFinite(Number(img.height)) && Number(img.height) > 0
      ? Math.round(Number(img.height))
      : 1250;

  return {
    $id: img.$id,
    productId: img.productId,
    fileId: img.fileId,
    imageType: img.imageType,
    isPrimary: img.imageType === "primary",
    altText,
    alt: altText,
    displayOrder: Number(img.displayOrder ?? 0),
    width,
    height,
    url,
    src: url,
  };
}

export function mapAppwriteProductToDto(
  row,
  images = [],
  { includeInternal = false } = {}
) {
  const sortedImages = sortProductImages(images);
  const specs = parseJsonArraySafe(row.specs, isValidSpecEntry).map((s) => ({
    label: s.label.trim(),
    value: s.value.trim(),
  }));

  const dto = {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    name: row.Name || "",
    slug: row.slug || "",
    code: row.productcode || "",
    category: row.category || "",
    price: Number(row.price ?? 0),
    currency: row.currency || "₹",
    shortDescription: row.shortDescription || "",
    description: row.description || "",
    featured: Boolean(row.featured),
    isPublished: Boolean(row.published),
    displayOrder: Number(row.displayOrder ?? 0),
    material: row.material || "",
    dimensions: row.dimensions || "",
    ageRecommendation: row.ageRecommendation || "",
    weightCapacity: row.weightCapacity || "",
    includes: row.includes || "",
    finish: row.finish || "",
    suitableFor: row.suitableFor || "",
    specs,
    images: sortedImages.map(mapProductImageToDto),
  };

  if (includeInternal) {
    dto.ageNote = row.ageNote || "";
    dto.specConflicts = parseJsonArraySafe(
      row.specConflicts,
      isValidConflictEntry
    ).map((c) => c.trim());
  }

  return dto;
}

export function buildAppwriteProductPayload(input, { partial = false } = {}) {
  const payload = {};

  const rawName = input.name ?? input.Name;
  if (!partial || rawName !== undefined) {
    const name = String(rawName || "").trim();
    if (!name) throw new Error("Product name is required.");
    if (name.length > MAX_PRODUCT_NAME_LENGTH) {
      throw new Error(`Product name must be ${MAX_PRODUCT_NAME_LENGTH} characters or fewer.`);
    }
    payload.Name = name;
  }

  const rawCode = input.code ?? input.productcode;
  if (!partial || rawCode !== undefined) {
    const productcode = String(rawCode || "").trim().toUpperCase();
    if (!productcode) throw new Error("Product code is required.");
    if (productcode.length > MAX_PRODUCT_CODE_LENGTH) {
      throw new Error(`Product code must be ${MAX_PRODUCT_CODE_LENGTH} characters or fewer.`);
    }
    payload.productcode = productcode;
  }

  if (!partial || input.slug !== undefined) {
    const slug = slugify(input.slug || rawName || "");
    if (!slug) throw new Error("Product slug is required.");
    payload.slug = slug;
  }

  if (!partial || input.category !== undefined) {
    const category = String(input.category || "").trim();
    if (!category || !ALLOWED_CATEGORIES.includes(category)) {
      throw new Error(
        `Category must be one of: ${ALLOWED_CATEGORIES.join(", ")}.`
      );
    }
    payload.category = category;
  }

  if (!partial || input.price !== undefined) {
    const price = Number(input.price);
    if (!Number.isFinite(price) || price < 0) {
      throw new Error("Price must be a valid non-negative integer.");
    }
    payload.price = Math.round(price);
  }

  if (!partial || input.description !== undefined) {
    const description = String(input.description || "").trim();
    if (!description) throw new Error("Description is required.");
    if (description.length > MAX_PRODUCT_DESCRIPTION_LENGTH) {
      throw new Error(
        `Description must be ${MAX_PRODUCT_DESCRIPTION_LENGTH} characters or fewer.`
      );
    }
    payload.description = description;
  }

  if (!partial || input.shortDescription !== undefined) {
    const shortDesc =
      input.shortDescription !== undefined
        ? String(input.shortDescription || "").trim()
        : truncate(input.description || "", MAX_PRODUCT_SHORT_DESCRIPTION_LENGTH);
    if (!shortDesc) throw new Error("Short description is required.");
    if (shortDesc.length > MAX_PRODUCT_SHORT_DESCRIPTION_LENGTH) {
      throw new Error(
        `Short description must be ${MAX_PRODUCT_SHORT_DESCRIPTION_LENGTH} characters or fewer.`
      );
    }
    payload.shortDescription = shortDesc;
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

  if (input.displayOrder !== undefined) {
    const order = Number(input.displayOrder);
    if (!Number.isFinite(order)) {
      throw new Error("Display order must be an integer.");
    }
    payload.displayOrder = Math.round(order);
  } else if (!partial) {
    payload.displayOrder = 0;
  }

  for (const [field, maxLen] of Object.entries(LEGACY_OPTIONAL_STRING_LIMITS)) {
    if (input[field] !== undefined) {
      const val = String(input[field] || "").trim();
      if (val.length > maxLen) {
        throw new Error(`${field} must be ${maxLen} characters or fewer.`);
      }
      payload[field] = val ? val : null;
    }
  }

  for (const [field, maxLen] of Object.entries(EXTENDED_OPTIONAL_STRING_LIMITS)) {
    if (input[field] !== undefined) {
      const val = String(input[field] || "").trim();
      if (val.length > maxLen) {
        throw new Error(`${field} must be ${maxLen} characters or fewer.`);
      }
      // Omit empty extended attributes on create so un-migrated schemas keep working.
      if (partial || val) {
        payload[field] = val ? val : null;
      }
    }
  }

  if (input.specs !== undefined) {
    const serializedSpecs = normalizeProductSpecsInput(input.specs);
    if (partial || serializedSpecs !== null) {
      payload.specs = serializedSpecs;
    }
  }

  if (input.specConflicts !== undefined) {
    const serializedConflicts = normalizeSpecConflictsInput(input.specConflicts);
    if (partial || serializedConflicts !== null) {
      payload.specConflicts = serializedConflicts;
    }
  }

  return payload;
}

export async function listImagesForProducts(tablesDB, productIds) {
  const uniqueIds = [...new Set((productIds || []).filter(Boolean))];
  if (!uniqueIds.length) return new Map();

  const idSet = new Set(uniqueIds);
  const map = new Map();
  const CHUNK_SIZE = 100;
  const PAGE_LIMIT = 100;
  const MAX_PAGES = 20;

  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const idChunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      let cursor = null;

      for (let page = 0; page < MAX_PAGES; page++) {
        const queries = [
          Query.equal("productId", idChunk),
          Query.orderAsc("displayOrder"),
          Query.limit(PAGE_LIMIT),
        ];
        if (cursor) {
          queries.push(Query.cursorAfter(cursor));
        }

        const res = await withReadTimeout(
          () =>
            tablesDB.listRows({
              databaseId: appwriteConfig.databaseId,
              tableId: appwriteConfig.productImagesTableId,
              queries,
              total: false,
            }),
          {
            timeoutMs: 5000,
            operation: "listImagesForProducts",
          }
        );

        const rows = res.rows || [];
        for (const row of rows) {
          const pid = row.productId;
          if (!pid || !idSet.has(pid)) continue;
          if (!map.has(pid)) map.set(pid, []);
          map.get(pid).push(row);
        }

        if (rows.length < PAGE_LIMIT) break;
        cursor = rows[rows.length - 1].$id;
      }
    }

    return map;
  } catch {
    return new Map();
  }
}

export async function getDashboardOverview({
  tablesDBOverride = null,
  storageOverride = null,
} = {}) {
  const server =
    tablesDBOverride && storageOverride ? null : getAppwriteServer();
  const tablesDB = tablesDBOverride || server.tablesDB;
  const storage = storageOverride || server.storage;
  const SECTION_TIMEOUT_MS = 4500;

  const [productsRes, publishedRes, imagesRes, enquiriesRes, workshopsRes, bucketRes] =
    await Promise.allSettled([
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries: [
              Query.limit(5),
              Query.orderDesc("$createdAt"),
              Query.select([
                "$id",
                "$createdAt",
                "$updatedAt",
                "Name",
                "productcode",
                "slug",
                "category",
                "price",
                "published",
              ]),
            ],
            total: true,
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.products" }
      ),
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries: [
              Query.equal("published", true),
              Query.limit(1),
              Query.select(["$id"]),
            ],
            total: true,
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.publishedProducts" }
      ),
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productImagesTableId,
            queries: [Query.limit(1), Query.select(["$id"])],
            total: true,
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.productImages" }
      ),
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.enquiriesTableId,
            queries: [Query.limit(1), Query.select(["$id"])],
            total: true,
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.enquiries" }
      ),
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopsTableId,
            queries: [Query.limit(1), Query.select(["$id"])],
            total: true,
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.workshops" }
      ),
      withReadTimeout(
        () =>
          storage.listFiles({
            bucketId: appwriteConfig.imagesBucketId,
            queries: [Query.limit(1)],
          }),
        { timeoutMs: SECTION_TIMEOUT_MS, operation: "getDashboardOverview.mediaFiles" }
      ),
    ]);

  const allFailed = [
    productsRes,
    publishedRes,
    imagesRes,
    enquiriesRes,
    workshopsRes,
    bucketRes,
  ].every((r) => r.status === "rejected");

  if (allFailed) {
    throw productsRes.reason || new Error("All Appwrite overview queries failed.");
  }

  const failedSections = [];
  if (productsRes.status === "rejected") failedSections.push("products");
  if (publishedRes.status === "rejected") failedSections.push("publishedProducts");
  if (imagesRes.status === "rejected") failedSections.push("productImages");
  if (enquiriesRes.status === "rejected") failedSections.push("enquiries");
  if (workshopsRes.status === "rejected") failedSections.push("workshops");
  if (bucketRes.status === "rejected") failedSections.push("mediaFiles");

  const totalProducts =
    productsRes.status === "fulfilled" ? productsRes.value.total : null;
  const publishedProducts =
    publishedRes.status === "fulfilled" ? publishedRes.value.total : null;

  const recentRows =
    productsRes.status === "fulfilled" ? productsRes.value.rows || [] : [];

  return {
    degraded: failedSections.length > 0,
    failedSections,
    stats: {
      totalProducts,
      publishedProducts,
      draftProducts:
        totalProducts !== null && publishedProducts !== null
          ? Math.max(0, totalProducts - publishedProducts)
          : null,
      productImages:
        imagesRes.status === "fulfilled" ? imagesRes.value.total : null,
      enquiries:
        enquiriesRes.status === "fulfilled" ? enquiriesRes.value.total : null,
      workshops:
        workshopsRes.status === "fulfilled" ? workshopsRes.value.total : null,
      mediaFiles:
        bucketRes.status === "fulfilled" ? bucketRes.value.total : null,
    },
    recentProducts: recentRows.map((r) => mapAppwriteProductToDto(r)),
  };
}

export async function listAdminProducts({
  search = "",
  category = "All",
  status = "All",
  page = 1,
  limit = 8,
  tablesDBOverride = null,
} = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 50);
  const safePage = clampPage(page, 1);

  const filterQueries = [];
  if (category && category !== "All") {
    filterQueries.push(Query.equal("category", category));
  }
  if (status === "published") {
    filterQueries.push(Query.equal("published", true));
  } else if (status === "draft") {
    filterQueries.push(Query.equal("published", false));
  } else if (status === "featured") {
    filterQueries.push(Query.equal("featured", true));
  }

  const term = normalizeSearchTerm(search);
  const needsDerivedScan =
    status === "missing_info" || status === "needs_review";
  let pagedRows = [];
  let total = 0;
  let clampedPage = safePage;

  if (!term && !needsDerivedScan) {
    const offset = (safePage - 1) * safeLimit;
    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.productsTableId,
          queries: [
            ...filterQueries,
            Query.orderDesc("$createdAt"),
            Query.limit(safeLimit),
            Query.offset(offset),
          ],
          total: true,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "listAdminProducts.listRows",
      }
    );

    pagedRows = res.rows || [];
    total = res.total ?? pagedRows.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    if (safePage > totalPages) {
      clampedPage = totalPages;
      if (total > 0) {
        const clampedOffset = (clampedPage - 1) * safeLimit;
        const clampedRes = await withReadTimeout(
          () =>
            tablesDB.listRows({
              databaseId: appwriteConfig.databaseId,
              tableId: appwriteConfig.productsTableId,
              queries: [
                ...filterQueries,
                Query.orderDesc("$createdAt"),
                Query.limit(safeLimit),
                Query.offset(clampedOffset),
              ],
              total: true,
            }),
          {
            timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
            operation: "listAdminProducts.clampedListRows",
          }
        );
        pagedRows = clampedRes.rows || [];
        total = clampedRes.total ?? total;
      } else {
        pagedRows = [];
      }
    }
  } else {
    const SCAN_BATCH = 100;
    const MAX_SCAN_PAGES = 10;
    let cursor = null;
    const matched = [];

    for (let scanPage = 0; scanPage < MAX_SCAN_PAGES; scanPage++) {
      const scanQueries = [
        ...filterQueries,
        Query.orderDesc("$createdAt"),
        Query.limit(SCAN_BATCH),
      ];
      if (cursor) {
        scanQueries.push(Query.cursorAfter(cursor));
      }

      const res = await withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries: scanQueries,
            total: false,
          }),
        {
          timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
          operation: "listAdminProducts.searchScan",
        }
      );

      const batch = res.rows || [];
      const batchMatched = !term
        ? batch
        : batch.filter(
            (r) =>
              String(r.Name || "").toLowerCase().includes(term) ||
              String(r.productcode || "").toLowerCase().includes(term) ||
              String(r.shortDescription || "").toLowerCase().includes(term) ||
              String(r.description || "").toLowerCase().includes(term)
          );

      if (needsDerivedScan && batchMatched.length > 0) {
        const batchImagesMap = await listImagesForProducts(
          tablesDB,
          batchMatched.map((r) => r.$id)
        );
        for (const r of batchMatched) {
          const dto = mapAppwriteProductToDto(r, batchImagesMap.get(r.$id) || [], {
            includeInternal: true,
          });
          if (matchesAdminStatusFilter(dto, status)) {
            matched.push(r);
          }
        }
      } else {
        matched.push(...batchMatched);
      }

      if (batch.length < SCAN_BATCH) break;
      cursor = batch[batch.length - 1].$id;
    }

    total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    clampedPage = Math.min(safePage, totalPages);
    const offset = (clampedPage - 1) * safeLimit;
    pagedRows = matched.slice(offset, offset + safeLimit);
  }

  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  const imagesMap = await listImagesForProducts(
    tablesDB,
    pagedRows.map((r) => r.$id)
  );

  const products = pagedRows.map((row) =>
    mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [], {
      includeInternal: true,
    })
  );

  return {
    products,
    pagination: {
      page: clampedPage,
      limit: safeLimit,
      total,
      totalPages,
    },
  };
}

export async function listPublishedProducts({
  tablesDBOverride = null,
  throwOnError = false,
} = {}) {
  try {
    const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
    const PAGE_LIMIT = 100;
    const MAX_PAGES = 10;
    const rows = [];
    let cursor = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      const queries = [
        Query.equal("published", true),
        Query.orderAsc("displayOrder"),
        Query.limit(PAGE_LIMIT),
      ];
      if (cursor) {
        queries.push(Query.cursorAfter(cursor));
      }

      const res = await withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries,
            total: false,
          }),
        {
          timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
          operation: "listPublishedProducts",
        }
      );

      const batch = res.rows || [];
      rows.push(...batch);
      if (batch.length < PAGE_LIMIT) break;
      cursor = batch[batch.length - 1].$id;
    }

    const imagesMap = await listImagesForProducts(
      tablesDB,
      rows.map((r) => r.$id)
    );

    return rows.map((row) =>
      mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [], {
        includeInternal: false,
      })
    );
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

export async function getAdminProduct(id, { tablesDBOverride = null } = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const row = await withReadTimeout(
    () =>
      tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.productsTableId,
        rowId: id,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "getAdminProduct.getRow",
    }
  );
  const imagesMap = await listImagesForProducts(tablesDB, [row.$id]);
  return mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [], {
    includeInternal: true,
  });
}

export const getAdminProductById = getAdminProduct;

export async function getPublishedProductBySlug(
  slug,
  { throwOnError = false, tablesDBOverride = null } = {}
) {
  try {
    const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.productsTableId,
          queries: [
            Query.equal("slug", String(slug || "")),
            Query.equal("published", true),
            Query.limit(1),
          ],
          total: false,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
        operation: "getPublishedProductBySlug",
      }
    );

    const row = res.rows?.[0];
    if (!row) return null;

    const imagesMap = await listImagesForProducts(tablesDB, [row.$id]);
    return mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [], {
      includeInternal: false,
    });
  } catch (error) {
    if (throwOnError) throw error;
    return null;
  }
}

export async function getRelatedPublishedProducts(
  productId,
  category = "",
  { limit = 4, tablesDBOverride = null, throwOnError = false } = {}
) {
  try {
    const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
    const safeLimit = Math.min(Math.max(Number(limit) || 4, 1), 12);
    const fetchLimit = Math.min(Math.max(safeLimit * 4, 16), 50);

    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.productsTableId,
          queries: [
            Query.equal("published", true),
            Query.orderAsc("displayOrder"),
            Query.limit(fetchLimit),
          ],
          total: false,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
        operation: "getRelatedPublishedProducts",
      }
    );

    const candidates = (res.rows || []).filter((r) => r.$id !== productId);
    const normalizedCategory = String(category || "").trim();
    const sameCategory = normalizedCategory
      ? candidates.filter((r) => r.category === normalizedCategory)
      : [];
    const others = normalizedCategory
      ? candidates.filter((r) => r.category !== normalizedCategory)
      : candidates;
    const selected = [...sameCategory, ...others].slice(0, safeLimit);

    const imagesMap = await listImagesForProducts(
      tablesDB,
      selected.map((r) => r.$id)
    );

    return selected.map((row) =>
      mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [], {
        includeInternal: false,
      })
    );
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

export async function createAdminProduct(
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const data = buildAppwriteProductPayload(input, { partial: false });

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: ID.unique(),
    data,
  });

  return mapAppwriteProductToDto(created, [], { includeInternal: true });
}

export async function updateAdminProduct(
  id,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const data = buildAppwriteProductPayload(input, { partial: true });

  if (data.published === true) {
    const current = await getAdminProduct(id, { tablesDBOverride: tablesDB });
    const candidate = {
      ...current,
      name: data.Name ?? current.name,
      code: data.productcode ?? current.code,
      slug: data.slug ?? current.slug,
      category: data.category ?? current.category,
      price: data.price ?? current.price,
      description: data.description ?? current.description,
      shortDescription: data.shortDescription ?? current.shortDescription,
      material: data.material !== undefined ? data.material : current.material,
      dimensions:
        data.dimensions !== undefined ? data.dimensions : current.dimensions,
      ageRecommendation:
        data.ageRecommendation !== undefined
          ? data.ageRecommendation
          : current.ageRecommendation,
      specs:
        data.specs !== undefined
          ? parseJsonArraySafe(data.specs, isValidSpecEntry)
          : current.specs,
    };
    const { technicalErrors } = evaluateProductReview(candidate);
    if (technicalErrors.length > 0) {
      const err = new Error(`Cannot publish product: ${technicalErrors.join(" ")}`);
      err.statusCode = 400;
      err.code = 400;
      throw err;
    }
  }

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: id,
    data,
  });

  const imagesMap = await listImagesForProducts(tablesDB, [updated.$id]);
  return mapAppwriteProductToDto(updated, imagesMap.get(updated.$id) || [], {
    includeInternal: true,
  });
}

export async function deleteAdminProduct(
  id,
  { tablesDBOverride = null, deleteMediaFileOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  let existing = null;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productsTableId,
      rowId: id,
    });
  } catch (error) {
    if (error?.code !== 404) {
      throw error;
    }
  }

  const imagesMap = await listImagesForProducts(tablesDB, [id]);
  const linkedImages = imagesMap.get(id) || [];

  // Preserve 404 semantics when neither the product nor orphaned image rows exist.
  if (!existing && linkedImages.length === 0) {
    const notFoundErr = new Error("Product not found.");
    notFoundErr.code = 404;
    throw notFoundErr;
  }

  // 1. Delete parent product row first so any DB failure leaves linked image rows
  //    and storage files untouched.
  if (existing) {
    await tablesDB.deleteRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productsTableId,
      rowId: id,
    });
  }

  // 2. Delete storage files and linked product_images rows. Delete the storage file
  //    before its product_images row so a storage failure retains the row for safe retry.
  let deletedImages = 0;
  let failedCleanups = 0;
  let lastError = null;

  for (const img of linkedImages) {
    let fileDeleted = true;

    if (img.fileId) {
      try {
        await deleteFileFn(img.fileId);
      } catch (error) {
        if (error?.code !== 404) {
          fileDeleted = false;
          failedCleanups++;
          lastError = error;
        }
      }
    }

    if (!fileDeleted) {
      continue;
    }

    try {
      await tablesDB.deleteRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.productImagesTableId,
        rowId: img.$id,
      });
      deletedImages++;
    } catch (error) {
      if (error?.code === 404) {
        continue;
      }
      failedCleanups++;
      lastError = error;
    }
  }

  if (failedCleanups > 0) {
    logger.warn("product.delete.cleanup_incomplete", {
      service: "appwrite",
      operation: "deleteAdminProduct",
      outcome: "partial_failure",
      recordCount: failedCleanups,
      ...sanitizeError(lastError, { fallbackCategory: "upstream_error" }),
    });
    const err = new Error(
      `Product deleted, but ${failedCleanups} image cleanup operation(s) failed. Retry deletion to complete cleanup.`
    );
    err.code = "PRODUCT_CLEANUP_INCOMPLETE";
    throw err;
  }

  return { deleted: true, id, deletedImages };
}

function parseOptionalPositiveDimension(raw, label) {
  if (raw === undefined || raw === null || raw === "") {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return Math.round(num);
}

export async function addAdminProductImage({
  productId,
  file,
  isPrimary = false,
  altText = "",
  displayOrder = 1,
  width = null,
  height = null,
  tablesDBOverride = null,
  uploadMediaFileOverride = null,
  deleteMediaFileOverride = null,
}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const uploadFn = uploadMediaFileOverride || uploadMediaFile;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  const productRow = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: productId,
  });

  const safeOrderRaw =
    displayOrder === undefined || displayOrder === null || displayOrder === ""
      ? 1
      : Number(displayOrder);
  if (!Number.isFinite(safeOrderRaw)) {
    throw new Error("Display order must be an integer.");
  }
  const safeOrder = Math.max(0, Math.round(safeOrderRaw));

  const parsedWidth = parseOptionalPositiveDimension(width, "Image width");
  const parsedHeight = parseOptionalPositiveDimension(height, "Image height");

  const uploaded = await uploadFn({
    file,
    category: "product",
    customName: `product-${productRow.slug || productId}`,
  });

  const safeAlt = truncate(
    altText || productRow.Name || "MotherWood product",
    MAX_IMAGE_ALT_TEXT_LENGTH
  );

  const imageType = isPrimary ? "primary" : "gallery";

  try {
    if (isPrimary) {
      const existingMap = await listImagesForProducts(tablesDB, [productId]);
      const existingImages = existingMap.get(productId) || [];
      for (const img of existingImages) {
        if (img.imageType === "primary") {
          await tablesDB.updateRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productImagesTableId,
            rowId: img.$id,
            data: { imageType: "gallery" },
          });
        }
      }
    }

    const data = {
      productId,
      fileId: uploaded.fileId,
      imageType,
      altText: safeAlt || null,
      displayOrder: safeOrder,
    };
    if (parsedWidth !== null) data.width = parsedWidth;
    if (parsedHeight !== null) data.height = parsedHeight;

    const row = await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productImagesTableId,
      rowId: ID.unique(),
      data,
    });
    return mapProductImageToDto(row);
  } catch (error) {
    try {
      await deleteFileFn(uploaded.fileId);
    } catch {
      // Ignore cleanup error
    }
    throw error;
  }
}

export async function updateAdminProductImage({
  productId,
  imageRowId,
  altText,
  displayOrder,
  isPrimary,
  width,
  height,
  tablesDBOverride = null,
}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  let existing;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productImagesTableId,
      rowId: imageRowId,
    });
  } catch (error) {
    if (error?.code === 404) {
      const err = new Error("Product image not found.");
      err.statusCode = 404;
      throw err;
    }
    throw error;
  }

  if (!productId || existing.productId !== productId) {
    const err = new Error("Product image does not belong to this product.");
    err.statusCode = 404;
    throw err;
  }

  const data = {};

  if (altText !== undefined) {
    const trimmed = String(altText || "").trim();
    data.altText = trimmed ? truncate(trimmed, MAX_IMAGE_ALT_TEXT_LENGTH) : null;
  }

  if (displayOrder !== undefined) {
    const parsedOrder = Number(displayOrder);
    if (!Number.isFinite(parsedOrder)) {
      const err = new Error("Display order must be an integer.");
      err.statusCode = 400;
      throw err;
    }
    data.displayOrder = Math.max(0, Math.round(parsedOrder));
  }

  if (width !== undefined) {
    data.width = parseOptionalPositiveDimension(width, "Image width");
  }

  if (height !== undefined) {
    data.height = parseOptionalPositiveDimension(height, "Image height");
  }

  if (isPrimary !== undefined) {
    const makePrimary = Boolean(isPrimary);
    data.imageType = makePrimary ? "primary" : "gallery";
    if (makePrimary) {
      const existingMap = await listImagesForProducts(tablesDB, [productId]);
      const existingImages = existingMap.get(productId) || [];
      for (const img of existingImages) {
        if (img.$id !== imageRowId && img.imageType === "primary") {
          await tablesDB.updateRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productImagesTableId,
            rowId: img.$id,
            data: { imageType: "gallery" },
          });
        }
      }
    }
  }

  if (Object.keys(data).length === 0) {
    return mapProductImageToDto(existing);
  }

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productImagesTableId,
    rowId: imageRowId,
    data,
  });

  return mapProductImageToDto(updated);
}

export async function removeAdminProductImage({
  productId,
  imageRowId,
  tablesDBOverride = null,
  deleteMediaFileOverride = null,
}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  let existing;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productImagesTableId,
      rowId: imageRowId,
    });
  } catch (error) {
    if (error?.code === 404) {
      const err = new Error("Product image not found.");
      err.statusCode = 404;
      throw err;
    }
    throw error;
  }

  if (!productId || existing.productId !== productId) {
    const err = new Error("Product image does not belong to this product.");
    err.statusCode = 404;
    throw err;
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productImagesTableId,
    rowId: imageRowId,
  });

  if (existing.fileId) {
    try {
      await deleteFileFn(existing.fileId);
    } catch {
      // File may already be removed
    }
  }

  return { deleted: true, imageRowId };
}
