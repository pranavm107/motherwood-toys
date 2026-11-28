import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { deleteMediaFile, uploadMediaFile } from "./storage.js";
import { clampPage, normalizeSearchTerm } from "../requestValidation.js";

export const ENQUIRY_TYPES = {
  GENERAL: { value: "GENERAL", label: "General Enquiry" },
  PRODUCT: { value: "PRODUCT", label: "Product Enquiry" },
  CUSTOM_DESIGN: { value: "CUSTOM_DESIGN", label: "Custom Design" },
  INSTITUTIONAL: { value: "INSTITUTIONAL", label: "Institutional Enquiry" },
};

export const ENQUIRY_STATUSES = [
  "NEW",
  "CONTACTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEnquiryType(raw) {
  const val = String(raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (Object.hasOwn(ENQUIRY_TYPES, val)) return val;
  if (val.includes("PRODUCT")) return "PRODUCT";
  if (val.includes("CUSTOM")) return "CUSTOM_DESIGN";
  if (val.includes("INSTITUTION")) return "INSTITUTIONAL";
  return "GENERAL";
}

export function mapEnquiryRow(row, productMeta = null) {
  const normalizedType = normalizeEnquiryType(row.enquiryType);
  return {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    customerName: row.customerName || "",
    phone: row.phone || "",
    email: row.email || "",
    enquiryType: normalizedType,
    enquiryTypeLabel:
      ENQUIRY_TYPES[normalizedType]?.label || row.enquiryType || "General Enquiry",
    message: row.message || "",
    status: ENQUIRY_STATUSES.includes(row.status) ? row.status : "NEW",
    productId: row.productId || "",
    productName: productMeta?.name || "",
    productCode: productMeta?.code || "",
    budget: row.budget || "",
    // Never expose any public URL for private reference images.
    hasReferenceImage: Boolean(row.referenceFileId),
    referenceFileId: row.referenceFileId || null,
    source: row.source || "website",
  };
}

export async function resolveProductsMap(tablesDB, productIds) {
  const uniqueIds = [...new Set((productIds || []).filter(Boolean))];
  if (!uniqueIds.length) return new Map();

  const map = new Map();
  const CHUNK_SIZE = 100;

  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const idChunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const res = await tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.productsTableId,
        queries: [Query.equal("$id", idChunk), Query.limit(CHUNK_SIZE)],
        total: false,
      });
      for (const row of res.rows || []) {
        map.set(row.$id, { name: row.Name || "", code: row.productcode || "" });
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

export async function createPublicEnquiry({
  customerName,
  phone,
  email = "",
  enquiryType = "GENERAL",
  productId = "",
  budget = "",
  message,
  referenceFile = null,
  source = "website",
}) {
  const name = String(customerName || "").trim();
  if (!name || name.length > 120) {
    throw new Error("Please enter a valid name (up to 120 characters).");
  }

  const cleanPhone = String(phone || "").trim();
  const phoneDigits = cleanPhone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    throw new Error("Please enter a valid phone / WhatsApp number.");
  }

  const cleanEmail = String(email || "").trim();
  if (cleanEmail && (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail))) {
    throw new Error("Please enter a valid email address.");
  }

  const cleanMessage = String(message || "").trim();
  if (!cleanMessage || cleanMessage.length < 5) {
    throw new Error("Please enter your enquiry details (at least 5 characters).");
  }
  if (cleanMessage.length > 2000) {
    throw new Error("Enquiry details must be 2000 characters or fewer.");
  }

  const normalizedType = normalizeEnquiryType(enquiryType);
  const cleanBudget = String(budget || "").trim().slice(0, 100);
  const cleanProductId = String(productId || "").trim().slice(0, 100);
  const cleanSource = String(source || "website").trim().slice(0, 80);

  let uploadedRef = null;
  if (referenceFile && typeof referenceFile.arrayBuffer === "function" && referenceFile.size > 0) {
    uploadedRef = await uploadMediaFile({
      file: referenceFile,
      category: "reference",
      customName: `enquiry-${normalizedType.toLowerCase()}`,
    });
  }

  const { tablesDB } = getAppwriteServer();

  try {
    const row = await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.enquiriesTableId,
      rowId: ID.unique(),
      data: {
        customerName: name,
        enquiryType: normalizedType,
        phone: cleanPhone,
        message: cleanMessage.slice(0, 2000),
        status: "NEW",
        email: cleanEmail || null,
        productId: cleanProductId || null,
        budget: cleanBudget || null,
        referenceFileId: uploadedRef?.fileId || null,
        source: cleanSource || null,
      },
    });

    return {
      id: row.$id,
      status: row.status,
      enquiryType: row.enquiryType,
      hasReferenceImage: Boolean(row.referenceFileId),
    };
  } catch (error) {
    if (uploadedRef?.fileId) {
      await deleteMediaFile(uploadedRef.fileId).catch(() => {});
    }
    throw error;
  }
}

export async function getEnquirySummaryCounts(tablesDB) {
  const [totalRes, newRes, contactedRes, inProgressRes, completedRes] =
    await Promise.allSettled([
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: [Query.limit(1)],
        total: true,
      }),
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: [Query.equal("status", "NEW"), Query.limit(1)],
        total: true,
      }),
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: [Query.equal("status", "CONTACTED"), Query.limit(1)],
        total: true,
      }),
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: [Query.equal("status", "IN_PROGRESS"), Query.limit(1)],
        total: true,
      }),
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: [Query.equal("status", "COMPLETED"), Query.limit(1)],
        total: true,
      }),
    ]);

  return {
    total: totalRes.status === "fulfilled" ? totalRes.value.total : 0,
    NEW: newRes.status === "fulfilled" ? newRes.value.total : 0,
    CONTACTED: contactedRes.status === "fulfilled" ? contactedRes.value.total : 0,
    IN_PROGRESS:
      inProgressRes.status === "fulfilled" ? inProgressRes.value.total : 0,
    COMPLETED: completedRes.status === "fulfilled" ? completedRes.value.total : 0,
  };
}

export async function listAdminEnquiries({
  search = "",
  enquiryType = "ALL",
  status = "ALL",
  sort = "newest",
  page = 1,
  limit = 10,
  tablesDBOverride = null,
} = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const safePage = clampPage(page, 1);

  const filterQueries = [];
  if (enquiryType && enquiryType !== "ALL") {
    filterQueries.push(Query.equal("enquiryType", normalizeEnquiryType(enquiryType)));
  }
  if (status && status !== "ALL" && ENQUIRY_STATUSES.includes(status)) {
    filterQueries.push(Query.equal("status", status));
  }

  const orderQuery =
    sort === "oldest" ? Query.orderAsc("$createdAt") : Query.orderDesc("$createdAt");

  const term = normalizeSearchTerm(search);

  let pagedRows = [];
  let total = 0;
  let searchTruncated = false;
  const SCAN_BATCH = 100;
  const MAX_SCAN_PAGES = 10;
  const MAX_SEARCH_SCAN = SCAN_BATCH * MAX_SCAN_PAGES;

  if (!term) {
    // True server-side pagination when no free-text search filter is active
    const offset = (safePage - 1) * safeLimit;
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.enquiriesTableId,
      queries: [
        ...filterQueries,
        orderQuery,
        Query.limit(safeLimit),
        Query.offset(offset),
      ],
      total: true,
    });
    pagedRows = res.rows || [];
    total = res.total || 0;
  } else {
    // Bounded cursor-paginated scan (up to 1,000 rows) so searches remain complete beyond 100 rows
    const matched = [];
    let cursor = null;

    for (let scanPage = 0; scanPage < MAX_SCAN_PAGES; scanPage++) {
      const scanQueries = [...filterQueries, orderQuery, Query.limit(SCAN_BATCH)];
      if (cursor) {
        scanQueries.push(Query.cursorAfter(cursor));
      }

      const res = await tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.enquiriesTableId,
        queries: scanQueries,
        total: false,
      });

      const batch = res.rows || [];
      for (const r of batch) {
        if (
          String(r.customerName || "").toLowerCase().includes(term) ||
          String(r.email || "").toLowerCase().includes(term) ||
          String(r.phone || "").toLowerCase().includes(term)
        ) {
          matched.push(r);
        }
      }

      if (batch.length < SCAN_BATCH) break;
      cursor = batch[batch.length - 1].$id;

      // On the final scan page, peek 1 row to detect if matching-filter records exceed 1,000
      if (scanPage === MAX_SCAN_PAGES - 1) {
        const peekRes = await tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.enquiriesTableId,
          queries: [
            ...filterQueries,
            orderQuery,
            Query.limit(1),
            Query.cursorAfter(cursor),
          ],
          total: false,
        });
        searchTruncated = (peekRes.rows || []).length > 0;
      }
    }

    total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const clampedPage = Math.min(safePage, totalPages);
    const offset = (clampedPage - 1) * safeLimit;
    pagedRows = matched.slice(offset, offset + safeLimit);
  }

  const [summary, productMap] = await Promise.all([
    getEnquirySummaryCounts(tablesDB),
    resolveProductsMap(
      tablesDB,
      pagedRows.map((r) => r.productId)
    ),
  ]);

  const enquiries = pagedRows.map((row) =>
    mapEnquiryRow(row, productMap.get(row.productId) || null)
  );

  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  return {
    summary,
    enquiries,
    pagination: {
      page: Math.min(safePage, totalPages),
      limit: safeLimit,
      total,
      totalPages,
      ...(term ? { searchTruncated, scannedLimit: MAX_SEARCH_SCAN } : {}),
    },
  };
}

export async function getAdminEnquiry(id) {
  const { tablesDB } = getAppwriteServer();
  const row = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.enquiriesTableId,
    rowId: id,
  });

  const productMap = await resolveProductsMap(tablesDB, [row.productId]);
  return mapEnquiryRow(row, productMap.get(row.productId) || null);
}

export async function updateAdminEnquiryStatus(id, status) {
  if (!ENQUIRY_STATUSES.includes(status)) {
    throw new Error(
      `Invalid status. Allowed: ${ENQUIRY_STATUSES.join(", ")}.`
    );
  }

  const { tablesDB } = getAppwriteServer();
  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.enquiriesTableId,
    rowId: id,
    data: { status },
  });

  const productMap = await resolveProductsMap(tablesDB, [updated.productId]);
  return mapEnquiryRow(updated, productMap.get(updated.productId) || null);
}

