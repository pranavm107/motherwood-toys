import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { deleteMediaFile, getPublicMediaUrl, uploadMediaFile } from "./storage.js";
import { clampPage, normalizeSearchTerm } from "../requestValidation.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";

const ALLOWED_CATEGORIES = [
  "Swings & Movement",
  "Infant & Sensory",
  "Open-Ended Building",
  "Display & Pretend Play",
];

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

function truncate(value, maxLen) {
  const str = String(value || "").trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1).trimEnd()}…`;
}

export function mapAppwriteProductToDto(row, images = []) {
  return {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    name: row.Name || "",
    slug: row.slug || "",
    code: row.productcode || "",
    category: row.category || "",
    price: Number(row.price ?? 0),
    shortDescription: row.shortDescription || "",
    description: row.description || "",
    featured: Boolean(row.featured),
    isPublished: Boolean(row.published),
    displayOrder: Number(row.displayOrder ?? 0),
    material: row.material || "",
    dimensions: row.dimensions || "",
    ageRecommendation: row.ageRecommendation || "",
    images: images.map((img) => ({
      $id: img.$id,
      productId: img.productId,
      fileId: img.fileId,
      imageType: img.imageType,
      isPrimary: img.imageType === "primary",
      altText: img.altText || "",
      displayOrder: Number(img.displayOrder ?? 0),
      url: getPublicMediaUrl(img.fileId),
    })),
  };
}

function buildAppwriteProductPayload(input, { partial = false } = {}) {
  const payload = {};

  const rawName = input.name ?? input.Name;
  if (!partial || rawName !== undefined) {
    const name = String(rawName || "").trim();
    if (!name) throw new Error("Product name is required.");
    if (name.length > 150) throw new Error("Product name must be 150 characters or fewer.");
    payload.Name = name;
  }

  const rawCode = input.code ?? input.productcode;
  if (!partial || rawCode !== undefined) {
    const productcode = String(rawCode || "").trim().toUpperCase();
    if (!productcode) throw new Error("Product code is required.");
    if (productcode.length > 50) throw new Error("Product code must be 50 characters or fewer.");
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
    if (description.length > 255) {
      throw new Error("Description must be 255 characters or fewer.");
    }
    payload.description = description;
  }

  if (!partial || input.shortDescription !== undefined) {
    const shortDesc = String(
      input.shortDescription !== undefined
        ? input.shortDescription
        : input.description || ""
    ).trim();
    if (!shortDesc) throw new Error("Short description is required.");
    if (shortDesc.length > 300) {
      throw new Error("Short description must be 300 characters or fewer.");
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

  for (const field of ["material", "dimensions", "ageRecommendation"]) {
    if (input[field] !== undefined) {
      const val = String(input[field] || "").trim();
      payload[field] = val ? val : null;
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

        const res = await tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.productImagesTableId,
          queries,
          total: false,
        });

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

export async function getDashboardOverview() {
  const { tablesDB, storage } = getAppwriteServer();

  const [productsRes, publishedRes, imagesRes, enquiriesRes, workshopsRes, bucketRes] =
    await withReadTimeout(
      () =>
        Promise.allSettled([
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries: [Query.limit(5), Query.orderDesc("$createdAt")],
            total: true,
          }),
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productsTableId,
            queries: [Query.equal("published", true), Query.limit(1)],
            total: true,
          }),
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.productImagesTableId,
            queries: [Query.limit(1)],
            total: true,
          }),
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.enquiriesTableId,
            queries: [Query.limit(1)],
            total: true,
          }),
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopsTableId,
            queries: [Query.limit(1)],
            total: true,
          }),
          storage.listFiles({
            bucketId: appwriteConfig.imagesBucketId,
            queries: [Query.limit(1)],
          }),
        ]),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "getDashboardOverview",
      }
    );

  const totalProducts =
    productsRes.status === "fulfilled" ? productsRes.value.total : 0;
  const publishedProducts =
    publishedRes.status === "fulfilled" ? publishedRes.value.total : null;

  const recentRows =
    productsRes.status === "fulfilled" ? productsRes.value.rows || [] : [];

  return {
    stats: {
      totalProducts,
      publishedProducts,
      draftProducts:
        publishedProducts !== null
          ? Math.max(0, totalProducts - publishedProducts)
          : null,
      productImages:
        imagesRes.status === "fulfilled" ? imagesRes.value.total : 0,
      enquiries:
        enquiriesRes.status === "fulfilled" ? enquiriesRes.value.total : 0,
      workshops:
        workshopsRes.status === "fulfilled" ? workshopsRes.value.total : 0,
      mediaFiles:
        bucketRes.status === "fulfilled" ? bucketRes.value.total : 0,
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
} = {}) {
  const { tablesDB } = getAppwriteServer();

  const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 50);
  const safePage = clampPage(page, 1);

  const queries = [Query.limit(100), Query.orderDesc("$createdAt")];
  if (category && category !== "All") {
    queries.push(Query.equal("category", category));
  }
  if (status === "published") {
    queries.push(Query.equal("published", true));
  } else if (status === "draft") {
    queries.push(Query.equal("published", false));
  }

  const res = await withReadTimeout(
    () =>
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.productsTableId,
        queries,
        total: true,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "listAdminProducts.listRows",
    }
  );

  let rows = res.rows || [];
  const term = normalizeSearchTerm(search);
  if (term) {
    rows = rows.filter(
      (r) =>
        String(r.Name || "").toLowerCase().includes(term) ||
        String(r.productcode || "").toLowerCase().includes(term) ||
        String(r.shortDescription || "").toLowerCase().includes(term) ||
        String(r.description || "").toLowerCase().includes(term)
    );
  }

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const clampedPage = Math.min(safePage, totalPages);
  const offset = (clampedPage - 1) * safeLimit;
  const pagedRows = rows.slice(offset, offset + safeLimit);

  const imagesMap = await listImagesForProducts(
    tablesDB,
    pagedRows.map((r) => r.$id)
  );

  const products = pagedRows.map((row) =>
    mapAppwriteProductToDto(row, imagesMap.get(row.$id) || [])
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

export async function getAdminProduct(id) {
  const { tablesDB } = getAppwriteServer();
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
  return mapAppwriteProductToDto(row, imagesMap.get(row.$id) || []);
}

export async function getPublishedProductBySlug(slug, { throwOnError = false } = {}) {
  try {
    const { tablesDB } = getAppwriteServer();
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productsTableId,
      queries: [
        Query.equal("slug", String(slug || "")),
        Query.equal("published", true),
        Query.limit(1),
      ],
      total: false,
    });

    const row = res.rows?.[0];
    if (!row) return null;

    const imagesMap = await listImagesForProducts(tablesDB, [row.$id]);
    return mapAppwriteProductToDto(row, imagesMap.get(row.$id) || []);
  } catch (error) {
    if (throwOnError) throw error;
    return null;
  }
}

export async function createAdminProduct(input) {
  const { tablesDB } = getAppwriteServer();
  const data = buildAppwriteProductPayload(input, { partial: false });

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: ID.unique(),
    data,
  });

  return mapAppwriteProductToDto(created, []);
}

export async function updateAdminProduct(id, input) {
  const { tablesDB } = getAppwriteServer();
  const data = buildAppwriteProductPayload(input, { partial: true });

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: id,
    data,
  });

  const imagesMap = await listImagesForProducts(tablesDB, [updated.$id]);
  return mapAppwriteProductToDto(updated, imagesMap.get(updated.$id) || []);
}

export async function deleteAdminProduct(id) {
  const { tablesDB } = getAppwriteServer();

  const imagesMap = await listImagesForProducts(tablesDB, [id]);
  const linkedImages = imagesMap.get(id) || [];

  for (const img of linkedImages) {
    try {
      await tablesDB.deleteRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.productImagesTableId,
        rowId: img.$id,
      });
    } catch {
      // Continue cleanup
    }
    if (img.fileId) {
      try {
        await deleteMediaFile(img.fileId);
      } catch {
        // Continue cleanup
      }
    }
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: id,
  });

  return { deleted: true, id };
}

export async function addAdminProductImage({
  productId,
  file,
  isPrimary = false,
  altText = "",
  displayOrder = 1,
}) {
  const { tablesDB } = getAppwriteServer();

  const productRow = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.productsTableId,
    rowId: productId,
  });

  const uploaded = await uploadMediaFile({
    file,
    category: "product",
    customName: `product-${productRow.slug || productId}`,
  });

  const safeAlt = truncate(altText || productRow.Name || "MotherWood product", 200);
  const safeOrder = Math.max(0, Math.round(Number(displayOrder) || 1));

  try {
    const row = await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productImagesTableId,
      rowId: ID.unique(),
      data: {
        productId,
        fileId: uploaded.fileId,
        imageType: isPrimary ? "primary" : "gallery",
        altText: safeAlt || null,
        displayOrder: safeOrder,
      },
    });
    return {
      $id: row.$id,
      productId: row.productId,
      fileId: row.fileId,
      imageType: row.imageType,
      isPrimary: row.imageType === "primary",
      altText: row.altText || "",
      displayOrder: Number(row.displayOrder ?? 0),
      url: uploaded.url,
    };
  } catch (error) {
    try {
      await deleteMediaFile(uploaded.fileId);
    } catch {
      // Ignore cleanup error
    }
    throw error;
  }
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
