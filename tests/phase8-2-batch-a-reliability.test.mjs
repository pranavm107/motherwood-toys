import assert from "node:assert/strict";
import test from "node:test";
import { appwriteConfig } from "../src/lib/appwrite/config.js";
import {
  AppwriteReadTimeoutError,
  withReadTimeout,
} from "../src/lib/appwrite/readTimeout.js";
import { deleteAdminWorkshop } from "../src/lib/appwrite/workshops.js";

// ---------------------------------------------------------------------------
// Part A (R-01): withReadTimeout() Verification
// ---------------------------------------------------------------------------

test("withReadTimeout resolves on fast operations and rejects on ordinary operation errors", async () => {
  const ok = await withReadTimeout(async () => "ok", {
    timeoutMs: 100,
    operation: "test.ok",
  });
  assert.equal(ok, "ok");

  await assert.rejects(
    () =>
      withReadTimeout(
        async () => {
          throw new Error("ordinary failure");
        },
        { timeoutMs: 100, operation: "test.fail" }
      ),
    /ordinary failure/
  );
});

test("withReadTimeout rejects with AppwriteReadTimeoutError on timeout and emits zero unhandledRejection events on late rejection", async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);

  try {
    let rejectDeferred;
    const deferred = new Promise((_, reject) => {
      rejectDeferred = reject;
    });

    await assert.rejects(
      () => withReadTimeout(deferred, { timeoutMs: 15, operation: "test.late" }),
      (err) =>
        err instanceof AppwriteReadTimeoutError &&
        err.code === "APPWRITE_READ_TIMEOUT"
    );

    // Reject the underlying promise AFTER timeout has already fired
    rejectDeferred(new Error("late upstream rejection"));
    await new Promise((r) => setTimeout(r, 30));

    assert.equal(unhandled.length, 0);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

// ---------------------------------------------------------------------------
// Part B (R-02): deleteAdminWorkshop() Reliability & Ordering
// ---------------------------------------------------------------------------

function makeMockAppwrite({
  workshop = { $id: "ws-1", imageFileId: "wrk-img1" },
  registrations = [],
  failWorkshopDelete = false,
  failRegIds = new Set(),
  failStorageDelete = false,
} = {}) {
  const state = {
    workshopDeleted: !workshop,
    registrations: [...registrations],
    deletedFiles: [],
    callLog: [],
  };

  const tablesDBOverride = {
    async getRow({ tableId, rowId }) {
      state.callLog.push(`getRow:${tableId}:${rowId}`);
      if (tableId === appwriteConfig.workshopsTableId && !state.workshopDeleted && workshop?.$id === rowId) {
        return workshop;
      }
      const err = new Error("Not found");
      err.code = 404;
      throw err;
    },
    async listRows({ tableId, queries = [] }) {
      state.callLog.push(`listRows:${tableId}`);
      if (tableId !== appwriteConfig.workshopRegistrationsTableId) {
        return { rows: [] };
      }
      let cursorId = null;
      let limit = 100;
      for (const q of queries) {
        const s = String(q);
        const cursorMatch = s.match(/cursorAfter\("([^"]+)"\)/) || s.match(/"values":\["([^"]+)"\]/);
        if (s.includes("cursorAfter") && cursorMatch) cursorId = cursorMatch[1];
        const limitMatch = s.match(/limit\((\d+)\)/) || s.match(/"method":"limit","values":\[(\d+)\]/);
        if (limitMatch) limit = Number(limitMatch[1]);
      }
      let startIdx = 0;
      if (cursorId) {
        const idx = state.registrations.findIndex((r) => r.$id === cursorId);
        startIdx = idx >= 0 ? idx + 1 : state.registrations.length;
      }
      return { rows: state.registrations.slice(startIdx, startIdx + limit) };
    },
    async deleteRow({ tableId, rowId }) {
      state.callLog.push(`deleteRow:${tableId}:${rowId}`);
      if (tableId === appwriteConfig.workshopsTableId) {
        if (failWorkshopDelete) {
          const err = new Error("DB delete failed");
          err.code = 503;
          throw err;
        }
        if (state.workshopDeleted) {
          const err = new Error("Not found");
          err.code = 404;
          throw err;
        }
        state.workshopDeleted = true;
        return;
      }
      if (tableId === appwriteConfig.workshopRegistrationsTableId) {
        if (failRegIds.has(rowId)) {
          const err = new Error("Reg delete failed");
          err.code = 503;
          throw err;
        }
        const idx = state.registrations.findIndex((r) => r.$id === rowId);
        if (idx === -1) {
          const err = new Error("Not found");
          err.code = 404;
          throw err;
        }
        state.registrations.splice(idx, 1);
      }
    },
  };

  const deleteMediaFileOverride = async (fileId) => {
    state.callLog.push(`deleteFile:${fileId}`);
    if (failStorageDelete) {
      const err = new Error("Storage delete failed");
      err.code = 503;
      throw err;
    }
    state.deletedFiles.push(fileId);
  };

  return { state, tablesDBOverride, deleteMediaFileOverride };
}

test("deleteAdminWorkshop succeeds with zero registrations and deletes workshop before storage file", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockAppwrite({
    workshop: { $id: "ws-1", imageFileId: "wrk-img1" },
    registrations: [],
  });

  const res = await deleteAdminWorkshop("ws-1", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });

  assert.deepEqual(res, { deleted: true, id: "ws-1", deletedRegistrations: 0 });
  assert.equal(state.workshopDeleted, true);
  assert.deepEqual(state.deletedFiles, ["wrk-img1"]);

  const wsIdx = state.callLog.indexOf(`deleteRow:${appwriteConfig.workshopsTableId}:ws-1`);
  const fileIdx = state.callLog.indexOf("deleteFile:wrk-img1");
  assert.ok(wsIdx >= 0 && fileIdx > wsIdx);
});

test("deleteAdminWorkshop cursor-paginates and deletes >200 registrations before storage file", async () => {
  const regs = Array.from({ length: 250 }, (_, i) => ({
    $id: `reg-${i + 1}`,
    workshopId: "ws-big",
  }));

  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockAppwrite({
    workshop: { $id: "ws-big", imageFileId: "wrk-big" },
    registrations: regs,
  });

  const res = await deleteAdminWorkshop("ws-big", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });

  assert.deepEqual(res, { deleted: true, id: "ws-big", deletedRegistrations: 250 });
  assert.equal(state.registrations.length, 0);
  assert.deepEqual(state.deletedFiles, ["wrk-big"]);
});

test("deleteAdminWorkshop aborts on workshop DB delete failure without touching registrations or storage", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockAppwrite({
    workshop: { $id: "ws-fail", imageFileId: "wrk-keep" },
    registrations: [{ $id: "reg-1", workshopId: "ws-fail" }],
    failWorkshopDelete: true,
  });

  await assert.rejects(
    () =>
      deleteAdminWorkshop("ws-fail", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    /DB delete failed/
  );

  assert.equal(state.workshopDeleted, false);
  assert.equal(state.registrations.length, 1);
  assert.equal(state.deletedFiles.length, 0);
});

test("deleteAdminWorkshop surfaces registration cleanup failure, preserves image, and allows idempotent retry", async () => {
  const failRegIds = new Set(["reg-2"]);
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockAppwrite({
    workshop: { $id: "ws-retry", imageFileId: "wrk-retry" },
    registrations: [
      { $id: "reg-1", workshopId: "ws-retry" },
      { $id: "reg-2", workshopId: "ws-retry" },
    ],
    failRegIds,
  });

  await assert.rejects(
    () =>
      deleteAdminWorkshop("ws-retry", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    (err) => err.code === "WORKSHOP_CLEANUP_INCOMPLETE"
  );

  // Workshop row is deleted, reg-2 remains, and image was NOT deleted yet
  assert.equal(state.workshopDeleted, true);
  assert.equal(state.registrations.length, 1);
  assert.equal(state.deletedFiles.length, 0);

  // Clear transient failure and retry deleteAdminWorkshop("ws-retry")
  failRegIds.clear();
  const retryRes = await deleteAdminWorkshop("ws-retry", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });
  assert.deepEqual(retryRes, {
    deleted: true,
    id: "ws-retry",
    deletedRegistrations: 1,
  });
  assert.equal(state.registrations.length, 0);

  // Subsequent retry when nothing remains returns 404
  await assert.rejects(
    () =>
      deleteAdminWorkshop("ws-retry", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    (err) => err.code === 404
  );
});

test("deleteAdminWorkshop surfaces storage deletion failure instead of silently swallowing it", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockAppwrite({
    workshop: { $id: "ws-storage-fail", imageFileId: "wrk-stuck" },
    registrations: [],
    failStorageDelete: true,
  });

  await assert.rejects(
    () =>
      deleteAdminWorkshop("ws-storage-fail", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    (err) => err.code === "WORKSHOP_STORAGE_CLEANUP_INCOMPLETE"
  );

  assert.equal(state.workshopDeleted, true);
  assert.equal(state.deletedFiles.length, 0);
});

