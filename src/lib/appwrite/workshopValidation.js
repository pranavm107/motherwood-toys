import crypto from "node:crypto";

export const WORKSHOP_LIFECYCLE_STATUSES = [
  "draft",
  "upcoming",
  "completed",
  "cancelled",
];

export const PARENT_PARTICIPATION_MODES = [
  "with_parents",
  "independent",
  "both",
  "required",
  "optional",
  "not_applicable",
];

export const PRICING_TYPES = [
  "per_child",
  "per_session",
  "child_parent_combo",
  "multi_pass",
];

export const WORKSHOP_IMAGE_TYPES = ["poster", "featured", "gallery"];

export const MAX_ACTIVE_BATCHES_PER_WORKSHOP = 10;
export const MAX_SEATS_PER_REGISTRATION = 20;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export function isValidAppwriteId(id) {
  return typeof id === "string" && VALID_ID_REGEX.test(id.trim());
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

export function parseHttpUrl(value, fieldLabel = "URL") {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const str = String(value).trim();
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    const err = new Error(`${fieldLabel} must be a valid URL.`);
    err.statusCode = 400;
    throw err;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    const err = new Error(`${fieldLabel} must use http or https.`);
    err.statusCode = 400;
    throw err;
  }
  return str.slice(0, 500);
}

export function parseOptionalIsoDate(value, fieldLabel = "Date") {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const raw = String(value).trim();
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    const err = new Error(`${fieldLabel} must be a valid date/time.`);
    err.statusCode = 400;
    throw err;
  }
  return parsed.toISOString();
}

/**
 * Parses display time strings like "10:00 AM", "2:30 PM", or "14:30" into minutes since midnight.
 */
export function parseTimeToMinutes(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const amPmMatch = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (amPmMatch) {
    let hours = Number(amPmMatch[1]);
    const minutes = Number(amPmMatch[2]);
    const period = amPmMatch[3].toUpperCase();
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (period === "AM") {
      if (hours === 12) hours = 0;
    } else if (hours !== 12) {
      hours += 12;
    }
    return hours * 60 + minutes;
  }

  const h24Match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    const hours = Number(h24Match[1]);
    const minutes = Number(h24Match[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return hours * 60 + minutes;
  }

  return null;
}

export function isWorkshopPast(eventDate, now = new Date()) {
  if (!eventDate) return false;
  const event = new Date(eventDate);
  if (Number.isNaN(event.getTime())) return false;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  return event < startOfToday;
}

/**
 * Synchronizes `published` and `status` per W1.4 rules so they never conflict.
 */
export function normalizeWorkshopStatusAndPublished(
  input,
  existing = null,
  { partial = false } = {}
) {
  const rawStatus =
    input.status !== undefined
      ? String(input.status || "")
          .trim()
          .toLowerCase()
      : undefined;
  const rawPublished =
    input.isPublished !== undefined
      ? input.isPublished
      : input.published !== undefined
        ? input.published
        : undefined;

  if (
    rawStatus !== undefined &&
    rawStatus !== "" &&
    !WORKSHOP_LIFECYCLE_STATUSES.includes(rawStatus)
  ) {
    const err = new Error(
      `Invalid workshop status. Allowed: ${WORKSHOP_LIFECYCLE_STATUSES.join(", ")}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const currentStatus =
    existing?.status || (existing?.published ? "upcoming" : "draft");

  // Prevent invalid lifecycle transitions (e.g. cancelled -> upcoming without explicit draft/review, or completed -> draft)
  if (partial && existing && rawStatus && rawStatus !== currentStatus) {
    if (currentStatus === "completed" && rawStatus === "draft") {
      const err = new Error("Completed workshops cannot transition back to draft.");
      err.statusCode = 400;
      throw err;
    }
  }

  let status = rawStatus || (partial ? existing?.status ?? null : "draft");
  let published =
    rawPublished !== undefined
      ? Boolean(rawPublished)
      : partial
        ? Boolean(existing?.published)
        : false;

  if (rawStatus !== undefined && rawStatus !== "") {
    if (rawStatus === "draft" || rawStatus === "cancelled") {
      published = false;
    } else if (rawStatus === "upcoming" || rawStatus === "completed") {
      published = rawPublished !== undefined ? Boolean(rawPublished) : true;
      if (rawStatus === "upcoming" && !published) {
        status = "draft";
      }
    }
  } else if (rawPublished !== undefined) {
    if (published) {
      if (!status || status === "draft" || status === "cancelled") {
        status = "upcoming";
      }
    } else {
      if (status !== "cancelled" && status !== "completed") {
        status = "draft";
      }
    }
  }

  return { status, published };
}

export function computeWorkshopLifecycleStatus(
  workshop,
  batches = [],
  now = new Date()
) {
  const storedStatus = String(workshop?.status || "").toLowerCase();
  if (storedStatus === "cancelled") return "Cancelled";
  if (!workshop?.published || storedStatus === "draft") return "Draft";
  if (storedStatus === "completed") return "Completed";

  const activeBatches = (batches || []).filter((b) => b.isActive !== false);
  if (activeBatches.length > 0) {
    const allBatchesPast = activeBatches.every((b) =>
      isWorkshopPast(b.eventDate || workshop.eventDate, now)
    );
    if (allBatchesPast) return "Completed";
  } else if (isWorkshopPast(workshop.eventDate, now)) {
    return "Completed";
  }

  return "Upcoming";
}

export function computeRegistrationAvailability(
  workshop,
  batches = [],
  now = new Date()
) {
  const lifecycle = computeWorkshopLifecycleStatus(workshop, batches, now);
  if (lifecycle !== "Upcoming") return "Closed";
  if (workshop?.showRegistrationButton === false) return "Closed";

  if (workshop?.registrationOpenAt) {
    const openAt = new Date(workshop.registrationOpenAt);
    if (!Number.isNaN(openAt.getTime()) && now < openAt) {
      return "Not Open";
    }
  }

  if (workshop?.registrationCloseAt) {
    const closeAt = new Date(workshop.registrationCloseAt);
    if (!Number.isNaN(closeAt.getTime()) && now > closeAt) {
      return "Closed";
    }
  }

  const activeBatches = (batches || []).filter(
    (b) =>
      b.isActive !== false &&
      !isWorkshopPast(b.eventDate || workshop.eventDate, now)
  );

  if ((batches || []).length > 0) {
    if (activeBatches.length === 0) return "Closed";
    const anyAvailable = activeBatches.some(
      (b) => Math.max(0, Number(b.capacity || 0) - Number(b.seatsBooked || 0)) > 0
    );
    return anyAvailable ? "Open" : "Fully Booked";
  }

  const cap = Number(workshop?.capacity || 0);
  const booked = Number(workshop?.seatsBooked || 0);
  return cap > 0 && booked >= cap ? "Fully Booked" : "Open";
}

export function validateWorkshopPayload(
  input,
  { partial = false, existing = null } = {}
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const err = new Error("Invalid workshop payload.");
    err.statusCode = 400;
    throw err;
  }

  const payload = {};

  if (!partial || input.title !== undefined) {
    const title = String(input.title || "").trim().slice(0, 150);
    if (!title) {
      const err = new Error("Workshop title is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.title = title;
  }

  if (!partial || input.slug !== undefined) {
    const slug = slugify(input.slug || input.title || "");
    if (!slug) {
      const err = new Error("Workshop slug is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.slug = slug;
  }

  if (!partial || input.description !== undefined) {
    const description = String(input.description || "").trim();
    if (!description) {
      const err = new Error("Workshop description is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.description = description;
  }

  if (!partial || input.location !== undefined) {
    const location = String(input.location || "").trim().slice(0, 255);
    if (!location) {
      const err = new Error("Workshop location is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.location = location;
  }

  if (!partial || input.eventDate !== undefined) {
    const iso = parseOptionalIsoDate(input.eventDate, "Event date");
    if (!iso) {
      const err = new Error("A valid event date is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.eventDate = iso;
  }

  if (!partial || input.startTime !== undefined) {
    const startTime = String(input.startTime || "").trim().slice(0, 10);
    if (!startTime || parseTimeToMinutes(startTime) === null) {
      const err = new Error("A valid start time is required (e.g., 10:00 AM).");
      err.statusCode = 400;
      throw err;
    }
    payload.startTime = startTime;
  }

  if (!partial || input.endTime !== undefined) {
    const endTime = String(input.endTime || "").trim().slice(0, 10);
    if (!endTime || parseTimeToMinutes(endTime) === null) {
      const err = new Error("A valid end time is required (e.g., 12:00 PM).");
      err.statusCode = 400;
      throw err;
    }
    payload.endTime = endTime;
  }

  const effectiveStart = payload.startTime ?? existing?.startTime;
  const effectiveEnd = payload.endTime ?? existing?.endTime;
  if (effectiveStart && effectiveEnd) {
    const sMin = parseTimeToMinutes(effectiveStart);
    const eMin = parseTimeToMinutes(effectiveEnd);
    if (sMin !== null && eMin !== null && eMin <= sMin) {
      const err = new Error("End time must be later than start time.");
      err.statusCode = 400;
      throw err;
    }
  }

  if (!partial || input.price !== undefined) {
    const price = Number(input.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      const err = new Error("Price must be a non-negative integer.");
      err.statusCode = 400;
      throw err;
    }
    payload.price = Math.round(price);
  }

  if (!partial || input.capacity !== undefined) {
    const capacity = Number(input.capacity);
    if (!Number.isFinite(capacity) || capacity < 1) {
      const err = new Error("Capacity must be at least 1.");
      err.statusCode = 400;
      throw err;
    }
    payload.capacity = Math.round(capacity);
  }

  // Optional string/varchar fields
  const optionalVarchars = [
    ["shortDescription", 300],
    ["category", 80],
    ["venueName", 150],
    ["fullAddress", 500],
    ["city", 80],
    ["state", 80],
    ["venueContactPerson", 150],
  ];
  for (const [key, maxLen] of optionalVarchars) {
    if (input[key] !== undefined) {
      const val = String(input[key] || "").trim();
      payload[key] = val ? val.slice(0, maxLen) : null;
    }
  }

  if (input.googleMapsUrl !== undefined) {
    payload.googleMapsUrl = parseHttpUrl(input.googleMapsUrl, "Google Maps URL");
  }

  if (input.registrationOpenAt !== undefined) {
    payload.registrationOpenAt = parseOptionalIsoDate(
      input.registrationOpenAt,
      "Registration opening date"
    );
  }
  if (input.registrationCloseAt !== undefined) {
    payload.registrationCloseAt = parseOptionalIsoDate(
      input.registrationCloseAt,
      "Registration closing date"
    );
  }

  const effectiveOpen =
    payload.registrationOpenAt !== undefined
      ? payload.registrationOpenAt
      : existing?.registrationOpenAt;
  const effectiveClose =
    payload.registrationCloseAt !== undefined
      ? payload.registrationCloseAt
      : existing?.registrationCloseAt;
  if (
    effectiveOpen &&
    effectiveClose &&
    new Date(effectiveClose) <= new Date(effectiveOpen)
  ) {
    const err = new Error(
      "Registration closing date must be after registration opening date."
    );
    err.statusCode = 400;
    throw err;
  }

  const optionalTexts = [
    "activitiesIncluded",
    "toolsAndMaterials",
    "takeHomeProject",
    "safetyInformation",
    "refreshmentsIncluded",
    "parentInstructions",
    "itemsToBring",
  ];
  for (const key of optionalTexts) {
    if (input[key] !== undefined) {
      const val = String(input[key] || "").trim();
      payload[key] = val || null;
    }
  }

  if (input.isFeatured !== undefined) {
    payload.isFeatured = Boolean(input.isFeatured);
  }
  if (input.showRegistrationButton !== undefined) {
    payload.showRegistrationButton = Boolean(input.showRegistrationButton);
  }
  if (input.displayOnHomepage !== undefined) {
    payload.displayOnHomepage = Boolean(input.displayOnHomepage);
  }

  const { status, published } = normalizeWorkshopStatusAndPublished(
    input,
    existing,
    { partial }
  );
  if (
    !partial ||
    input.status !== undefined ||
    input.published !== undefined ||
    input.isPublished !== undefined
  ) {
    payload.published = published;
    if (status !== null && status !== undefined) {
      payload.status = status;
    }
  }

  // Prevent publishing incomplete workshops
  if (payload.published === true) {
    const check = { ...(existing || {}), ...payload };
    if (
      !check.title ||
      !check.slug ||
      !check.description ||
      !check.location ||
      !check.eventDate ||
      !check.startTime ||
      !check.endTime ||
      Number(check.capacity || 0) < 1
    ) {
      const err = new Error(
        "Cannot publish an incomplete workshop. Title, slug, description, location, date, times, and capacity are required."
      );
      err.statusCode = 400;
      throw err;
    }
  }

  if (!partial) {
    payload.seatsBooked = 0;
  }

  if (input.imageFileId !== undefined) {
    payload.imageFileId = input.imageFileId ? String(input.imageFileId) : null;
  }

  return payload;
}

export function validateBatchPayload(
  input,
  { partial = false, existing = null } = {}
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const err = new Error("Invalid batch payload.");
    err.statusCode = 400;
    throw err;
  }

  if (input.seatsBooked !== undefined) {
    const err = new Error("seatsBooked cannot be set by client input.");
    err.statusCode = 400;
    throw err;
  }

  const payload = {};

  if (!partial || input.batchName !== undefined) {
    const batchName = String(input.batchName || "").trim().slice(0, 150);
    if (!batchName) {
      const err = new Error("Batch name is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.batchName = batchName;
  }

  if (input.eventDate !== undefined) {
    payload.eventDate = parseOptionalIsoDate(input.eventDate, "Batch event date");
  }

  if (!partial || input.startTime !== undefined) {
    const startTime = String(input.startTime || "").trim().slice(0, 10);
    if (!startTime || parseTimeToMinutes(startTime) === null) {
      const err = new Error("Batch start time is required (e.g., 10:00 AM).");
      err.statusCode = 400;
      throw err;
    }
    payload.startTime = startTime;
  }

  if (!partial || input.endTime !== undefined) {
    const endTime = String(input.endTime || "").trim().slice(0, 10);
    if (!endTime || parseTimeToMinutes(endTime) === null) {
      const err = new Error("Batch end time is required (e.g., 1:00 PM).");
      err.statusCode = 400;
      throw err;
    }
    payload.endTime = endTime;
  }

  const effStart = payload.startTime ?? existing?.startTime;
  const effEnd = payload.endTime ?? existing?.endTime;
  if (effStart && effEnd) {
    const sMin = parseTimeToMinutes(effStart);
    const eMin = parseTimeToMinutes(effEnd);
    if (sMin !== null && eMin !== null && eMin <= sMin) {
      const err = new Error("Batch end time must be later than start time.");
      err.statusCode = 400;
      throw err;
    }
  }

  if (input.minimumAge !== undefined) {
    if (input.minimumAge === null || input.minimumAge === "") {
      payload.minimumAge = null;
    } else {
      const minAge = Number(input.minimumAge);
      if (!Number.isInteger(minAge) || minAge < 0 || minAge > 99) {
        const err = new Error("Minimum age must be an integer between 0 and 99.");
        err.statusCode = 400;
        throw err;
      }
      payload.minimumAge = minAge;
    }
  }

  if (input.maximumAge !== undefined) {
    if (input.maximumAge === null || input.maximumAge === "") {
      payload.maximumAge = null;
    } else {
      const maxAge = Number(input.maximumAge);
      if (!Number.isInteger(maxAge) || maxAge < 0 || maxAge > 99) {
        const err = new Error("Maximum age must be an integer between 0 and 99.");
        err.statusCode = 400;
        throw err;
      }
      payload.maximumAge = maxAge;
    }
  }

  const effMinAge =
    payload.minimumAge !== undefined ? payload.minimumAge : existing?.minimumAge;
  const effMaxAge =
    payload.maximumAge !== undefined ? payload.maximumAge : existing?.maximumAge;
  if (
    effMinAge !== null &&
    effMinAge !== undefined &&
    effMaxAge !== null &&
    effMaxAge !== undefined &&
    effMinAge > effMaxAge
  ) {
    const err = new Error("Minimum age cannot exceed maximum age.");
    err.statusCode = 400;
    throw err;
  }

  if (input.parentParticipation !== undefined) {
    if (input.parentParticipation === null || input.parentParticipation === "") {
      payload.parentParticipation = null;
    } else {
      const mode = String(input.parentParticipation).trim().toLowerCase();
      if (!PARENT_PARTICIPATION_MODES.includes(mode)) {
        const err = new Error(
          `Invalid parentParticipation. Allowed: ${PARENT_PARTICIPATION_MODES.join(", ")}.`
        );
        err.statusCode = 400;
        throw err;
      }
      payload.parentParticipation = mode;
    }
  }

  if (input.projectActivity !== undefined) {
    const val = String(input.projectActivity || "").trim();
    payload.projectActivity = val ? val.slice(0, 255) : null;
  }

  if (!partial || input.capacity !== undefined) {
    const cap = Number(input.capacity);
    if (!Number.isInteger(cap) || cap < 1) {
      const err = new Error("Batch capacity must be a positive integer.");
      err.statusCode = 400;
      throw err;
    }
    // W1.4 Safety Rule: capacity reductions are strictly prohibited
    if (partial && existing && cap < Number(existing.capacity || 0)) {
      const err = new Error(
        "Batch capacity cannot be reduced. Deactivate this batch and create a new batch with the lower capacity."
      );
      err.statusCode = 409;
      throw err;
    }
    payload.capacity = cap;
  }

  if (!partial || input.isActive !== undefined) {
    payload.isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  }

  if (!partial || input.sortOrder !== undefined) {
    const order = Number(input.sortOrder ?? 0);
    payload.sortOrder = Number.isFinite(order) ? Math.round(order) : 0;
  }

  if (!partial) {
    payload.seatsBooked = 0;
  }

  return payload;
}

export function validatePricingOptionPayload(
  input,
  { partial = false, existing = null } = {}
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const err = new Error("Invalid pricing option payload.");
    err.statusCode = 400;
    throw err;
  }

  const payload = {};

  if (!partial || input.optionName !== undefined) {
    const optionName = String(input.optionName || "").trim().slice(0, 150);
    if (!optionName) {
      const err = new Error("Pricing option name is required.");
      err.statusCode = 400;
      throw err;
    }
    payload.optionName = optionName;
  }

  if (!partial || input.pricingType !== undefined) {
    const pricingType = String(input.pricingType || "").trim().toLowerCase();
    if (!PRICING_TYPES.includes(pricingType)) {
      const err = new Error(
        `Invalid pricingType. Allowed: ${PRICING_TYPES.join(", ")}.`
      );
      err.statusCode = 400;
      throw err;
    }
    payload.pricingType = pricingType;
  }

  if (!partial || input.amount !== undefined) {
    const amount = Number(input.amount);
    if (!Number.isInteger(amount) || amount < 0) {
      const err = new Error("Amount must be a non-negative integer in INR.");
      err.statusCode = 400;
      throw err;
    }
    payload.amount = amount;
  }

  if (input.earlyBirdAmount !== undefined) {
    if (input.earlyBirdAmount === null || input.earlyBirdAmount === "") {
      payload.earlyBirdAmount = null;
    } else {
      const eb = Number(input.earlyBirdAmount);
      if (!Number.isInteger(eb) || eb < 0) {
        const err = new Error(
          "Early-bird amount must be a non-negative integer in INR."
        );
        err.statusCode = 400;
        throw err;
      }
      payload.earlyBirdAmount = eb;
    }
  }

  if (input.earlyBirdClosingAt !== undefined) {
    payload.earlyBirdClosingAt = parseOptionalIsoDate(
      input.earlyBirdClosingAt,
      "Early-bird closing date"
    );
  }

  const effAmount = payload.amount !== undefined ? payload.amount : existing?.amount;
  const effEb =
    payload.earlyBirdAmount !== undefined
      ? payload.earlyBirdAmount
      : existing?.earlyBirdAmount;
  if (effEb !== null && effEb !== undefined && effEb > effAmount) {
    const err = new Error("Early-bird amount cannot exceed base amount.");
    err.statusCode = 400;
    throw err;
  }

  if (!partial || input.includedChildren !== undefined) {
    const incC = Number(input.includedChildren ?? 1);
    if (!Number.isInteger(incC) || incC < 0) {
      const err = new Error("includedChildren must be an integer >= 0.");
      err.statusCode = 400;
      throw err;
    }
    payload.includedChildren = incC;
  }

  if (!partial || input.includedAdults !== undefined) {
    const incA = Number(input.includedAdults ?? 0);
    if (!Number.isInteger(incA) || incA < 0) {
      const err = new Error("includedAdults must be an integer >= 0.");
      err.statusCode = 400;
      throw err;
    }
    payload.includedAdults = incA;
  }

  if (!partial || input.seatsPerUnit !== undefined) {
    const spu = Number(input.seatsPerUnit ?? 1);
    if (!Number.isInteger(spu) || spu < 1) {
      const err = new Error("seatsPerUnit must be an integer >= 1.");
      err.statusCode = 400;
      throw err;
    }
    payload.seatsPerUnit = spu;
  }

  const effChildren =
    payload.includedChildren !== undefined
      ? payload.includedChildren
      : Number(existing?.includedChildren ?? 1);
  const effAdults =
    payload.includedAdults !== undefined
      ? payload.includedAdults
      : Number(existing?.includedAdults ?? 0);
  const effSeats =
    payload.seatsPerUnit !== undefined
      ? payload.seatsPerUnit
      : Number(existing?.seatsPerUnit ?? 1);

  if (effChildren + effAdults < 1) {
    const err = new Error(
      "Pricing option must include at least 1 participant (includedChildren + includedAdults >= 1)."
    );
    err.statusCode = 400;
    throw err;
  }

  // W1.4 Seat Semantics Invariants
  const seatConsumingAdults = effSeats - effChildren;
  const observerAdults = effAdults - seatConsumingAdults;
  if (seatConsumingAdults < 0 || observerAdults < 0) {
    const err = new Error(
      "Invalid seat configuration: seatsPerUnit must be between includedChildren and (includedChildren + includedAdults)."
    );
    err.statusCode = 400;
    throw err;
  }

  if (input.batchId !== undefined) {
    if (input.batchId === null || input.batchId === "") {
      payload.batchId = null;
    } else {
      const bid = String(input.batchId).trim();
      if (!isValidAppwriteId(bid)) {
        const err = new Error("Invalid batchId.");
        err.statusCode = 400;
        throw err;
      }
      payload.batchId = bid;
    }
  }

  if (input.description !== undefined) {
    const desc = String(input.description || "").trim();
    payload.description = desc ? desc.slice(0, 500) : null;
  }

  if (!partial || input.isActive !== undefined) {
    payload.isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;
  }

  if (!partial || input.sortOrder !== undefined) {
    const order = Number(input.sortOrder ?? 0);
    payload.sortOrder = Number.isFinite(order) ? Math.round(order) : 0;
  }

  return payload;
}

export function calculateRegistrationPricingAndSeats({
  pricingOption,
  quantity = 1,
  now = new Date(),
}) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    const err = new Error("Quantity must be a positive integer.");
    err.statusCode = 400;
    throw err;
  }

  const includedChildren = Number(pricingOption.includedChildren ?? 1);
  const includedAdults = Number(pricingOption.includedAdults ?? 0);
  const seatsPerUnit = Number(pricingOption.seatsPerUnit ?? 1);

  const seatConsumingAdults = seatsPerUnit - includedChildren;
  const observerAdults = includedAdults - seatConsumingAdults;
  if (seatConsumingAdults < 0 || observerAdults < 0) {
    const err = new Error("Pricing option has inconsistent seat configuration.");
    err.statusCode = 500;
    throw err;
  }

  const childCount = includedChildren * qty;
  const adultCount = includedAdults * qty;
  const totalParticipants = childCount + adultCount;
  const seatsConsumed = seatsPerUnit * qty;

  if (seatsConsumed < 1 || seatsConsumed > MAX_SEATS_PER_REGISTRATION) {
    const err = new Error(
      `Total seats per registration must be between 1 and ${MAX_SEATS_PER_REGISTRATION}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const unitBase = Number(pricingOption.amount ?? 0);
  const hasEarlyBird =
    pricingOption.earlyBirdAmount !== null &&
    pricingOption.earlyBirdAmount !== undefined &&
    pricingOption.earlyBirdClosingAt !== null &&
    pricingOption.earlyBirdClosingAt !== undefined &&
    now < new Date(pricingOption.earlyBirdClosingAt);

  const unitFinal = hasEarlyBird ? Number(pricingOption.earlyBirdAmount) : unitBase;
  const baseAmountSnapshot = unitBase * qty;
  const finalAmountSnapshot = unitFinal * qty;
  const discountAmountSnapshot = Math.max(
    0,
    baseAmountSnapshot - finalAmountSnapshot
  );

  return {
    quantity: qty,
    childCount,
    adultCount,
    totalParticipants,
    seatsConsumed,
    seatConsumingAdults: seatConsumingAdults * qty,
    observerAdults: observerAdults * qty,
    pricingOptionId: pricingOption.$id,
    pricingTypeSnapshot: pricingOption.pricingType,
    pricingLabel: pricingOption.optionName,
    baseAmountSnapshot,
    discountAmountSnapshot,
    finalAmountSnapshot,
    currency: "INR",
    earlyBirdApplied: hasEarlyBird,
  };
}

export function validateParticipantsAndBatchRules({
  batch,
  childCount,
  adultCount,
  children = null,
  childName = "",
  childAge = null,
}) {
  const mode = String(batch?.parentParticipation || "").toLowerCase();
  if ((mode === "with_parents" || mode === "required") && adultCount < 1) {
    const err = new Error(
      "This batch requires at least one accompanying parent/adult."
    );
    err.statusCode = 400;
    throw err;
  }
  if ((mode === "independent" || mode === "not_applicable") && adultCount > 0) {
    const err = new Error(
      "This batch is for independent child participation without accompanying adults."
    );
    err.statusCode = 400;
    throw err;
  }

  let normalizedChildren = [];
  if (Array.isArray(children) && children.length > 0) {
    if (children.length !== childCount) {
      const err = new Error(
        `Expected ${childCount} child record(s), received ${children.length}.`
      );
      err.statusCode = 400;
      throw err;
    }
    normalizedChildren = children.map((c, idx) => {
      const name = String(c?.name || "").trim();
      const age = Number(c?.age);
      if (!name || name.length > 120) {
        const err = new Error(`Child #${idx + 1} name is required (max 120 chars).`);
        err.statusCode = 400;
        throw err;
      }
      if (!Number.isInteger(age) || age < 1 || age > 18) {
        const err = new Error(`Child #${idx + 1} age must be an integer between 1 and 18.`);
        err.statusCode = 400;
        throw err;
      }
      if (
        batch?.minimumAge !== null &&
        batch?.minimumAge !== undefined &&
        age < Number(batch.minimumAge)
      ) {
        const err = new Error(
          `Child #${idx + 1} age (${age}) is below the batch minimum age (${batch.minimumAge}).`
        );
        err.statusCode = 400;
        throw err;
      }
      if (
        batch?.maximumAge !== null &&
        batch?.maximumAge !== undefined &&
        age > Number(batch.maximumAge)
      ) {
        const err = new Error(
          `Child #${idx + 1} age (${age}) exceeds the batch maximum age (${batch.maximumAge}).`
        );
        err.statusCode = 400;
        throw err;
      }
      return { name, age };
    });
  } else if (childName || (childAge !== null && childAge !== undefined && childAge !== "")) {
    const name = String(childName || "").trim();
    const age = Number(childAge);
    if (!name || name.length > 120) {
      const err = new Error("Child name must be 1 to 120 characters.");
      err.statusCode = 400;
      throw err;
    }
    if (!Number.isInteger(age) || age < 1 || age > 18) {
      const err = new Error("Child age must be an integer between 1 and 18.");
      err.statusCode = 400;
      throw err;
    }
    if (
      batch?.minimumAge !== null &&
      batch?.minimumAge !== undefined &&
      age < Number(batch.minimumAge)
    ) {
      const err = new Error(
        `Child age (${age}) is below the batch minimum age (${batch.minimumAge}).`
      );
      err.statusCode = 400;
      throw err;
    }
    if (
      batch?.maximumAge !== null &&
      batch?.maximumAge !== undefined &&
      age > Number(batch.maximumAge)
    ) {
      const err = new Error(
        `Child age (${age}) exceeds the batch maximum age (${batch.maximumAge}).`
      );
      err.statusCode = 400;
      throw err;
    }
    normalizedChildren = [{ name, age }];
  }

  return {
    participants: normalizedChildren,
    participantsSnapshot:
      normalizedChildren.length > 0 ? JSON.stringify(normalizedChildren) : null,
    childName: normalizedChildren[0]?.name ?? null,
    childAge: normalizedChildren[0]?.age ?? null,
  };
}

export function validateCustomerInfo({ customerName, phone, email = "" }) {
  const name = String(customerName || "").trim();
  if (!name || name.length > 120) {
    const err = new Error("Please enter a valid participant or parent name.");
    err.statusCode = 400;
    throw err;
  }

  const cleanPhone = String(phone || "").trim();
  const phoneDigits = cleanPhone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    const err = new Error("Please enter a valid phone number.");
    err.statusCode = 400;
    throw err;
  }

  const cleanEmail = String(email || "").trim();
  if (cleanEmail && (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail))) {
    const err = new Error("Please enter a valid email address.");
    err.statusCode = 400;
    throw err;
  }

  return { name, cleanPhone, phoneDigits, cleanEmail };
}

export function computeDeterministicRegistrationId(
  workshopId,
  batchId,
  idempotencyKey
) {
  const cleanIdem = String(idempotencyKey || "").trim();
  if (!cleanIdem) return null;
  const scope = batchId ? `${workshopId}:${batchId}:${cleanIdem}` : `${workshopId}:${cleanIdem}`;
  return `reg-${crypto.createHash("sha256").update(scope).digest("hex").slice(0, 24)}`;
}

export function computeRequestFingerprint({
  workshopId,
  batchId = "",
  pricingOptionId = "",
  quantity = 1,
  childCount = 0,
  adultCount = 0,
  seatsConsumed = 1,
  participants = [],
  customerName = "",
  phoneDigits = "",
  email = "",
}) {
  const canonical = JSON.stringify({
    workshopId: String(workshopId || "").trim(),
    batchId: String(batchId || "").trim(),
    pricingOptionId: String(pricingOptionId || "").trim(),
    quantity: Number(quantity),
    childCount: Number(childCount),
    adultCount: Number(adultCount),
    seatsConsumed: Number(seatsConsumed),
    participants: (participants || []).map((p) => ({
      name: String(p.name || "").trim(),
      age: Number(p.age),
    })),
    customerName: String(customerName || "").trim(),
    phoneDigits: String(phoneDigits || "").replace(/\D/g, ""),
    email: String(email || "").trim().toLowerCase(),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export function isMatchingIdempotentRegistration(
  existing,
  {
    requestFingerprint,
    workshopId,
    batchId = null,
    seatsConsumed,
    phoneDigits,
  }
) {
  if (!existing) return false;
  if (existing.requestFingerprint) {
    return existing.requestFingerprint === requestFingerprint;
  }
  const existingPhoneDigits = String(existing.phone || "").replace(/\D/g, "");
  const existingSeats = Number(
    existing.seatsConsumed ?? existing.numberOfParticipants ?? 1
  );
  return (
    existing.workshopId === workshopId &&
    (existing.batchId || null) === (batchId || null) &&
    existingSeats === Number(seatsConsumed) &&
    existingPhoneDigits === phoneDigits
  );
}

