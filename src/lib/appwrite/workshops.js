import crypto from "node:crypto";
import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import { deleteMediaFile, getPublicMediaUrl, uploadMediaFile } from "./storage.js";
import { clampPage, normalizeSearchTerm } from "../requestValidation.js";
import {
  APPWRITE_READ_TIMEOUTS,
  logAppwriteReadEvent,
  withReadTimeout,
} from "./readTimeout.js";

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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

function buildWorkshopPayload(input, { partial = false } = {}) {
  const payload = {};

  if (!partial || input.title !== undefined) {
    const title = String(input.title || "").trim();
    if (!title) throw new Error("Workshop title is required.");
    payload.title = title;
  }

  if (!partial || input.slug !== undefined) {
    const slug = slugify(input.slug || input.title || "");
    if (!slug) throw new Error("Workshop slug is required.");
    payload.slug = slug;
  }

  if (!partial || input.description !== undefined) {
    const description = String(input.description || "").trim();
    if (!description) throw new Error("Workshop description is required.");
    payload.description = description;
  }

  if (!partial || input.location !== undefined) {
    const location = String(input.location || "").trim();
    if (!location) throw new Error("Workshop location is required.");
    payload.location = location;
  }

  if (!partial || input.eventDate !== undefined) {
    const rawDate = String(input.eventDate || "").trim();
    const parsed = new Date(rawDate);
    if (!rawDate || Number.isNaN(parsed.getTime())) {
      throw new Error("A valid event date is required.");
    }
    payload.eventDate = parsed.toISOString();
  }

  if (!partial || input.startTime !== undefined) {
    const startTime = String(input.startTime || "").trim();
    if (!startTime) throw new Error("Start time is required.");
    payload.startTime = startTime;
  }

  if (!partial || input.endTime !== undefined) {
    const endTime = String(input.endTime || "").trim();
    if (!endTime) throw new Error("End time is required.");
    payload.endTime = endTime;
  }

  if (!partial || input.price !== undefined) {
    const price = Number(input.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      throw new Error("Price must be a non-negative integer.");
    }
    payload.price = Math.round(price);
  }

  if (!partial || input.capacity !== undefined) {
    const capacity = Number(input.capacity);
    if (!Number.isFinite(capacity) || capacity < 1) {
      throw new Error("Capacity must be at least 1.");
    }
    payload.capacity = Math.round(capacity);
  }

  const rawPublished = input.isPublished ?? input.published;
  if (rawPublished !== undefined) {
    payload.published = Boolean(rawPublished);
  } else if (!partial) {
    payload.published = false;
  }

  if (!partial) {
    payload.seatsBooked = 0;
  }

  if (input.imageFileId !== undefined) {
    payload.imageFileId = input.imageFileId ? String(input.imageFileId) : null;
  }

  return payload;
}

function isWorkshopPast(eventDate) {
  if (!eventDate) return false;
  const event = new Date(eventDate);
  if (Number.isNaN(event.getTime())) return false;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return event < startOfToday;
}

export function mapWorkshopRow(row, seatsBooked = 0, registrationCount = 0) {
  const capacity = Number(row.capacity ?? 0);
  const seatsRemaining = Math.max(0, capacity - seatsBooked);
  const past = isWorkshopPast(row.eventDate);

  return {
    $id: row.$id,
    $createdAt: row.$createdAt,
    $updatedAt: row.$updatedAt,
    title: row.title || "",
    slug: row.slug || "",
    description: row.description || "",
    location: row.location || "",
    eventDate: row.eventDate || "",
    startTime: row.startTime || "",
    endTime: row.endTime || "",
    price: Number(row.price ?? 0),
    capacity,
    isPublished: Boolean(row.published),
    imageFileId: row.imageFileId || null,
    imageUrl: row.imageFileId ? getPublicMediaUrl(row.imageFileId) : null,
    seatsBooked,
    seatsRemaining,
    registrationCount,
    isFull: capacity > 0 && seatsRemaining === 0,
    isPast: past,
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

        const res = await tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopRegistrationsTableId,
          queries,
          total: false,
        });

        const rows = res.rows || [];
        for (const reg of rows) {
          if (reg.$id && seenRowIds.has(reg.$id)) continue;
          if (reg.$id) seenRowIds.add(reg.$id);

          const wid = reg.workshopId;
          if (!wid || !idSet.has(wid)) continue;
          if (!map.has(wid)) map.set(wid, { seatsBooked: 0, registrationCount: 0 });
          const entry = map.get(wid);
          entry.registrationCount += 1;
          if (reg.status !== "CANCELLED") {
            entry.seatsBooked += Number(reg.numberOfParticipants || 1);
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

export async function listAdminWorkshops({
  search = "",
  status = "ALL",
  timeframe = "ALL",
  page = 1,
  limit = 10,
  tablesDBOverride = null,
} = {}) {
  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
  const safePage = clampPage(page, 1);

  const [allWsRes, regTotalRes] = await withReadTimeout(
    () =>
      Promise.all([
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopsTableId,
          queries: [Query.orderDesc("eventDate"), Query.limit(100)],
          total: true,
        }),
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopRegistrationsTableId,
          queries: [Query.limit(1)],
          total: true,
        }),
      ]),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "listAdminWorkshops.listRows",
    }
  );

  const allRows = allWsRes.rows || [];
  const totalWorkshops = allWsRes.total || allRows.length;
  const publishedWorkshops = allRows.filter((r) => Boolean(r.published)).length;
  const draftWorkshops = Math.max(0, totalWorkshops - publishedWorkshops);
  const upcomingWorkshops = allRows.filter((r) => !isWorkshopPast(r.eventDate)).length;
  const totalRegistrations = regTotalRes.total || 0;

  let filtered = allRows;
  if (status === "published") {
    filtered = filtered.filter((r) => Boolean(r.published));
  } else if (status === "draft") {
    filtered = filtered.filter((r) => !r.published);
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
        String(r.location || "").toLowerCase().includes(term) ||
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
    return mapWorkshopRow(row, s.seatsBooked, s.registrationCount);
  });

  return {
    summary: {
      totalWorkshops,
      publishedWorkshops,
      draftWorkshops,
      upcomingWorkshops,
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
  const statsMap = await getWorkshopSeatStats(tablesDB, [row.$id]);
  const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
  return mapWorkshopRow(row, s.seatsBooked, s.registrationCount);
}

export async function createAdminWorkshop(input) {
  const { tablesDB } = getAppwriteServer();
  const data = buildWorkshopPayload(input, { partial: false });

  const created = await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: ID.unique(),
    data,
  });

  return mapWorkshopRow(created, 0, 0);
}

export async function updateAdminWorkshop(id, input) {
  const { tablesDB } = getAppwriteServer();
  const data = buildWorkshopPayload(input, { partial: true });

  const updated = await tablesDB.updateRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: id,
    data,
  });

  const statsMap = await getWorkshopSeatStats(tablesDB, [updated.$id]);
  const s = statsMap.get(updated.$id) || { seatsBooked: 0, registrationCount: 0 };
  return mapWorkshopRow(updated, s.seatsBooked, s.registrationCount);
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

export async function deleteAdminWorkshop(id) {
  const { tablesDB } = getAppwriteServer();
  const existing = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: id,
  });

  // Delete associated registrations
  try {
    const regs = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.workshopRegistrationsTableId,
      queries: [Query.equal("workshopId", id), Query.limit(200)],
      total: false,
    });
    for (const reg of regs.rows || []) {
      await tablesDB
        .deleteRow({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.workshopRegistrationsTableId,
          rowId: reg.$id,
        })
        .catch(() => {});
    }
  } catch {
    // Continue cleanup
  }

  if (existing.imageFileId) {
    await deleteMediaFile(existing.imageFileId).catch(() => {});
  }

  await tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: id,
  });

  return { deleted: true, id };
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
        Query.limit(50),
      ],
      total: false,
    });

    const rows = res.rows || [];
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

export async function getPublicWorkshopBySlug(slug) {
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
    if (!row) return null;
    const statsMap = await getWorkshopSeatStats(tablesDB, [row.$id]);
    const s = statsMap.get(row.$id) || { seatsBooked: 0, registrationCount: 0 };
    return mapWorkshopRow(row, s.seatsBooked, s.registrationCount);
  } catch {
    return null;
  }
}

export async function createPublicWorkshopRegistration({
  workshopId,
  customerName,
  phone,
  email = "",
  numberOfParticipants = 1,
  message = "",
  idempotencyKey = "",
  tablesDBOverride = null,
}) {
  const name = String(customerName || "").trim();
  if (!name || name.length > 120) {
    throw new Error("Please enter a valid participant or parent name.");
  }

  const cleanPhone = String(phone || "").trim();
  const phoneDigits = cleanPhone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    throw new Error("Please enter a valid phone number.");
  }

  const cleanEmail = String(email || "").trim();
  if (cleanEmail && (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail))) {
    throw new Error("Please enter a valid email address.");
  }

  const participants = Math.round(Number(numberOfParticipants));
  if (!Number.isFinite(participants) || participants < 1 || participants > 20) {
    throw new Error("Number of participants must be between 1 and 20.");
  }

  const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

  // 1. Verify workshop exists, is published, and is not in the past
  const workshop = await tablesDB.getRow({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopsTableId,
    rowId: workshopId,
  });

  if (!workshop.published) {
    const err = new Error("This workshop is not currently open for registration.");
    err.statusCode = 404;
    throw err;
  }

  if (isWorkshopPast(workshop.eventDate)) {
    const err = new Error("Registrations are closed because this workshop date has passed.");
    err.statusCode = 400;
    throw err;
  }

  // Deterministic rowId when client supplies an idempotencyKey for safe retries
  const cleanIdem = String(idempotencyKey || "").trim();
  const rowId = cleanIdem
    ? `reg-${crypto
        .createHash("sha256")
        .update(`${workshopId}:${cleanIdem}`)
        .digest("hex")
        .slice(0, 24)}`
    : ID.unique();

  if (cleanIdem) {
    try {
      const existingByIdem = await tablesDB.getRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        rowId,
      });
      return {
        id: existingByIdem.$id,
        workshopId: existingByIdem.workshopId,
        status: existingByIdem.status,
        numberOfParticipants: existingByIdem.numberOfParticipants,
        idempotentReplay: true,
      };
    } catch {
      // Not a replay; proceed
    }
  }

  const capacity = Number(workshop.capacity || 0);
  const hasAtomicSeatsColumn = "seatsBooked" in workshop;

  // 2A. Atomic Appwrite TablesDB transaction when `seatsBooked` column exists on `workshops`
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
          status: "CONFIRMED",
          email: cleanEmail || null,
          message: String(message || "").trim().slice(0, 1000) || null,
        },
        transactionId: tx.$id,
      });

      await tablesDB.updateTransaction({
        transactionId: tx.$id,
        commit: true,
      });

      return {
        id: created.$id,
        workshopId: created.workshopId,
        status: created.status,
        numberOfParticipants: created.numberOfParticipants,
      };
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

  // 2B. Fallback when `seatsBooked` column has not yet been added to `workshops` in Appwrite Console
  const existingRegs = await tablesDB.listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopRegistrationsTableId,
    queries: [Query.equal("workshopId", workshopId), Query.limit(500)],
    total: false,
  });

  const activeRegs = (existingRegs.rows || []).filter((r) =>
    isCapacityConsumingStatus(r.status)
  );

  const seatsBooked = activeRegs.reduce(
    (sum, r) => sum + Number(r.numberOfParticipants || 1),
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
      message: String(message || "").trim().slice(0, 1000) || null,
    },
  });

  // Post-insert verification
  const verifyRegs = await tablesDB.listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.workshopRegistrationsTableId,
    queries: [Query.equal("workshopId", workshopId), Query.limit(500)],
    total: false,
  });

  const postBooked = (verifyRegs.rows || [])
    .filter((r) => isCapacityConsumingStatus(r.status))
    .reduce((sum, r) => sum + Number(r.numberOfParticipants || 1), 0);

  if (postBooked > capacity) {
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

  return {
    id: created.$id,
    workshopId: created.workshopId,
    status: created.status,
    numberOfParticipants: created.numberOfParticipants,
  };
}

export async function listAdminWorkshopRegistrations(
  workshopId,
  { search = "", status = "ALL" } = {}
) {
  const { tablesDB } = getAppwriteServer();

  const queries = [
    Query.equal("workshopId", workshopId),
    Query.orderDesc("$createdAt"),
    Query.limit(500),
  ];

  if (status && status !== "ALL" && REGISTRATION_STATUSES.includes(status)) {
    queries.push(Query.equal("status", status));
  }

  const res = await withReadTimeout(
    () =>
      tablesDB.listRows({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopRegistrationsTableId,
        queries,
        total: true,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.adminRead,
      operation: "listAdminWorkshopRegistrations.listRows",
    }
  );

  let rows = res.rows || [];
  const term = normalizeSearchTerm(search);
  if (term) {
    rows = rows.filter(
      (r) =>
        String(r.customerName || "").toLowerCase().includes(term) ||
        String(r.phone || "").toLowerCase().includes(term)
    );
  }

  return {
    total: rows.length,
    registrations: rows,
  };
}

export async function updateAdminRegistrationStatus(
  workshopId,
  registrationId,
  status
) {
  if (!REGISTRATION_STATUSES.includes(status)) {
    throw new Error(
      `Invalid registration status. Allowed: ${REGISTRATION_STATUSES.join(", ")}.`
    );
  }

  const { tablesDB } = getAppwriteServer();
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
  const participants = Number(existing.numberOfParticipants || 1);
  const hasAtomicSeatsColumn = "seatsBooked" in workshop;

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
        tableId: appwriteConfig.workshopsTableId,
        rowId: workshopId,
        column: "seatsBooked",
        value: participants,
        min: 0,
        transactionId: tx.$id,
      });
    } else if (!wasConsuming && willConsume) {
      await tablesDB.incrementRowColumn({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.workshopsTableId,
        rowId: workshopId,
        column: "seatsBooked",
        value: participants,
        max: Number(workshop.capacity || 0),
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

