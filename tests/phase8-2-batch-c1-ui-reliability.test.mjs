import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  createInitialMediaPickerState,
  fetchMediaPickerPage,
  mergeUniqueMediaFiles,
} from "../src/lib/adminMediaPickerClient.js";
import { fetchWorkshopRegistrations } from "../src/lib/adminWorkshopRegistrationsClient.js";

// ---------------------------------------------------------------------------
// Fix A: Instagram Media Picker Pagination
// ---------------------------------------------------------------------------

test("fetchMediaPickerPage loads initial page, appends subsequent page, deduplicates, and reaches end of results", async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (!url.includes("cursor=")) {
      return new Response(
        JSON.stringify({
          ok: true,
          files: [
            { fileId: "igg-1", name: "one.jpg" },
            { fileId: "igg-2", name: "two.jpg" },
          ],
          nextCursor: "igg-2",
          hasMore: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({
        ok: true,
        files: [
          { fileId: "igg-2", name: "two-dup.jpg" }, // duplicate should be ignored
          { fileId: "igg-3", name: "three.jpg" },
        ],
        nextCursor: null,
        hasMore: false,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  // 1. Initial load
  const initial = createInitialMediaPickerState();
  const page1 = await fetchMediaPickerPage({
    state: initial,
    category: "instagram",
    limit: 2,
    append: false,
    fetchImpl: mockFetch,
  });

  assert.equal(page1.ok, true);
  assert.equal(page1.nextState.files.length, 2);
  assert.equal(page1.nextState.nextCursor, "igg-2");
  assert.equal(page1.nextState.hasMore, true);

  // Selected media value remains valid across page appends
  const selectedFileId = "igg-1";

  // 2. Append subsequent page
  const page2 = await fetchMediaPickerPage({
    state: page1.nextState,
    category: "instagram",
    limit: 2,
    append: true,
    fetchImpl: mockFetch,
  });

  assert.equal(page2.ok, true);
  assert.deepEqual(
    page2.nextState.files.map((f) => f.fileId),
    ["igg-1", "igg-2", "igg-3"]
  );
  assert.equal(
    page2.nextState.files.some((f) => f.fileId === selectedFileId),
    true
  );
  assert.equal(page2.nextState.nextCursor, null);
  assert.equal(page2.nextState.hasMore, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].includes("cursor=igg-2"), true);

  // 3. End-of-results: further append is skipped
  const page3 = await fetchMediaPickerPage({
    state: page2.nextState,
    category: "instagram",
    limit: 2,
    append: true,
    fetchImpl: mockFetch,
  });
  assert.equal(page3.skipped, true);
  assert.equal(calls.length, 2);
});

test("fetchMediaPickerPage prevents simultaneous pagination requests and handles empty results", async () => {
  const inFlightState = {
    ...createInitialMediaPickerState(),
    loadingMore: true,
    nextCursor: "igg-1",
    hasMore: true,
  };
  let fetchCalled = false;
  const skipped = await fetchMediaPickerPage({
    state: inFlightState,
    append: true,
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response("{}");
    },
  });
  assert.equal(skipped.skipped, true);
  assert.equal(fetchCalled, false);

  const emptyRes = await fetchMediaPickerPage({
    state: createInitialMediaPickerState(),
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ ok: true, files: [], nextCursor: null, hasMore: false }),
        { status: 200 }
      ),
  });
  assert.equal(emptyRes.ok, true);
  assert.equal(emptyRes.nextState.files.length, 0);
  assert.equal(emptyRes.nextState.hasMore, false);
  assert.equal(emptyRes.nextState.initialized, true);
});

test("fetchMediaPickerPage preserves loaded files on API failure and supports retry; resets cursor on filter change", async () => {
  const stateAfterPage1 = {
    files: [{ fileId: "igg-1", name: "one.jpg" }],
    nextCursor: "igg-1",
    hasMore: true,
    loading: false,
    loadingMore: false,
    error: "",
    initialized: true,
  };

  // Failure on append preserves existing files and cursor
  const failed = await fetchMediaPickerPage({
    state: stateAfterPage1,
    append: true,
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: false, error: "Internal stack trace" }), {
        status: 500,
      }),
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.nextState.files.length, 1);
  assert.equal(failed.nextState.nextCursor, "igg-1");
  assert.equal(failed.nextState.error.includes("Internal stack trace"), false);

  // Retry succeeds
  const retried = await fetchMediaPickerPage({
    state: failed.nextState,
    append: true,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          files: [{ fileId: "igg-2", name: "two.jpg" }],
          nextCursor: null,
          hasMore: false,
        }),
        { status: 200 }
      ),
  });
  assert.equal(retried.ok, true);
  assert.equal(retried.nextState.error, "");
  assert.equal(retried.nextState.files.length, 2);

  // Resetting state on filter/category change starts without cursor
  let seenUrl = "";
  await fetchMediaPickerPage({
    state: createInitialMediaPickerState(),
    category: "product",
    append: false,
    fetchImpl: async (url) => {
      seenUrl = url;
      return new Response(
        JSON.stringify({ ok: true, files: [], nextCursor: null, hasMore: false }),
        { status: 200 }
      );
    },
  });
  assert.equal(seenUrl.includes("category=product"), true);
  assert.equal(seenUrl.includes("cursor="), false);
});

test("mergeUniqueMediaFiles preserves order and deduplicates by fileId", () => {
  const merged = mergeUniqueMediaFiles(
    [{ fileId: "a" }, { fileId: "b" }],
    [{ fileId: "b" }, { fileId: "c" }]
  );
  assert.deepEqual(
    merged.map((m) => m.fileId),
    ["a", "b", "c"]
  );
});

// ---------------------------------------------------------------------------
// Fix B: Workshop Registration Modal Error Handling
// ---------------------------------------------------------------------------

test("fetchWorkshopRegistrations handles success, empty, HTTP error, network failure, and retry retention", async () => {
  // 1. Success
  const okRes = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    search: "asha",
    status: "CONFIRMED",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          registrations: [{ $id: "reg-1", customerName: "Asha" }],
        }),
        { status: 200 }
      ),
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.error, "");
  assert.equal(okRes.registrations.length, 1);

  // 2. Empty registrations
  const emptyRes = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: true, registrations: [] }), { status: 200 }),
  });
  assert.equal(emptyRes.ok, true);
  assert.equal(emptyRes.registrations.length, 0);

  // 3. HTTP 500 retains existing registrations and returns safe error
  const httpErr = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    currentRegistrations: okRes.registrations,
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: false, error: "Appwrite stack" }), {
        status: 500,
      }),
  });
  assert.equal(httpErr.ok, false);
  assert.equal(httpErr.registrations.length, 1);
  assert.equal(httpErr.error.includes("Appwrite stack"), false);

  // 4. Network error retains existing registrations
  const netErr = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    currentRegistrations: okRes.registrations,
    fetchImpl: async () => {
      throw new Error("ECONNRESET");
    },
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.registrations.length, 1);
  assert.equal(netErr.error.includes("ECONNRESET"), false);

  // 5. Retry clears error
  const retryOk = await fetchWorkshopRegistrations({
    workshopId: "ws-1",
    currentRegistrations: netErr.registrations,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          registrations: [{ $id: "reg-1", customerName: "Asha" }],
        }),
        { status: 200 }
      ),
  });
  assert.equal(retryOk.ok, true);
  assert.equal(retryOk.error, "");
});

test("AdminInstagramClient and AdminWorkshopsClient wire up media pagination, regError, retry, and workshop-switch reset", () => {
  const igSrc = fs.readFileSync(
    new URL("../src/components/AdminInstagramClient.js", import.meta.url),
    "utf8"
  );
  assert.equal(igSrc.includes("fetchMediaPickerPage"), true);
  assert.equal(igSrc.includes("Load more media"), true);
  assert.equal(igSrc.includes("mediaInFlightRef.current"), true);

  const wsSrc = fs.readFileSync(
    new URL("../src/components/admin/workshops/WorkshopRegistrationsManager.js", import.meta.url),
    "utf8"
  );
  assert.equal(wsSrc.includes("fetchWorkshopRegistrations"), true);
  assert.equal(wsSrc.includes("regRequestSeqRef"), true);
  assert.equal(wsSrc.includes("reset: true"), true);
  assert.equal(wsSrc.includes("regError"), true);
});

