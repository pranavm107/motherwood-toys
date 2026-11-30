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
import {
  APPWRITE_READ_TIMEOUTS,
  logAppwriteReadEvent,
  withReadTimeout,
} from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";
import {
  MAX_ACTIVE_BATCHES_PER_WORKSHOP,
  WORKSHOP_IMAGE_TYPES,
  calculateRegistrationPricingAndSeats,
  computeDeterministicRegistrationId,
  computeRegistrationAvailability,
  computeRequestFingerprint,
  computeWorkshopLifecycleStatus,
  isMatchingIdempotentRegistration,
  isValidAppwriteId,
  isWorkshopPast,
  validateBatchPayload,
  validateCustomerInfo,
  validateParticipantsAndBatchRules,
  validatePricingOptionPayload,
  validateWorkshopPayload,
} from "./workshopValidation.js";

export const REGISTRATION_STATUSES = [
  "CONFIRMED",
  "PENDING",
  "ATTENDED",
  "CANCELLED",
];

/**
 * Capacity-consuming statuses: CONFIRMED, PENDING, ATTENDED.
 * CANCELLED restores seats and does not consume capacity.
 */
export function isCapacityConsumingStatus(status) {
  return status !== "CANCELLED";
}

function buildWorkshopPayload(input, { partial = false, existing = null } = {}) {
  return validateWorkshopPayload(input, { partial, existing });
}

export function mapWorkshopRow(
  row,
  seatsBooked = 0,
  registrationCount = 0,
  { batches = null, pricingOptions = null, images = null } = {}
) {
  const capacity = Number(row.capacity ?? 0);
  const seatsRemaining = Math.max(0, capacity - seatsBooked);
  const past = isWorkshopPast(row.eventDate);
  const activeImages = Array.isArray(images)
    ? images.filter((img) => img.cleanupStatus !== "pending_delete")
    : [];
  const primaryImage =
    activeImages.find((img) => img.imageType === "featured" && img.isPrimary) ||
    activeImages.find((img) => img.imageType === "featured") ||
    activeImages.find((img) => img.imageType === "poster") ||
    null;
  const effectiveImageFileId = primaryImage?.fileId || row.imageFileId || null;
  const lifecycleStatus = computeWorkshopLifecycleStatus(row, batches || []);
  const registrationAvailability = computeRegistrationAvailability(
    row,
    batches || []
  );

  return {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    title: row.title || "",
    slug: row.slug || "",
    shortDescription: row.shortDescription || null,
    description: row.description || "",
    category: row.category || null,
    location: row.location || "",
    venueName: row.venueName || null,
    fullAddress: row.fullAddress || null,
    city: row.city || null,
    state: row.state || null,
    googleMapsUrl: row.googleMapsUrl || null,
    venueContactPerson: row.venueContactPerson || null,
    eventDate: row.eventDate || "",
    startTime: row.startTime || "",
    endTime: row.endTime || "",
    registrationOpenAt: row.registrationOpenAt || null,
    registrationCloseAt: row.registrationCloseAt || null,
    price: Number(row.price ?? 0),
    capacity,
    isPublished: Boolean(row.published),
    status: row.status || (row.published ? "upcoming" : "draft"),
    lifecycleStatus,
    registrationAvailability,
    isFeatured: Boolean(row.isFeatured),
    showRegistrationButton: row.showRegistrationButton !== false,
    displayOnHomepage: Boolean(row.displayOnHomepage),
    activitiesIncluded: row.activitiesIncluded || null,
    toolsAndMaterials: row.toolsAndMaterials || null,
    takeHomeProject: row.takeHomeProject || null,
    safetyInformation: row.safetyInformation || null,
    refreshmentsIncluded: row.refreshmentsIncluded || null,
    parentInstructions: row.parentInstructions || null,
    itemsToBring: row.itemsToBring || null,
    imageFileId: effectiveImageFileId,
    imageUrl: effectiveImageFileId ? getPublicMediaUrl(effectiveImageFileId) : null,
    seatsBooked,
    seatsRemaining,
    registrationCount,
    isFull:
      Array.isArray(batches) && batches.length > 0
        ? registrationAvailability === "Fully Booked"
        : capacity > 0 && seatsRemaining === 0,
    isPast: past,
    ...(Array.isArray(batches) ? { batches } : {}),
    ...(Array.isArray(pricingOptions) ? { pricingOptions } : {}),
    ...(Array.isArray(images) ? { images: activeImages } : {}),
  };
}

export async function getWorkshopSeatStats(tablesDB, workshopIds) {
  const uniqueIds = [...new Set((workshopIds || []).filter(Boolean))];
  const map = new Map();
  if (!uniqueIds.length) return map;

  const idSet = new Set(uniqueIds);
  const seenRowIds = new Set();
  const CHUNK_SIZE = 100;
  const PAGE_LIMIT = 100;
  const MAX_PAGES = 20;

  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const idChunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      let cursor = null;

      for (let page = 0; page < MAX_PAGES; page++) {
        const queries = [
          Query.equal("workshopId", idChunk),
          Query.limit(PAGE_LIMIT),
        ];
        if (cursor) {
          queries.push(Query.cursorAfter(cursor));
        }

        const res = await withReadTimeout(
          () =>
            tablesDB.listRows({
              databaseId: appwriteConfig.databaseId,
              tableId: appwriteConfig.workshopRegistrationsTableId,
              queries: [
                ...queries,
                Query.select([
                  "$id",
                  "workshopId",
                  "status",
                  "seatsConsumed",
                  "numberOfParticipants",
                  "totalParticipants",
                ]),
              ],
              total: false,
            }),
          {
            timeoutMs: 5000,
            operation: "getWorkshopSeatStats",
          }
        );

        const rows = res.rows || [];
        for (const reg of rows) {
          if (reg.$id && seenRowIds.has(reg.$id)) continue;
          if (reg.$id) seenRowIds.add(reg.$id);

          const wid = reg.workshopId;
          if (!wid || !idSet.has(wid)) continue;
          if (!map.has(wid)) {
            map.set(wid, {
              seatsBooked: 0,
              totalParticipants: 0,
              registrationCount: 0,
            });
          }
          const entry = map.get(wid);
          entry.registrationCount += 1;
          if (reg.status !== "CANCELLED") {
            entry.seatsBooked += Number(
              reg.seatsConsumed ?? reg.numberOfParticipants ?? 1
            );
            entry.totalParticipants += Number(
              reg.totalParticipants ?? reg.numberOfParticipants ?? 1
            );
          }
        }

        if (rows.length < PAGE_LIMIT) break;
        cursor = rows[rows.length - 1].$id;
      }
    }
  } catch (error) {
    logAppwriteReadEvent({
      operation: "getWorkshopSeatStats",
      outcome: "degraded",
      category: "read_error",
      error,
    });
    // Return empty/partial stats map
  }
  return map;
}

async function listAllWorkshopRowsCursor(
  tablesDB,
  { tableId, baseQueries = [], operation = "workshops.listRows", maxPages = 20 }
) {
  const rows = [];
  let cursor = null;

  for (let page = 0; page < maxPages; page++) {
    const queries = [...baseQueries, Query.limit(100)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }

    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId,
          queries,
          total: false,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation,
      }
    );

    const batch = res.rows || [];
    rows.push(...batch);
    if (batch.length < 100) break;
    cursor = batch[batch.length - 1].$id;
  }

  return rows;
}

export async function listAdminWorkshops({
  search = "",
  status = "ALL",
  category = "ALL",
  timeframe = "ALL",
  page = 1,
  limit = 10,
  tablesDBOverride = null,
} = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const safePage = clampPage(page, 1);

  const [workshopsOutcome, regTotalOutcome, batchesOutcome] =
    await Promise.allSettled([
      listAllWorkshopRowsCursor(tablesDB, {
        tableId: appwriteConfig.workshopsTableId,
        baseQueries: [Query.orderDesc("eventDate"), Query.orderDesc("$id")],
        operation: "listAdminWorkshops.listRows",
      }),
      withReadTimeout(
        () =>
          tablesDB.listRows({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopRegistrationsTableId,
            queries: [Query.limit(1), Query.select(["$id"])],
            total: true,
          }),
        {
          timeoutMs: 5000,
          operation: "listAdminWorkshops.regTotal",
        }
      ),
      listAllWorkshopRowsCursor(tablesDB, {
        tableId: appwriteConfig.workshopBatchesTableId,
        baseQueries: [Query.orderAsc("sortOrder")],
        operation: "listAdminWorkshops.listBatches",
      }),
    ]);

  if (workshopsOutcome.status === "rejected") {
    throw workshopsOutcome.reason;
  }

  const allRows = workshopsOutcome.value;
  const regTotalDegraded = regTotalOutcome.status === "rejected";
  const regTotalRes =
    regTotalOutcome.status === "fulfilled" ? regTotalOutcome.value : null;
  const allBatches =
    batchesOutcome.status === "fulfilled" ? batchesOutcome.value : [];

  const batchesByWorkshop = new Map();
  for (const b of allBatches) {
    if (!b.workshopId) continue;
    if (!batchesByWorkshop.has(b.workshopId)) {
      batchesByWorkshop.set(b.workshopId, []);
    }
    batchesByWorkshop.get(b.workshopId).push(b);
  }

  const totalWorkshops = allRows.length;
  const publishedWorkshops = allRows.filter((r) => Boolean(r.published)).length;
  const draftWorkshops = Math.max(0, totalWorkshops - publishedWorkshops);
  const upcomingWorkshops = allRows.filter(
    (r) =>
      computeWorkshopLifecycleStatus(r, batchesByWorkshop.get(r.$id) || []) ===
      "Upcoming"
  ).length;
  const openRegistrations = allRows.filter(
    (r) =>
      computeRegistrationAvailability(
        r,
        batchesByWorkshop.get(r.$id) || []
      ) === "Open"
  ).length;
  const fullyBookedWorkshops = allRows.filter(
    (r) =>
      computeRegistrationAvailability(
        r,
        batchesByWorkshop.get(r.$id) || []
      ) === "Fully Booked"
  ).length;
  const totalRegistrations = regTotalDegraded ? null : regTotalRes?.total || 0;

  let filtered = allRows;
  if (status === "published") {
    filtered = filtered.filter((r) => Boolean(r.published));
  } else if (status === "draft") {
    filtered = filtered.filter((r) => !r.published);
  } else if (["upcoming", "completed", "cancelled"].includes(status)) {
    filtered = filtered.filter(
      (r) =>
        computeWorkshopLifecycleStatus(
          r,
          batchesByWorkshop.get(r.$id) || []
        ).toLowerCase() === status
    );
  }

  if (category && category !== "ALL") {
    filtered = filtered.filter(
      (r) => String(r.category || "").toLowerCase() === category.toLowerCase()
    );
  }

  if (timeframe === "upcoming") {
    filtered = filtered.filter((r) => !isWorkshopPast(r.eventDate));
  } else if (timeframe === "past") {
    filtered = filtered.filter((r) => isWorkshopPast(r.eventDate));
  }

  const term = normalizeSearchTerm(search);
  if (term) {
    filtered = filtered.filter(
      (r) =>
        String(r.title || "").toLowerCase().includes(term) ||
        String(r.slug || "").toLowerCase().includes(term) ||
        String(r.location || "").toLowerCase().includes(term) ||
        String(r.category || "").toLowerCase().includes(term) ||
        String(r.description || "").toLowerCase().includes(term)
    );
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const clampedPage = Math.min(safePage, totalPages);
  const offset = (clampedPage - 1) * safeLimit;
  const pagedRows = filtered.slice(offset, offset + safeLimit);

  const statsMap = await getWorkshopSeatStats(
    tablesDB,
    pagedRows.map((r) => r.$id)
  );

  const workshops = pagedRows.map((row) => {
    const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
    const wsBatches = batchesByWorkshop.get(row.$id) || [];
    return {
      ...mapWorkshopRow(row, s.seatsBooked, s.registrationCount, {
        batches: wsBatches,
      }),
      batchCount: wsBatches.length,
    };
  });

  return {
    summary: {
      totalWorkshops,
      publishedWorkshops,
      draftWorkshops,
      upcomingWorkshops,
      openRegistrations,
      fullyBookedWorkshops,
      totalRegistrations,
    },
    workshops,
    pagination: {
      page: clampedPage,
      limit: safeLimit,
      total,
      totalPages,
    },
  };
}

export async function getAdminWorkshop(id) {
  const { tablesDB } = getAppwriteServer();
  const row = await withReadTimeout(
    () =>
      tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopsTableId,
        rowId: id,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "getAdminWorkshop.getRow",
    }
  );
  const [statsMap, batches, pricingOptions, images] = await Promise.all([
    getWorkshopSeatStats(tablesDB, [row.$id]),
    listWorkshopBatches(row.$id, { tablesDBOverride: tablesDB }).catch(() => []),
    listWorkshopPricingOptions(row.$id, { tablesDBOverride: tablesDB }).catch(() => []),
    listWorkshopImages(row.$id, { tablesDBOverride: tablesDB }).catch(() => []),
  ]);
  const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
  return mapWorkshopRow(row, s.seatsBooked, s.registrationCount, {
    batches,
    pricingOptions,
    images,
  });
}

export async function createAdminWorkshop(input, { tablesDBOverride = null } = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const data = buildWorkshopPayload(input, { partial: false });

  try {
    const created = await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: ID.unique(),
      data,
    });
    return mapWorkshopRow(created, 0, 0);
  } catch (error) {
    if (error?.code === 409) {
      const err = new Error("A workshop with this slug already exists.");
      err.statusCode = 409;
      err.code = 409;
      throw err;
    }
    throw error;
  }
}

export async function updateAdminWorkshop(
  id,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: id,
  });

  const data = buildWorkshopPayload(input, { partial: true, existing });
  if (Object.keys(data).length === 0) {
    return getAdminWorkshop(id);
  }

  try {
    const updated = await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: id,
      data,
    });

    const statsMap = await getWorkshopSeatStats(tablesDB, [updated.$id]);
    const s = statsMap.get(updated.$id) || { seatsBooked: 0, registrationCount: 0 };
    return mapWorkshopRow(updated, s.seatsBooked, s.registrationCount);
  } catch (error) {
    if (error?.code === 409) {
      const err = new Error("A workshop with this slug already exists.");
      err.statusCode = 409;
      err.code = 409;
      throw err;
    }
    throw error;
  }
}

export async function uploadWorkshopCoverImage(id, file) {
  const { tablesDB } = getAppwriteServer();
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: id,
  });

  const uploaded = await uploadMediaFile({
    file,
    category: "workshop",
    customName: `workshop-${existing.slug || id}`,
  });

  try {
    const updated = await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: id,
      data: { imageFileId: uploaded.fileId },
    });

    if (existing.imageFileId && existing.imageFileId !== uploaded.fileId) {
      await deleteMediaFile(existing.imageFileId).catch(() => {});
    }

    const statsMap = await getWorkshopSeatStats(tablesDB, [updated.$id]);
    const s = statsMap.get(updated.$id) || { seatsBooked: 0, registrationCount: 0 };
    return mapWorkshopRow(updated, s.seatsBooked, s.registrationCount);
  } catch (error) {
    await deleteMediaFile(uploaded.fileId).catch(() => {});
    throw error;
  }
}

async function listAllRegistrationIdsForWorkshop(tablesDB, workshopId) {
  const ids = [];
  let cursor = null;

  while (true) {
    const queries = [Query.equal("workshopId", workshopId), Query.limit(100)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }

    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopRegistrationsTableId,
      queries,
      total: false,
    });

    const batch = res.rows || [];
    for (const row of batch) {
      if (row?.$id) ids.push(row.$id);
    }

    if (batch.length < 100) break;
    cursor = batch[batch.length - 1].$id;
  }

  return ids;
}

async function listChildRowIdsForWorkshop(tablesDB, tableId, workshopId) {
  const rows = [];
  let cursor = null;

  while (true) {
    const queries = [Query.equal("workshopId", workshopId), Query.limit(100)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }

    let res;
    try {
      res = await tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId,
        queries,
        total: false,
      });
    } catch (error) {
      if (error?.code === 404) return [];
      throw error;
    }

    const batch = res?.rows || [];
    rows.push(...batch);
    if (batch.length < 100) break;
    cursor = batch[batch.length - 1].$id;
  }

  return rows;
}

export async function deleteAdminWorkshop(
  id,
  { tablesDBOverride = null, deleteMediaFileOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  let existing = null;
  try {
    existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: id,
    });
  } catch (error) {
    if (error?.code !== 404) {
      throw error;
    }
  }

  if (!existing) {
    const remainingIds = await listAllRegistrationIdsForWorkshop(tablesDB, id);
    if (remainingIds.length === 0) {
      const notFoundErr = new Error("Workshop not found.");
      notFoundErr.code = 404;
      throw notFoundErr;
    }
  } else {
    // 1. Delete the workshop row first so any failure leaves registrations and
    //    the storage image completely intact.
    await tablesDB.deleteRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: id,
    });
  }

  // 2. Cursor-paginate and delete all associated registrations (no 200-row cap).
  let registrationIds;
  try {
    registrationIds = await listAllRegistrationIdsForWorkshop(tablesDB, id);
  } catch (error) {
    logger.warn("workshop.delete.registrations_list_failed", {
      service: "appwrite",
      operation: "deleteAdminWorkshop",
      outcome: "partial_failure",
      ...sanitizeError(error, { fallbackCategory: "upstream_error" }),
    });
    const err = new Error(
      "Workshop deleted, but registration cleanup could not be listed. Retry deletion to complete cleanup."
    );
    err.code = "WORKSHOP_CLEANUP_INCOMPLETE";
    throw err;
  }

  let deletedRegistrations = 0;
  let failedRegistrations = 0;
  let lastRegError = null;

  for (const regId of registrationIds) {
    try {
      await tablesDB.deleteRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId: regId,
      });
      deletedRegistrations++;
    } catch (error) {
      if (error?.code === 404) {
        continue;
      }
      failedRegistrations++;
      lastRegError = error;
    }
  }

  if (failedRegistrations > 0) {
    logger.warn("workshop.delete.registrations_incomplete", {
      service: "appwrite",
      operation: "deleteAdminWorkshop",
      outcome: "partial_failure",
      recordCount: failedRegistrations,
      ...sanitizeError(lastRegError, { fallbackCategory: "upstream_error" }),
    });
    const err = new Error(
      `Workshop deleted, but ${failedRegistrations} registration(s) failed to clean up. Retry deletion to complete cleanup.`
    );
    err.code = "WORKSHOP_CLEANUP_INCOMPLETE";
    throw err;
  }

  // 3. Clean up batches, pricing options, and workshop_images (storage file before DB row)
  if (!tablesDBOverride) {
    const [batches, pricingOptions, images] = await Promise.all([
      listChildRowIdsForWorkshop(tablesDB, appwriteConfig.workshopBatchesTableId, id),
      listChildRowIdsForWorkshop(
        tablesDB,
        appwriteConfig.workshopPricingOptionsTableId,
        id
      ),
      listChildRowIdsForWorkshop(tablesDB, appwriteConfig.workshopImagesTableId, id),
    ]);

    for (const b of batches) {
      await tablesDB
        .deleteRow({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopBatchesTableId,
          rowId: b.$id,
        })
        .catch(() => {});
    }
    for (const p of pricingOptions) {
      await tablesDB
        .deleteRow({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopPricingOptionsTableId,
          rowId: p.$id,
        })
        .catch(() => {});
    }
    for (const img of images) {
      let fileDeleted = true;
      if (img.fileId) {
        try {
          await deleteFileFn(img.fileId);
        } catch (error) {
          if (error?.code !== 404) {
            fileDeleted = false;
            logger.warn("workshop.delete.image_storage_incomplete", {
              service: "appwrite",
              operation: "deleteAdminWorkshop",
              outcome: "partial_failure",
              ...sanitizeError(error, { fallbackCategory: "upstream_error" }),
            });
          }
        }
      }
      if (fileDeleted) {
        await tablesDB
          .deleteRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopImagesTableId,
            rowId: img.$id,
          })
          .catch(() => {});
      }
    }
  }

  // 4. Delete the legacy storage image only after all DB records are removed.
  if (existing?.imageFileId) {
    try {
      await deleteFileFn(existing.imageFileId);
    } catch (error) {
      if (error?.code !== 404) {
        logger.warn("workshop.delete.storage_incomplete", {
          service: "appwrite",
          operation: "deleteAdminWorkshop",
          outcome: "partial_failure",
          ...sanitizeError(error, { fallbackCategory: "upstream_error" }),
        });
        const err = new Error(
          "Workshop and registrations deleted, but associated image cleanup failed."
        );
        err.code = "WORKSHOP_STORAGE_CLEANUP_INCOMPLETE";
        throw err;
      }
    }
  }

  return {
    deleted: true,
    id,
    deletedRegistrations,
  };
}

export async function listPublicWorkshops({ throwOnError = false } = {}) {
  try {
    const { tablesDB } = getAppwriteServer();
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      queries: [
        Query.equal("published", true),
        Query.orderAsc("eventDate"),
        Query.limit(100),
      ],
      total: false,
    });

    const rows = (res.rows || []).filter(
      (r) => String(r.status || "").toLowerCase() !== "cancelled"
    );
    const statsMap = await getWorkshopSeatStats(
      tablesDB,
      rows.map((r) => r.$id)
    );

    return rows.map((row) => {
      const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
      return mapWorkshopRow(row, s.seatsBooked, s.registrationCount);
    });
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

export async function getPublicWorkshopBySlug(slug, { throwOnError = false } = {}) {
  try {
    const { tablesDB } = getAppwriteServer();
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      queries: [
        Query.equal("slug", String(slug || "")),
        Query.equal("published", true),
        Query.limit(1),
      ],
      total: false,
    });
    const row = res.rows?.[0];
    if (!row || String(row.status || "").toLowerCase() === "cancelled") {
      return null;
    }

    const [statsMap, batches, pricingOptions, images] = await Promise.all([
      getWorkshopSeatStats(tablesDB, [row.$id]),
      listWorkshopBatches(row.$id, { activeOnly: true, tablesDBOverride: tablesDB }).catch(() => []),
      listWorkshopPricingOptions(row.$id, { activeOnly: true, tablesDBOverride: tablesDB }).catch(() => []),
      listWorkshopImages(row.$id, { tablesDBOverride: tablesDB }).catch(() => []),
    ]);

    const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
    return mapWorkshopRow(row, s.seatsBooked, s.registrationCount, {
      batches,
      pricingOptions,
      images,
    });
  } catch (error) {
    if (throwOnError) throw error;
    return null;
  }
}

function mapPublicRegistrationSummary(row, { idempotentReplay = false } = {}) {
  return {
    id: row.$id,
    workshopId: row.workshopId,
    batchId: row.batchId || null,
    status: row.status,
    numberOfParticipants: Number(
      row.seatsConsumed ?? row.numberOfParticipants ?? 1
    ),
    childCount: row.childCount ?? null,
    adultCount: row.adultCount ?? null,
    totalParticipants: row.totalParticipants ?? null,
    seatsConsumed: row.seatsConsumed ?? row.numberOfParticipants ?? 1,
    pricingOptionId: row.pricingOptionId || null,
    pricingTypeSnapshot: row.pricingTypeSnapshot || null,
    pricingLabel: row.pricingLabel || null,
    baseAmountSnapshot: row.baseAmountSnapshot ?? null,
    discountAmountSnapshot: row.discountAmountSnapshot ?? null,
    finalAmountSnapshot: row.finalAmountSnapshot ?? null,
    currency: row.currency || "INR",
    ...(idempotentReplay ? { idempotentReplay: true } : {}),
  };
}

export async function createPublicWorkshopRegistration({
  workshopId,
  batchId = null,
  pricingOptionId = null,
  quantity = 1,
  children = null,
  childName = "",
  childAge = null,
  customerName,
  phone,
  email = "",
  numberOfParticipants = 1,
  message = "",
  idempotencyKey = "",
  tablesDBOverride = null,
}) {
  const { name, cleanPhone, phoneDigits, cleanEmail } = validateCustomerInfo({
    customerName,
    phone,
    email,
  });

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  // 1. Verify workshop exists and is open for registration
  const workshop = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: workshopId,
  });

  if (!workshop.published || String(workshop.status || "").toLowerCase() === "cancelled") {
    const err = new Error("This workshop is not currently open for registration.");
    err.statusCode = 404;
    throw err;
  }

  if (workshop.showRegistrationButton === false) {
    const err = new Error("Registrations are currently closed for this workshop.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  if (workshop.registrationOpenAt && now < new Date(workshop.registrationOpenAt)) {
    const err = new Error("Registrations have not opened yet for this workshop.");
    err.statusCode = 400;
    throw err;
  }
  if (workshop.registrationCloseAt && now > new Date(workshop.registrationCloseAt)) {
    const err = new Error("Registrations are closed for this workshop.");
    err.statusCode = 400;
    throw err;
  }

  const cleanBatchId = batchId ? String(batchId).trim() : null;
  const cleanPricingId = pricingOptionId ? String(pricingOptionId).trim() : null;
  const cleanIdem = String(idempotencyKey || "").trim();
  const cleanMessage = String(message || "").trim().slice(0, 1000) || null;

  // Check if workshop has batches configured when caller omitted batchId
  let workshopBatches = [];
  if (!cleanBatchId) {
    try {
      workshopBatches = await listAllWorkshopRowsCursor(tablesDB, {
        tableId: appwriteConfig.workshopBatchesTableId,
        baseQueries: [Query.equal("workshopId", workshopId)],
        operation: "createPublicWorkshopRegistration.checkBatches",
      });
    } catch (error) {
      if (error?.code !== 404) throw error;
    }
    if (workshopBatches.length > 0) {
      const err = new Error("Please select a workshop batch to register.");
      err.statusCode = 400;
      throw err;
    }
  }

  // ============================================================================
  // PATH A: Multi-Batch + Pricing Registration Flow (W1.4)
  // ============================================================================
  if (cleanBatchId) {
    if (!isValidAppwriteId(cleanBatchId)) {
      const err = new Error("Invalid batch ID.");
      err.statusCode = 400;
      throw err;
    }
    if (!cleanPricingId || !isValidAppwriteId(cleanPricingId)) {
      const err = new Error("A valid pricing option is required.");
      err.statusCode = 400;
      throw err;
    }

    const [batch, pricingOption] = await Promise.all([
      tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopBatchesTableId,
        rowId: cleanBatchId,
      }),
      tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopPricingOptionsTableId,
        rowId: cleanPricingId,
      }),
    ]);

    if (batch.workshopId !== workshopId) {
      const err = new Error("Selected batch does not belong to this workshop.");
      err.statusCode = 400;
      throw err;
    }
    if (batch.isActive === false) {
      const err = new Error("This batch is currently closed for registration.");
      err.statusCode = 400;
      throw err;
    }
    if (isWorkshopPast(batch.eventDate || workshop.eventDate, now)) {
      const err = new Error("Registrations are closed because this batch date has passed.");
      err.statusCode = 400;
      throw err;
    }

    if (pricingOption.workshopId !== workshopId) {
      const err = new Error("Selected pricing option does not belong to this workshop.");
      err.statusCode = 400;
      throw err;
    }
    if (pricingOption.isActive === false) {
      const err = new Error("Selected pricing option is no longer available.");
      err.statusCode = 400;
      throw err;
    }
    if (pricingOption.batchId && pricingOption.batchId !== batch.$id) {
      const err = new Error("Selected pricing option is not valid for this batch.");
      err.statusCode = 400;
      throw err;
    }

    const calc = calculateRegistrationPricingAndSeats({
      pricingOption,
      quantity,
      now,
    });
    const participantData = validateParticipantsAndBatchRules({
      batch,
      childCount: calc.childCount,
      adultCount: calc.adultCount,
      children,
      childName,
      childAge,
    });

    const rowId =
      computeDeterministicRegistrationId(workshopId, batch.$id, cleanIdem) ||
      ID.unique();
    const requestFingerprint = computeRequestFingerprint({
      workshopId,
      batchId: batch.$id,
      pricingOptionId: pricingOption.$id,
      quantity: calc.quantity,
      childCount: calc.childCount,
      adultCount: calc.adultCount,
      seatsConsumed: calc.seatsConsumed,
      participants: participantData.participants,
      customerName: name,
      phoneDigits,
      email: cleanEmail,
    });

    if (cleanIdem) {
      try {
        const existingByIdem = await tablesDB.getRow({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopRegistrationsTableId,
          rowId,
        });
        if (
          isMatchingIdempotentRegistration(existingByIdem, {
            requestFingerprint,
            workshopId,
            batchId: batch.$id,
            seatsConsumed: calc.seatsConsumed,
            phoneDigits,
          })
        ) {
          return mapPublicRegistrationSummary(existingByIdem, {
            idempotentReplay: true,
          });
        }
        const conflictErr = new Error(
          "Idempotency key already used with different registration details."
        );
        conflictErr.statusCode = 409;
        throw conflictErr;
      } catch (err) {
        if (err?.statusCode === 409) throw err;
        // 404 -> proceed
      }
    }

    const batchCapacity = Number(batch.capacity || 0);
    const tx = await tablesDB.createTransaction({});
    try {
      await tablesDB.incrementRowColumn({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopBatchesTableId,
        rowId: batch.$id,
        column: "seatsBooked",
        value: calc.seatsConsumed,
        max: batchCapacity,
        transactionId: tx.$id,
      });

      const created = await tablesDB.createRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId,
        data: {
          workshopId,
          batchId: batch.$id,
          customerName: name,
          phone: cleanPhone,
          email: cleanEmail || null,
          numberOfParticipants: calc.seatsConsumed,
          childCount: calc.childCount,
          adultCount: calc.adultCount,
          totalParticipants: calc.totalParticipants,
          seatsConsumed: calc.seatsConsumed,
          pricingOptionId: calc.pricingOptionId,
          pricingTypeSnapshot: calc.pricingTypeSnapshot,
          pricingLabel: calc.pricingLabel,
          baseAmountSnapshot: calc.baseAmountSnapshot,
          discountAmountSnapshot: calc.discountAmountSnapshot,
          finalAmountSnapshot: calc.finalAmountSnapshot,
          currency: calc.currency,
          childName: participantData.childName,
          childAge: participantData.childAge,
          participantsSnapshot: participantData.participantsSnapshot,
          requestFingerprint,
          message: cleanMessage,
          status: "CONFIRMED",
        },
        transactionId: tx.$id,
      });

      await tablesDB.updateTransaction({
        transactionId: tx.$id,
        commit: true,
      });

      return mapPublicRegistrationSummary(created);
    } catch (error) {
      await tablesDB
        .updateTransaction({ transactionId: tx.$id, rollback: true })
        .catch(() => {});

      if (error?.code === 409 && cleanIdem) {
        try {
          const existingByIdem = await tablesDB.getRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopRegistrationsTableId,
            rowId,
          });
          if (
            isMatchingIdempotentRegistration(existingByIdem, {
              requestFingerprint,
              workshopId,
              batchId: batch.$id,
              seatsConsumed: calc.seatsConsumed,
              phoneDigits,
            })
          ) {
            return mapPublicRegistrationSummary(existingByIdem, {
              idempotentReplay: true,
            });
          }
          const conflictErr = new Error(
            "Idempotency key already used with different registration details."
          );
          conflictErr.statusCode = 409;
          throw conflictErr;
        } catch (lookupErr) {
          if (lookupErr?.statusCode === 409) throw lookupErr;
        }
      }

      const msg = String(error?.message || "").toLowerCase();
      if (msg.includes("max") || msg.includes("limit") || error?.code === 400) {
        const err = new Error("Not enough seats remaining for this batch.");
        err.statusCode = 409;
        throw err;
      }
      if (error?.code === 409) {
        const err = new Error("Duplicate registration request.");
        err.statusCode = 409;
        throw err;
      }
      throw error;
    }
  }

  // ============================================================================
  // PATH B: Legacy Batchless Registration Flow (Backward Compatibility)
  // ============================================================================
  const participants = Math.round(Number(numberOfParticipants));
  if (!Number.isFinite(participants) || participants < 1 || participants > 20) {
    throw new Error("Number of participants must be between 1 and 20.");
  }

  if (isWorkshopPast(workshop.eventDate, now)) {
    const err = new Error(
      "Registrations are closed because this workshop date has passed."
    );
    err.statusCode = 400;
    throw err;
  }

  const rowId =
    computeDeterministicRegistrationId(workshopId, null, cleanIdem) || ID.unique();
  const requestFingerprint = computeRequestFingerprint({
    workshopId,
    batchId: "",
    pricingOptionId: "",
    quantity: 1,
    childCount: participants,
    adultCount: 0,
    seatsConsumed: participants,
    participants: [],
    customerName: name,
    phoneDigits,
    email: cleanEmail,
  });

  if (cleanIdem) {
    try {
      const existingByIdem = await tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId,
      });
      if (
        isMatchingIdempotentRegistration(existingByIdem, {
          requestFingerprint,
          workshopId,
          batchId: null,
          seatsConsumed: participants,
          phoneDigits,
        })
      ) {
        return mapPublicRegistrationSummary(existingByIdem, {
          idempotentReplay: true,
        });
      }
      const conflictErr = new Error(
        "Idempotency key already used with different registration details."
      );
      conflictErr.statusCode = 409;
      throw conflictErr;
    } catch (err) {
      if (err?.statusCode === 409) throw err;
    }
  }

  const capacity = Number(workshop.capacity || 0);
  const hasAtomicSeatsColumn = "seatsBooked" in workshop;

  if (hasAtomicSeatsColumn) {
    const tx = await tablesDB.createTransaction({});
    try {
      await tablesDB.incrementRowColumn({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopsTableId,
        rowId: workshopId,
        column: "seatsBooked",
        value: participants,
        max: capacity,
        transactionId: tx.$id,
      });

      const created = await tablesDB.createRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId,
        data: {
          workshopId,
          customerName: name,
          phone: cleanPhone,
          numberOfParticipants: participants,
          seatsConsumed: participants,
          totalParticipants: participants,
          requestFingerprint,
          status: "CONFIRMED",
          email: cleanEmail || null,
          message: cleanMessage,
        },
        transactionId: tx.$id,
      });

      await tablesDB.updateTransaction({
        transactionId: tx.$id,
        commit: true,
      });

      return mapPublicRegistrationSummary(created);
    } catch (error) {
      await tablesDB
        .updateTransaction({ transactionId: tx.$id, rollback: true })
        .catch(() => {});

      const msg = String(error?.message || "").toLowerCase();
      if (msg.includes("max") || msg.includes("limit") || error?.code === 400) {
        const err = new Error("Not enough seats remaining for this workshop.");
        err.statusCode = 409;
        throw err;
      }
      if (error?.code === 409) {
        const err = new Error("Duplicate registration request.");
        err.statusCode = 409;
        throw err;
      }
      throw error;
    }
  }

  // Fallback Path 2B (if seatsBooked column is absent in mock/legacy environments)
  const existingRegs = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopRegistrationsTableId,
    baseQueries: [Query.equal("workshopId", workshopId), Query.orderAsc("$id")],
    operation: "createPublicWorkshopRegistration.existingRegs",
  });

  const activeRegs = existingRegs.filter((r) =>
    isCapacityConsumingStatus(r.status)
  );

  const seatsBooked = activeRegs.reduce(
    (sum, r) => sum + Number(r.seatsConsumed ?? r.numberOfParticipants ?? 1),
    0
  );

  if (seatsBooked + participants > capacity) {
    const remaining = Math.max(0, capacity - seatsBooked);
    const err = new Error(
      remaining === 0
        ? "This workshop is currently full."
        : `Only ${remaining} seat(s) remaining for this workshop.`
    );
    err.statusCode = 409;
    throw err;
  }

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopRegistrationsTableId,
    rowId,
    data: {
      workshopId,
      customerName: name,
      phone: cleanPhone,
      numberOfParticipants: participants,
      status: "CONFIRMED",
      email: cleanEmail || null,
      message: cleanMessage,
    },
  });

  const verifyRegs = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopRegistrationsTableId,
    baseQueries: [Query.equal("workshopId", workshopId), Query.orderAsc("$id")],
    operation: "createPublicWorkshopRegistration.verifyRegs",
  });

  const orderedActive = verifyRegs
    .filter((r) => isCapacityConsumingStatus(r.status))
    .sort((a, b) => {
      const timeDiff = String(a.$createdAt || "").localeCompare(String(b.$createdAt || ""));
      return timeDiff !== 0 ? timeDiff : String(a.$id || "").localeCompare(String(b.$id || ""));
    });

  let cumulative = 0;
  let exceedsCapacityForCreated = false;
  for (const reg of orderedActive) {
    cumulative += Number(reg.seatsConsumed ?? reg.numberOfParticipants ?? 1);
    if (reg.$id === created.$id) {
      exceedsCapacityForCreated = cumulative > capacity;
      break;
    }
  }

  if (exceedsCapacityForCreated) {
    await tablesDB
      .deleteRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId: created.$id,
      })
      .catch(() => {});
    const err = new Error("This workshop just reached full capacity.");
    err.statusCode = 409;
    throw err;
  }

  return mapPublicRegistrationSummary(created);
}

export async function listAdminWorkshopRegistrations(
  workshopId,
  {
    batchId = "",
    search = "",
    status = "ALL",
    cursor = "",
    limit = null,
    tablesDBOverride = null,
  } = {}
) {
  if (cursor && !isValidStorageId(cursor)) {
    const err = new Error("Invalid pagination cursor.");
    err.statusCode = 400;
    throw err;
  }

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  const baseQueries = [
    Query.equal("workshopId", workshopId),
    Query.orderDesc("$createdAt"),
    Query.orderDesc("$id"),
  ];

  if (batchId && isValidAppwriteId(batchId)) {
    baseQueries.push(Query.equal("batchId", batchId));
  }

  if (status && status !== "ALL" && REGISTRATION_STATUSES.includes(status)) {
    baseQueries.push(Query.equal("status", status));
  }

  let rows;
  let nextCursor = null;
  let hasMore = false;

  if (limit !== null && limit !== undefined) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const queries = [...baseQueries, Query.limit(safeLimit)];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }

    const res = await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopRegistrationsTableId,
          queries,
          total: false,
        }),
      {
        timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
        operation: "listAdminWorkshopRegistrations.listRows",
      }
    );

    rows = res.rows || [];
    if (rows.length === safeLimit) {
      nextCursor = rows[rows.length - 1].$id;
      hasMore = true;
    }
  } else {
    rows = await listAllWorkshopRowsCursor(tablesDB, {
      tableId: appwriteConfig.workshopRegistrationsTableId,
      baseQueries,
      operation: "listAdminWorkshopRegistrations.listRows",
    });
  }

  const term = normalizeSearchTerm(search);
  if (term) {
    rows = rows.filter(
      (r) =>
        String(r.customerName || "").toLowerCase().includes(term) ||
        String(r.phone || "").toLowerCase().includes(term)
    );
  }

  let activeRegistrations = 0;
  let totalParticipants = 0;
  let physicalSeatsBooked = 0;
  for (const r of rows) {
    if (isCapacityConsumingStatus(r.status)) {
      activeRegistrations += 1;
      totalParticipants += Number(
        r.totalParticipants ?? r.numberOfParticipants ?? 1
      );
      physicalSeatsBooked += Number(
        r.seatsConsumed ?? r.numberOfParticipants ?? 1
      );
    }
  }

  return {
    total: rows.length,
    summary: {
      registrationCount: activeRegistrations,
      totalParticipants,
      seatsBooked: physicalSeatsBooked,
    },
    registrations: rows,
    nextCursor,
    hasMore,
  };
}

export async function getAdminWorkshopRegistration(
  workshopId,
  registrationId,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const reg = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopRegistrationsTableId,
    rowId: registrationId,
  });
  if (reg.workshopId !== workshopId) {
    const err = new Error("Registration does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }
  return reg;
}

export async function updateAdminRegistrationStatus(
  workshopId,
  registrationId,
  status,
  { tablesDBOverride = null } = {}
) {
  if (!REGISTRATION_STATUSES.includes(status)) {
    throw new Error(
      `Invalid registration status. Allowed: ${REGISTRATION_STATUSES.join(", ")}.`
    );
  }

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const [workshop, existing] = await Promise.all([
    tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopsTableId,
      rowId: workshopId,
    }),
    tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopRegistrationsTableId,
      rowId: registrationId,
    }),
  ]);

  if (existing.workshopId !== workshopId) {
    const err = new Error("Registration does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  // Repeated identical status updates must not alter counters or fail
  if (existing.status === status) {
    return existing;
  }

  const wasConsuming = isCapacityConsumingStatus(existing.status);
  const willConsume = isCapacityConsumingStatus(status);
  const seats = Number(
    existing.seatsConsumed ?? existing.numberOfParticipants ?? 1
  );

  // Determine whether capacity counter lives on a batch or on the workshop
  const hasBatch = Boolean(existing.batchId);
  let targetTableId = appwriteConfig.workshopsTableId;
  let targetRowId = workshopId;
  let targetCapacity = Number(workshop.capacity || 0);
  let hasAtomicSeatsColumn = "seatsBooked" in workshop;

  if (hasBatch) {
    const batch = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopBatchesTableId,
      rowId: existing.batchId,
    });
    targetTableId = appwriteConfig.workshopBatchesTableId;
    targetRowId = batch.$id;
    targetCapacity = Number(batch.capacity || 0);
    hasAtomicSeatsColumn = "seatsBooked" in batch;
  }

  // If seat consumption does not change (e.g. CONFIRMED -> ATTENDED), update status only
  if (wasConsuming === willConsume || !hasAtomicSeatsColumn) {
    return tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopRegistrationsTableId,
      rowId: registrationId,
      data: { status },
    });
  }

  // Atomic transaction for seat restoration (CANCELLED) or re-reservation (CANCELLED -> CONFIRMED)
  const tx = await tablesDB.createTransaction({});
  try {
    if (wasConsuming && !willConsume) {
      await tablesDB.decrementRowColumn({
        databaseId: appwriteConfig.databaseId,
        tableId: targetTableId,
        rowId: targetRowId,
        column: "seatsBooked",
        value: seats,
        min: 0,
        transactionId: tx.$id,
      });
    } else if (!wasConsuming && willConsume) {
      await tablesDB.incrementRowColumn({
        databaseId: appwriteConfig.databaseId,
        tableId: targetTableId,
        rowId: targetRowId,
        column: "seatsBooked",
        value: seats,
        max: targetCapacity,
        transactionId: tx.$id,
      });
    }

    const updated = await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopRegistrationsTableId,
      rowId: registrationId,
      data: { status },
      transactionId: tx.$id,
    });

    await tablesDB.updateTransaction({ transactionId: tx.$id, commit: true });
    return updated;
  } catch (error) {
    await tablesDB
      .updateTransaction({ transactionId: tx.$id, rollback: true })
      .catch(() => {});

    const msg = String(error?.message || "").toLowerCase();
    if (msg.includes("max") || msg.includes("limit") || error?.code === 400) {
      const err = new Error("Not enough seats available to re-confirm registration.");
      err.statusCode = 409;
      throw err;
    }
    throw error;
  }
}

export async function cancelWorkshopRegistration(
  workshopId,
  registrationId,
  { tablesDBOverride = null } = {}
) {
  return updateAdminRegistrationStatus(workshopId, registrationId, "CANCELLED", {
    tablesDBOverride,
  });
}

export async function backfillWorkshopSeatsBooked() {
  const { tablesDB } = getAppwriteServer();
  const wsRes = await tablesDB.listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    queries: [Query.limit(100)],
    total: false,
  });

  const workshops = wsRes.rows || [];
  const statsMap = await getWorkshopSeatStats(
    tablesDB,
    workshops.map((w) => w.$id)
  );

  const results = [];
  for (const ws of workshops) {
    if (!("seatsBooked" in ws)) continue;
    const expected = statsMap.get(ws.$id)?.seatsBooked || 0;
    if (ws.seatsBooked === null || Number(ws.seatsBooked) !== expected) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopsTableId,
        rowId: ws.$id,
        data: { seatsBooked: expected },
      });
    }
    results.push({ id: ws.$id, seatsBooked: expected });
  }
  return results;
}

function escapeCsvCell(value) {
  let str = String(value ?? "");
  // Prevent CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportRegistrationsCsv(registrations, workshopTitle = "") {
  const headers = [
    "Registration ID",
    "Workshop",
    "Name",
    "Phone",
    "Email",
    "Participants",
    "Status",
    "Message",
    "Registered At",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const reg of registrations) {
    lines.push(
      [
        reg.$id,
        workshopTitle,
        reg.customerName,
        reg.phone,
        reg.email || "",
        reg.numberOfParticipants,
        reg.status,
        reg.message || "",
        reg.$createdAt,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return lines.join("\n");
}

// ============================================================================
// Batch Management (Stage C)
// ============================================================================

export async function listWorkshopBatches(
  workshopId,
  { activeOnly = false, tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const baseQueries = [
    Query.equal("workshopId", workshopId),
    Query.orderAsc("sortOrder"),
    Query.orderAsc("$createdAt"),
  ];
  if (activeOnly) {
    baseQueries.push(Query.equal("isActive", true));
  }
  return listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopBatchesTableId,
    baseQueries,
    operation: "listWorkshopBatches",
  });
}

export async function createWorkshopBatch(
  workshopId,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: workshopId,
  });

  const data = validateBatchPayload(input, { partial: false });

  if (data.isActive) {
    const activeBatches = await listWorkshopBatches(workshopId, {
      activeOnly: true,
      tablesDBOverride: tablesDB,
    });
    if (activeBatches.length >= MAX_ACTIVE_BATCHES_PER_WORKSHOP) {
      const err = new Error(
        `Maximum of ${MAX_ACTIVE_BATCHES_PER_WORKSHOP} active batches per workshop reached.`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  return tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopBatchesTableId,
    rowId: ID.unique(),
    data: { workshopId, ...data },
  });
}

export async function updateWorkshopBatch(
  workshopId,
  batchId,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopBatchesTableId,
    rowId: batchId,
  });
  if (existing.workshopId !== workshopId) {
    const err = new Error("Batch does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  const data = validateBatchPayload(input, { partial: true, existing });

  if (data.isActive === true && existing.isActive === false) {
    const activeBatches = await listWorkshopBatches(workshopId, {
      activeOnly: true,
      tablesDBOverride: tablesDB,
    });
    if (activeBatches.length >= MAX_ACTIVE_BATCHES_PER_WORKSHOP) {
      const err = new Error(
        `Maximum of ${MAX_ACTIVE_BATCHES_PER_WORKSHOP} active batches per workshop reached.`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  if (Object.keys(data).length === 0) return existing;

  return tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopBatchesTableId,
    rowId: batchId,
    data,
  });
}

export async function deleteWorkshopBatch(
  workshopId,
  batchId,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopBatchesTableId,
    rowId: batchId,
  });
  if (existing.workshopId !== workshopId) {
    const err = new Error("Batch does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  const regs = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopRegistrationsTableId,
    baseQueries: [Query.equal("batchId", batchId)],
    operation: "deleteWorkshopBatch.checkRegs",
  });
  if (regs.length > 0) {
    const err = new Error(
      "Cannot delete a batch with existing registrations. Deactivate it instead."
    );
    err.statusCode = 409;
    throw err;
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopBatchesTableId,
    rowId: batchId,
  });
  return { deleted: true, id: batchId };
}

// ============================================================================
// Pricing Options Management (Stage D)
// ============================================================================

export async function listWorkshopPricingOptions(
  workshopId,
  { activeOnly = false, batchId = "", tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const baseQueries = [
    Query.equal("workshopId", workshopId),
    Query.orderAsc("sortOrder"),
    Query.orderAsc("$createdAt"),
  ];
  if (activeOnly) {
    baseQueries.push(Query.equal("isActive", true));
  }
  const rows = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    baseQueries,
    operation: "listWorkshopPricingOptions",
  });

  if (batchId) {
    return rows.filter((p) => !p.batchId || p.batchId === batchId);
  }
  return rows;
}

export async function createWorkshopPricingOption(
  workshopId,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: workshopId,
  });

  const data = validatePricingOptionPayload(input, { partial: false });

  if (data.batchId) {
    const batch = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopBatchesTableId,
      rowId: data.batchId,
    });
    if (batch.workshopId !== workshopId) {
      const err = new Error("Pricing batchId does not belong to this workshop.");
      err.statusCode = 400;
      throw err;
    }
  }

  return tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    rowId: ID.unique(),
    data: { workshopId, ...data },
  });
}

export async function updateWorkshopPricingOption(
  workshopId,
  pricingId,
  input,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    rowId: pricingId,
  });
  if (existing.workshopId !== workshopId) {
    const err = new Error("Pricing option does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  const data = validatePricingOptionPayload(input, { partial: true, existing });
  if (data.batchId) {
    const batch = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopBatchesTableId,
      rowId: data.batchId,
    });
    if (batch.workshopId !== workshopId) {
      const err = new Error("Pricing batchId does not belong to this workshop.");
      err.statusCode = 400;
      throw err;
    }
  }

  if (Object.keys(data).length === 0) return existing;

  return tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    rowId: pricingId,
    data,
  });
}

export async function deleteWorkshopPricingOption(
  workshopId,
  pricingId,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    rowId: pricingId,
  });
  if (existing.workshopId !== workshopId) {
    const err = new Error("Pricing option does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopPricingOptionsTableId,
    rowId: pricingId,
  });
  return { deleted: true, id: pricingId };
}

// ============================================================================
// Workshop Image Management (Stage H)
// ============================================================================

export async function listWorkshopImages(
  workshopId,
  { includePendingDelete = false, tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const rows = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopImagesTableId,
    baseQueries: [
      Query.equal("workshopId", workshopId),
      Query.orderAsc("displayOrder"),
      Query.orderAsc("$createdAt"),
    ],
    operation: "listWorkshopImages",
  });

  const filtered = includePendingDelete
    ? rows
    : rows.filter((r) => r.cleanupStatus !== "pending_delete");

  return filtered.map((img) => ({
    ...img,
    url: getPublicMediaUrl(img.fileId),
  }));
}

export async function addAdminWorkshopImage({
  workshopId,
  file,
  imageType = "gallery",
  isPrimary = false,
  altText = "",
  displayOrder = 0,
  tablesDBOverride = null,
  uploadMediaFileOverride = null,
  deleteMediaFileOverride = null,
}) {
  const cleanType = String(imageType || "gallery").trim().toLowerCase();
  if (!WORKSHOP_IMAGE_TYPES.includes(cleanType)) {
    const err = new Error(
      `Invalid imageType. Allowed: ${WORKSHOP_IMAGE_TYPES.join(", ")}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const uploadFn = uploadMediaFileOverride || uploadMediaFile;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  const workshop = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: workshopId,
  });

  const uploaded = await uploadFn({
    file,
    category: "workshop",
    customName: `workshop-${workshop.slug || workshopId}`,
  });

  try {
    if (isPrimary) {
      const existingImages = await listWorkshopImages(workshopId, {
        tablesDBOverride: tablesDB,
      });
      for (const img of existingImages) {
        if (img.isPrimary) {
          await tablesDB.updateRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopImagesTableId,
            rowId: img.$id,
            data: { isPrimary: false },
          });
        }
      }
    }

    const created = await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopImagesTableId,
      rowId: ID.unique(),
      data: {
        workshopId,
        fileId: uploaded.fileId,
        imageType: cleanType,
        altText: String(altText || "").trim().slice(0, 200) || null,
        displayOrder: Math.max(0, Math.round(Number(displayOrder) || 0)),
        isPrimary: Boolean(isPrimary),
        cleanupStatus: "active",
      },
    });

    return {
      ...created,
      url: getPublicMediaUrl(created.fileId),
    };
  } catch (error) {
    await deleteFileFn(uploaded.fileId).catch(() => {});
    throw error;
  }
}

export async function updateAdminWorkshopImage({
  workshopId,
  imageRowId,
  altText,
  displayOrder,
  isPrimary,
  tablesDBOverride = null,
}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopImagesTableId,
    rowId: imageRowId,
  });
  if (existing.workshopId !== workshopId) {
    const err = new Error("Image does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  const data = {};
  if (altText !== undefined) {
    data.altText = String(altText || "").trim().slice(0, 200) || null;
  }
  if (displayOrder !== undefined) {
    data.displayOrder = Math.max(0, Math.round(Number(displayOrder) || 0));
  }
  if (isPrimary !== undefined) {
    data.isPrimary = Boolean(isPrimary);
    if (data.isPrimary) {
      const existingImages = await listWorkshopImages(workshopId, {
        tablesDBOverride: tablesDB,
      });
      for (const img of existingImages) {
        if (img.$id !== imageRowId && img.isPrimary) {
          await tablesDB.updateRow({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.workshopImagesTableId,
            rowId: img.$id,
            data: { isPrimary: false },
          });
        }
      }
    }
  }

  if (Object.keys(data).length === 0) {
    return { ...existing, url: getPublicMediaUrl(existing.fileId) };
  }

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopImagesTableId,
    rowId: imageRowId,
    data,
  });
  return { ...updated, url: getPublicMediaUrl(updated.fileId) };
}

export async function removeAdminWorkshopImage({
  workshopId,
  imageRowId,
  tablesDBOverride = null,
  deleteMediaFileOverride = null,
}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const deleteFileFn = deleteMediaFileOverride || deleteMediaFile;

  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopImagesTableId,
    rowId: imageRowId,
  });

  if (existing.workshopId !== workshopId) {
    const err = new Error("Image does not belong to this workshop.");
    err.statusCode = 404;
    throw err;
  }

  // W1.2 Retry-safe deletion: mark pending_delete first, then delete Storage file, then delete DB row.
  if (existing.cleanupStatus !== "pending_delete") {
    await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopImagesTableId,
      rowId: imageRowId,
      data: { cleanupStatus: "pending_delete", isPrimary: false },
    });
  }

  if (existing.fileId) {
    try {
      await deleteFileFn(existing.fileId);
    } catch (error) {
      if (error?.code !== 404) {
        logger.warn("workshop.image.storage_cleanup_failed", {
          service: "appwrite",
          operation: "removeAdminWorkshopImage",
          outcome: "partial_failure",
          ...sanitizeError(error, { fallbackCategory: "upstream_error" }),
        });
        const err = new Error(
          "Image marked for deletion, but Storage file cleanup failed. Retry to complete cleanup."
        );
        err.code = "WORKSHOP_IMAGE_CLEANUP_INCOMPLETE";
        err.statusCode = 502;
        throw err;
      }
    }
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopImagesTableId,
    rowId: imageRowId,
  });

  return { deleted: true, id: imageRowId };
}

export async function backfillBatchSeatsBooked(
  workshopId = null,
  { tablesDBOverride = null } = {}
) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const baseQueries = workshopId ? [Query.equal("workshopId", workshopId)] : [];
  const batches = await listAllWorkshopRowsCursor(tablesDB, {
    tableId: appwriteConfig.workshopBatchesTableId,
    baseQueries,
    operation: "backfillBatchSeatsBooked.listBatches",
  });

  const results = [];
  for (const batch of batches) {
    const regs = await listAllWorkshopRowsCursor(tablesDB, {
      tableId: appwriteConfig.workshopRegistrationsTableId,
      baseQueries: [Query.equal("batchId", batch.$id)],
      operation: "backfillBatchSeatsBooked.listRegs",
    });

    const expected = regs
      .filter((r) => isCapacityConsumingStatus(r.status))
      .reduce(
        (sum, r) => sum + Number(r.seatsConsumed ?? r.numberOfParticipants ?? 1),
        0
      );

    if (Number(batch.seatsBooked ?? 0) !== expected) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopBatchesTableId,
        rowId: batch.$id,
        data: { seatsBooked: expected },
      });
    }
    results.push({ id: batch.$id, workshopId: batch.workshopId, seatsBooked: expected });
  }
  return results;
}

