import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PRICING_PACKAGE_PRESETS,
  WORKSHOP_CATEGORIES,
  adminApiRequest,
  computeDisplaySeatBreakdown,
  slugifyWorkshopTitle,
} from "../src/lib/adminWorkshopsClient.js";
import { fetchWorkshopRegistrations } from "../src/lib/adminWorkshopRegistrationsClient.js";

test("W4: PRICING_PACKAGE_PRESETS and computeDisplaySeatBreakdown match all 5 W1.4 examples", () => {
  assert.equal(PRICING_PACKAGE_PRESETS.length, 5);
  assert.equal(WORKSHOP_CATEGORIES.length, 5);

  const expected = {
    one_child: { seatConsumingAdults: 0, observerAdults: 0, seatsPerUnit: 1 },
    one_child_seated_parent: { seatConsumingAdults: 1, observerAdults: 0, seatsPerUnit: 2 },
    two_children_one_parent: { seatConsumingAdults: 1, observerAdults: 0, seatsPerUnit: 3 },
    two_children_two_parents: { seatConsumingAdults: 2, observerAdults: 0, seatsPerUnit: 4 },
    one_child_observer_adult: { seatConsumingAdults: 0, observerAdults: 1, seatsPerUnit: 1 },
  };

  for (const preset of PRICING_PACKAGE_PRESETS) {
    const b = computeDisplaySeatBreakdown(preset);
    assert.equal(b.isValid, true, `${preset.id} should be valid`);
    assert.equal(b.seatConsumingAdults, expected[preset.id].seatConsumingAdults);
    assert.equal(b.observerAdults, expected[preset.id].observerAdults);
    assert.equal(b.seatsPerUnit, expected[preset.id].seatsPerUnit);
  }

  const invalid = computeDisplaySeatBreakdown({
    includedChildren: 2,
    includedAdults: 0,
    seatsPerUnit: 1,
  });
  assert.equal(invalid.isValid, false);
});

test("W4: slugifyWorkshopTitle normalizes titles cleanly", () => {
  assert.equal(
    slugifyWorkshopTitle("  Parent & Child Woodworking!  "),
    "parent-child-woodworking"
  );
});

test("W4: adminApiRequest handles 401/403 unauthorized, 409 conflict, and network errors", async () => {
  const unauth = await adminApiRequest("/api/admin/workshops", {
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401 }),
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.unauthorized, true);

  const conflict = await adminApiRequest("/api/admin/workshops", {
    method: "POST",
    body: { slug: "dup" },
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: false, error: "Slug exists" }), { status: 409 }),
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);

  const netErr = await adminApiRequest("/api/admin/workshops", {
    fetchImpl: async () => {
      throw new Error("ECONNRESET");
    },
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.networkError, true);
});

test("W4: fetchWorkshopRegistrations passes batchId/cursor/limit and preserves summary", async () => {
  let calledUrl = "";
  const res = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    batchId: "batch-2",
    search: "Priya",
    status: "CONFIRMED",
    cursor: "reg-10",
    limit: 25,
    fetchImpl: async (url) => {
      calledUrl = url;
      return new Response(
        JSON.stringify({
          ok: true,
          registrations: [{ $id: "reg-11", customerName: "Priya" }],
          summary: { registrationCount: 1, totalParticipants: 2, seatsBooked: 2 },
          nextCursor: null,
          hasMore: false,
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(res.ok, true);
  assert.ok(calledUrl.includes("batchId=batch-2"));
  assert.ok(calledUrl.includes("cursor=reg-10"));
  assert.ok(calledUrl.includes("limit=25"));
  assert.equal(res.summary.seatsBooked, 2);
});

test("W4: Admin UI pages and components exist and enforce required W4 features", () => {
  const mustExist = [
    "src/app/admin/workshops/page.js",
    "src/app/admin/workshops/new/page.js",
    "src/app/admin/workshops/[id]/page.js",
    "src/components/AdminWorkshopsClient.js",
    "src/components/admin/workshops/AdminWorkshopEditorClient.js",
    "src/components/admin/workshops/WorkshopImagesManager.js",
    "src/components/admin/workshops/WorkshopBatchesManager.js",
    "src/components/admin/workshops/WorkshopPricingManager.js",
    "src/components/admin/workshops/WorkshopRegistrationsManager.js",
  ];
  for (const rel of mustExist) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `${rel} missing`);
  }

  const batchesSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/workshops/WorkshopBatchesManager.js"),
    "utf8"
  );
  assert.ok(batchesSrc.includes("Capacity cannot be reduced"));
  assert.ok(batchesSrc.includes("/10 active"));

  const editorSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/workshops/AdminWorkshopEditorClient.js"),
    "utf8"
  );
  assert.ok(editorSrc.includes("beforeunload"));
  assert.ok(editorSrc.includes("incompleteForPublish"));
});

