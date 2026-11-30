import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  calculateRegistrationPricingAndSeats,
  computeDeterministicRegistrationId,
  computeRegistrationAvailability,
  computeRequestFingerprint,
  computeWorkshopLifecycleStatus,
  validateBatchPayload,
  validateParticipantsAndBatchRules,
  validatePricingOptionPayload,
  validateWorkshopPayload,
} from "../src/lib/appwrite/workshopValidation.js";
import {
  addAdminWorkshopImage,
  cancelWorkshopRegistration,
  createAdminWorkshop,
  createPublicWorkshopRegistration,
  createWorkshopBatch,
  removeAdminWorkshopImage,
  updateWorkshopBatch,
} from "../src/lib/appwrite/workshops.js";
import { validateMediaFile } from "../src/lib/appwrite/storage.js";

function makeInMemoryTablesDB() {
  const store = new Map();
  const getTable = (t) => {
    if (!store.has(t)) store.set(t, new Map());
    return store.get(t);
  };
  let seq = 1;
  const txOps = new Map();

  return {
    store,
    async getRow({ tableId, rowId }) {
      const row = getTable(tableId).get(rowId);
      if (!row) {
        const err = new Error("Row not found");
        err.code = 404;
        throw err;
      }
      return { ...row };
    },
    async listRows({ tableId, queries = [] }) {
      let rows = [...getTable(tableId).values()].map((r) => ({ ...r }));
      for (const q of queries) {
        const str = String(q);
        if (str.includes('"method":"equal"') && str.includes('"attribute":"workshopId"')) {
          const parsed = JSON.parse(str);
          rows = rows.filter((r) => parsed.values.includes(r.workshopId));
        }
        if (str.includes('"method":"equal"') && str.includes('"attribute":"isActive"')) {
          const parsed = JSON.parse(str);
          rows = rows.filter((r) => parsed.values.includes(r.isActive));
        }
        if (str.includes('"method":"equal"') && str.includes('"attribute":"batchId"')) {
          const parsed = JSON.parse(str);
          rows = rows.filter((r) => parsed.values.includes(r.batchId));
        }
      }
      return { rows, total: rows.length };
    },
    async createRow({ tableId, rowId, data, transactionId }) {
      const id = rowId === "unique()" ? `row-${seq++}` : rowId;
      const tbl = getTable(tableId);
      const execute = () => {
        if (tbl.has(id)) {
          const err = new Error("Document already exists");
          err.code = 409;
          throw err;
        }
        if (tableId === "workshops") {
          for (const existing of tbl.values()) {
            if (existing.slug === data.slug) {
              const err = new Error("Duplicate slug");
              err.code = 409;
              throw err;
            }
          }
        }
        const row = { $id: id, $createdAt: new Date().toISOString(), ...data };
        tbl.set(id, row);
        return { ...row };
      };
      if (transactionId) {
        txOps.get(transactionId).push({ type: "create", tableId, id, execute });
        return { $id: id, ...data };
      }
      return execute();
    },
    async updateRow({ tableId, rowId, data, transactionId }) {
      const tbl = getTable(tableId);
      const execute = () => {
        const cur = tbl.get(rowId);
        if (!cur) {
          const err = new Error("Not found");
          err.code = 404;
          throw err;
        }
        const updated = { ...cur, ...data };
        tbl.set(rowId, updated);
        return { ...updated };
      };
      if (transactionId) {
        txOps.get(transactionId).push({ type: "update", tableId, rowId, execute });
        return { ...(tbl.get(rowId) || {}), ...data };
      }
      return execute();
    },
    async deleteRow({ tableId, rowId }) {
      getTable(tableId).delete(rowId);
      return { deleted: true };
    },
    async createTransaction() {
      const id = `tx-${seq++}`;
      txOps.set(id, []);
      return { $id: id };
    },
    async incrementRowColumn({ tableId, rowId, column, value, max, transactionId }) {
      const tbl = getTable(tableId);
      const execute = () => {
        const cur = tbl.get(rowId);
        const next = Number(cur[column] || 0) + Number(value);
        if (max !== undefined && next > max) {
          const err = new Error("Max limit exceeded");
          err.code = 400;
          throw err;
        }
        cur[column] = next;
        return { ...cur };
      };
      if (transactionId) {
        txOps.get(transactionId).push({ type: "inc", execute });
        return;
      }
      return execute();
    },
    async decrementRowColumn({ tableId, rowId, column, value, min = 0, transactionId }) {
      const tbl = getTable(tableId);
      const execute = () => {
        const cur = tbl.get(rowId);
        const next = Math.max(min, Number(cur[column] || 0) - Number(value));
        cur[column] = next;
        return { ...cur };
      };
      if (transactionId) {
        txOps.get(transactionId).push({ type: "dec", execute });
        return;
      }
      return execute();
    },
    async updateTransaction({ transactionId, commit, rollback }) {
      if (rollback) {
        txOps.delete(transactionId);
        return;
      }
      if (commit) {
        const ops = txOps.get(transactionId) || [];
        for (const op of ops) {
          op.execute();
        }
        txOps.delete(transactionId);
      }
    },
  };
}

test("1-2. Workshop validation, lifecycle sync, and slug uniqueness", async () => {
  assert.throws(
    () =>
      validateWorkshopPayload({
        title: "Woodworking",
        description: "Fun",
        location: "Studio",
        eventDate: "2027-01-10",
        startTime: "2:00 PM",
        endTime: "10:00 AM",
        price: 500,
        capacity: 10,
      }),
    /End time must be later/
  );

  assert.throws(
    () =>
      validateWorkshopPayload({
        title: "Woodworking",
        description: "Fun",
        location: "Studio",
        eventDate: "2027-01-10",
        startTime: "10:00 AM",
        endTime: "12:00 PM",
        price: 500,
        capacity: 10,
        googleMapsUrl: "ftp://bad.example.com",
      }),
    /http or https/
  );

  const cancelled = validateWorkshopPayload({
    title: "Cancelled WS",
    description: "Desc",
    location: "Studio",
    eventDate: "2027-01-10",
    startTime: "10:00 AM",
    endTime: "12:00 PM",
    price: 500,
    capacity: 10,
    status: "cancelled",
    published: true,
  });
  assert.equal(cancelled.published, false);
  assert.equal(cancelled.status, "cancelled");

  const db = makeInMemoryTablesDB();
  await createAdminWorkshop(
    {
      title: "Carving 101",
      slug: "carving-101",
      description: "Desc",
      location: "Studio",
      eventDate: "2027-01-10",
      startTime: "10:00 AM",
      endTime: "12:00 PM",
      price: 500,
      capacity: 10,
    },
    { tablesDBOverride: db }
  );

  await assert.rejects(
    () =>
      createAdminWorkshop(
        {
          title: "Carving 101",
          slug: "carving-101",
          description: "Desc",
          location: "Studio",
          eventDate: "2027-01-10",
          startTime: "10:00 AM",
          endTime: "12:00 PM",
          price: 500,
          capacity: 10,
        },
        { tablesDBOverride: db }
      ),
    (err) => err.statusCode === 409
  );
});

test("3-4 & 16-17. Batch validation, max 10 active, capacity increase allowed, reduction rejected", async () => {
  assert.throws(
    () =>
      validateBatchPayload({
        batchName: "Bad Age",
        startTime: "10:00 AM",
        endTime: "12:00 PM",
        minimumAge: 8,
        maximumAge: 5,
        capacity: 10,
      }),
    /Minimum age cannot exceed/
  );

  assert.throws(
    () =>
      validateBatchPayload({
        batchName: "Client Seats",
        startTime: "10:00 AM",
        endTime: "12:00 PM",
        capacity: 10,
        seatsBooked: 5,
      }),
    /seatsBooked cannot be set/
  );

  const db = makeInMemoryTablesDB();
  const ws = await createAdminWorkshop(
    {
      title: "Multi Batch",
      description: "Desc",
      location: "Studio",
      eventDate: "2027-02-01",
      startTime: "10:00 AM",
      endTime: "5:00 PM",
      price: 500,
      capacity: 10,
    },
    { tablesDBOverride: db }
  );

  let firstBatch;
  for (let i = 1; i <= 10; i++) {
    const b = await createWorkshopBatch(
      ws.$id,
      {
        batchName: `Batch ${i}`,
        startTime: "10:00 AM",
        endTime: "12:00 PM",
        capacity: 10,
      },
      { tablesDBOverride: db }
    );
    if (i === 1) firstBatch = b;
  }

  await assert.rejects(
    () =>
      createWorkshopBatch(
        ws.$id,
        {
          batchName: "Batch 11",
          startTime: "10:00 AM",
          endTime: "12:00 PM",
          capacity: 10,
        },
        { tablesDBOverride: db }
      ),
    /Maximum of 10 active batches/
  );

  // Capacity increase allowed
  const increased = await updateWorkshopBatch(
    ws.$id,
    firstBatch.$id,
    { capacity: 15 },
    { tablesDBOverride: db }
  );
  assert.equal(increased.capacity, 15);

  // Capacity reduction prohibited (W1.4)
  await assert.rejects(
    () =>
      updateWorkshopBatch(
        ws.$id,
        firstBatch.$id,
        { capacity: 12 },
        { tablesDBOverride: db }
      ),
    (err) => err.statusCode === 409 && /cannot be reduced/i.test(err.message)
  );
});

test("5-6 & 9. Pricing validation, observer adult seats, and early-bird calculations", () => {
  // Invalid: seatsPerUnit < includedChildren
  assert.throws(
    () =>
      validatePricingOptionPayload({
        optionName: "Bad",
        pricingType: "per_child",
        amount: 500,
        includedChildren: 2,
        includedAdults: 0,
        seatsPerUnit: 1,
      }),
    /seatsPerUnit must be between/
  );

  // Observer adult package: 1 child + 1 observer adult = 1 physical seat
  const obsPkg = validatePricingOptionPayload({
    optionName: "Child + Observer Adult",
    pricingType: "per_child",
    amount: 800,
    earlyBirdAmount: 650,
    earlyBirdClosingAt: "2027-01-01T00:00:00.000Z",
    includedChildren: 1,
    includedAdults: 1,
    seatsPerUnit: 1,
  });

  const calcEarly = calculateRegistrationPricingAndSeats({
    pricingOption: { $id: "p1", ...obsPkg },
    quantity: 1,
    now: new Date("2026-12-01T00:00:00.000Z"),
  });
  assert.equal(calcEarly.childCount, 1);
  assert.equal(calcEarly.adultCount, 1);
  assert.equal(calcEarly.totalParticipants, 2);
  assert.equal(calcEarly.seatsConsumed, 1);
  assert.equal(calcEarly.seatConsumingAdults, 0);
  assert.equal(calcEarly.observerAdults, 1);
  assert.equal(calcEarly.baseAmountSnapshot, 800);
  assert.equal(calcEarly.discountAmountSnapshot, 150);
  assert.equal(calcEarly.finalAmountSnapshot, 650);
  assert.equal(calcEarly.currency, "INR");

  const calcRegular = calculateRegistrationPricingAndSeats({
    pricingOption: { $id: "p1", ...obsPkg },
    quantity: 2,
    now: new Date("2027-02-01T00:00:00.000Z"),
  });
  assert.equal(calcRegular.totalParticipants, 4);
  assert.equal(calcRegular.seatsConsumed, 2);
  assert.equal(calcRegular.finalAmountSnapshot, 1600);
  assert.equal(calcRegular.discountAmountSnapshot, 0);
});

test("7-8. Age restrictions and parent participation rules", () => {
  const batchYoung = {
    minimumAge: 3,
    maximumAge: 6,
    parentParticipation: "with_parents",
  };
  assert.throws(
    () =>
      validateParticipantsAndBatchRules({
        batch: batchYoung,
        childCount: 1,
        adultCount: 0,
        children: [{ name: "Aarav", age: 5 }],
      }),
    /requires at least one accompanying parent/
  );

  assert.throws(
    () =>
      validateParticipantsAndBatchRules({
        batch: batchYoung,
        childCount: 1,
        adultCount: 1,
        children: [{ name: "Aarav", age: 8 }],
      }),
    /exceeds the batch maximum age/
  );

  const batchIndependent = {
    minimumAge: 7,
    maximumAge: null,
    parentParticipation: "independent",
  };
  assert.throws(
    () =>
      validateParticipantsAndBatchRules({
        batch: batchIndependent,
        childCount: 1,
        adultCount: 1,
        children: [{ name: "Diya", age: 9 }],
      }),
    /independent child participation/
  );
});

test("10-15 & 18. Registration, idempotency, conflict 409, cancellation, and inactive batch", async () => {
  const db = makeInMemoryTablesDB();
  const ws = await createAdminWorkshop(
    {
      title: "Toy Making",
      description: "Desc",
      location: "Studio",
      eventDate: "2027-03-10T00:00:00.000Z",
      startTime: "10:00 AM",
      endTime: "1:00 PM",
      price: 1000,
      capacity: 10,
      published: true,
      status: "upcoming",
    },
    { tablesDBOverride: db }
  );

  const batch = await createWorkshopBatch(
    ws.$id,
    {
      batchName: "Morning",
      eventDate: "2027-03-10T00:00:00.000Z",
      startTime: "10:00 AM",
      endTime: "1:00 PM",
      minimumAge: 3,
      maximumAge: 6,
      parentParticipation: "with_parents",
      capacity: 4,
    },
    { tablesDBOverride: db }
  );

  const pricing = await db.createRow({
    tableId: "workshop_pricing_options",
    rowId: "price-combo",
    data: {
      workshopId: ws.$id,
      batchId: batch.$id,
      optionName: "Child + Parent Combo",
      pricingType: "child_parent_combo",
      amount: 1500,
      includedChildren: 1,
      includedAdults: 1,
      seatsPerUnit: 2,
      isActive: true,
    },
  });

  const idemKey = "11111111-1111-4111-8111-111111111111";
  const reg = await createPublicWorkshopRegistration({
    workshopId: ws.$id,
    batchId: batch.$id,
    pricingOptionId: pricing.$id,
    quantity: 1,
    children: [{ name: "Aarav", age: 5 }],
    customerName: "Priya",
    phone: "+91 9876543210",
    email: "priya@example.com",
    idempotencyKey: idemKey,
    tablesDBOverride: db,
  });

  assert.equal(reg.seatsConsumed, 2);
  assert.equal(reg.totalParticipants, 2);
  assert.equal(reg.finalAmountSnapshot, 1500);
  assert.equal("requestFingerprint" in reg, false);

  const batchAfter = await db.getRow({ tableId: "workshop_batches", rowId: batch.$id });
  assert.equal(batchAfter.seatsBooked, 2);

  // Identical retry -> idempotentReplay: true, no extra seats
  const replay = await createPublicWorkshopRegistration({
    workshopId: ws.$id,
    batchId: batch.$id,
    pricingOptionId: pricing.$id,
    quantity: 1,
    children: [{ name: "Aarav", age: 5 }],
    customerName: "Priya",
    phone: "+91 9876543210",
    email: "priya@example.com",
    idempotencyKey: idemKey,
    tablesDBOverride: db,
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.id, reg.id);
  const batchAfterReplay = await db.getRow({ tableId: "workshop_batches", rowId: batch.$id });
  assert.equal(batchAfterReplay.seatsBooked, 2);

  // Changed payload with same idempotencyKey -> 409 Conflict
  await assert.rejects(
    () =>
      createPublicWorkshopRegistration({
        workshopId: ws.$id,
        batchId: batch.$id,
        pricingOptionId: pricing.$id,
        quantity: 1,
        children: [{ name: "Diya", age: 4 }],
        customerName: "Priya",
        phone: "+91 9876543210",
        idempotencyKey: idemKey,
        tablesDBOverride: db,
      }),
    (err) => err.statusCode === 409
  );

  // Cancellation -> releases 2 seats
  const cancelled = await cancelWorkshopRegistration(ws.$id, reg.id, {
    tablesDBOverride: db,
  });
  assert.equal(cancelled.status, "CANCELLED");
  const batchAfterCancel = await db.getRow({ tableId: "workshop_batches", rowId: batch.$id });
  assert.equal(batchAfterCancel.seatsBooked, 0);

  // Duplicate cancellation -> idempotent, stays 0
  await cancelWorkshopRegistration(ws.$id, reg.id, { tablesDBOverride: db });
  const batchAfterDupCancel = await db.getRow({ tableId: "workshop_batches", rowId: batch.$id });
  assert.equal(batchAfterDupCancel.seatsBooked, 0);

  // Inactive batch rejection
  await updateWorkshopBatch(ws.$id, batch.$id, { isActive: false }, { tablesDBOverride: db });
  await assert.rejects(
    () =>
      createPublicWorkshopRegistration({
        workshopId: ws.$id,
        batchId: batch.$id,
        pricingOptionId: pricing.$id,
        quantity: 1,
        children: [{ name: "Aarav", age: 5 }],
        customerName: "Priya",
        phone: "+91 9876543210",
        tablesDBOverride: db,
      }),
    /currently closed/
  );
});

test("19. Image MIME/size validation and retry-safe cleanupStatus removal", async () => {
  assert.throws(
    () =>
      validateMediaFile({
        file: {
          name: "bad.svg",
          type: "image/svg+xml",
          size: 1024,
          arrayBuffer: async () => new ArrayBuffer(8),
        },
        category: "workshop",
      }),
    /Unsupported image type/
  );

  assert.throws(
    () =>
      validateMediaFile({
        file: {
          name: "huge.jpg",
          type: "image/jpeg",
          size: 6 * 1024 * 1024,
          arrayBuffer: async () => new ArrayBuffer(8),
        },
        category: "workshop",
      }),
    /5 MB/
  );

  const db = makeInMemoryTablesDB();
  const ws = await createAdminWorkshop(
    {
      title: "Img WS",
      description: "Desc",
      location: "Studio",
      eventDate: "2027-03-10T00:00:00.000Z",
      startTime: "10:00 AM",
      endTime: "1:00 PM",
      price: 500,
      capacity: 10,
    },
    { tablesDBOverride: db }
  );

  const img = await addAdminWorkshopImage({
    workshopId: ws.$id,
    file: {},
    imageType: "featured",
    isPrimary: true,
    tablesDBOverride: db,
    uploadMediaFileOverride: async () => ({ fileId: "wrk-test123456" }),
    deleteMediaFileOverride: async () => {},
  });
  assert.equal(img.cleanupStatus, "active");

  // Simulate Storage failure on remove -> row retained as pending_delete
  await assert.rejects(
    () =>
      removeAdminWorkshopImage({
        workshopId: ws.$id,
        imageRowId: img.$id,
        tablesDBOverride: db,
        deleteMediaFileOverride: async () => {
          const err = new Error("Storage unavailable");
          err.code = 503;
          throw err;
        },
      }),
    /cleanup failed/
  );
  const pendingRow = await db.getRow({ tableId: "workshop_images", rowId: img.$id });
  assert.equal(pendingRow.cleanupStatus, "pending_delete");

  // Retry succeeds and deletes DB row
  const res = await removeAdminWorkshopImage({
    workshopId: ws.$id,
    imageRowId: img.$id,
    tablesDBOverride: db,
    deleteMediaFileOverride: async () => {},
  });
  assert.equal(res.deleted, true);
});

test("20. Admin workshop routes enforce requireAdmin authentication", () => {
  const routes = [
    "src/app/api/admin/workshops/route.js",
    "src/app/api/admin/workshops/[id]/route.js",
    "src/app/api/admin/workshops/[id]/batches/route.js",
    "src/app/api/admin/workshops/[id]/batches/[batchId]/route.js",
    "src/app/api/admin/workshops/[id]/pricing/route.js",
    "src/app/api/admin/workshops/[id]/pricing/[pricingId]/route.js",
    "src/app/api/admin/workshops/[id]/images/route.js",
    "src/app/api/admin/workshops/[id]/registrations/route.js",
    "src/app/api/admin/workshops/[id]/registrations/[registrationId]/route.js",
  ];
  for (const rel of routes) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.ok(src.includes("requireAdmin("), `${rel} must enforce requireAdmin`);
  }
});

test("Lifecycle & registration availability calculation", () => {
  const ws = {
    published: true,
    status: "upcoming",
    showRegistrationButton: true,
    registrationOpenAt: "2027-01-01T00:00:00.000Z",
    registrationCloseAt: "2027-01-10T00:00:00.000Z",
    eventDate: "2027-01-12T00:00:00.000Z",
  };
  const batches = [
    { isActive: true, capacity: 5, seatsBooked: 5, eventDate: "2027-01-12T00:00:00.000Z" },
  ];
  assert.equal(
    computeWorkshopLifecycleStatus(ws, batches, new Date("2026-12-20T00:00:00.000Z")),
    "Upcoming"
  );
  assert.equal(
    computeRegistrationAvailability(ws, batches, new Date("2026-12-20T00:00:00.000Z")),
    "Not Open"
  );
  assert.equal(
    computeRegistrationAvailability(ws, batches, new Date("2027-01-05T00:00:00.000Z")),
    "Fully Booked"
  );
  assert.equal(
    computeRegistrationAvailability(ws, [{ ...batches[0], seatsBooked: 2 }], new Date("2027-01-05T00:00:00.000Z")),
    "Open"
  );
  assert.equal(
    computeRegistrationAvailability(ws, batches, new Date("2027-01-11T00:00:00.000Z")),
    "Closed"
  );
});

