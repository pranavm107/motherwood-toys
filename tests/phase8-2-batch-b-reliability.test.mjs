import assert from "node:assert/strict";
import test from "node:test";
import { performAdminSignOut } from "../src/lib/adminLogoutClient.js";
import { handleAdminLogout } from "../src/lib/appwrite/adminLogout.js";
import { appwriteConfig } from "../src/lib/appwrite/config.js";
import { deleteAdminProduct } from "../src/lib/appwrite/products.js";

// ---------------------------------------------------------------------------
// Part A (R-03): deleteAdminProduct() Reliability & Ordering
// ---------------------------------------------------------------------------

function makeMockProductAppwrite({
  product = { $id: "prd-1" },
  images = [],
  failProductDelete = false,
  failFileIds = new Set(),
  missingFileIds = new Set(),
} = {}) {
  const state = {
    productDeleted: !product,
    images: [...images],
    deletedFiles: [],
    callLog: [],
  };

  const tablesDBOverride = {
    async getRow({ tableId, rowId }) {
      state.callLog.push(`getRow:${tableId}:${rowId}`);
      if (
        tableId === appwriteConfig.productsTableId &&
        !state.productDeleted &&
        product?.$id === rowId
      ) {
        return product;
      }
      const err = new Error("Not found");
      err.code = 404;
      throw err;
    },
    async listRows({ tableId }) {
      state.callLog.push(`listRows:${tableId}`);
      if (tableId === appwriteConfig.productImagesTableId) {
        return { rows: [...state.images] };
      }
      return { rows: [] };
    },
    async deleteRow({ tableId, rowId }) {
      state.callLog.push(`deleteRow:${tableId}:${rowId}`);
      if (tableId === appwriteConfig.productsTableId) {
        if (failProductDelete) {
          const err = new Error("Product DB delete failed");
          err.code = 503;
          throw err;
        }
        state.productDeleted = true;
        return;
      }
      if (tableId === appwriteConfig.productImagesTableId) {
        const idx = state.images.findIndex((i) => i.$id === rowId);
        if (idx === -1) {
          const err = new Error("Not found");
          err.code = 404;
          throw err;
        }
        state.images.splice(idx, 1);
      }
    },
  };

  const deleteMediaFileOverride = async (fileId) => {
    state.callLog.push(`deleteFile:${fileId}`);
    if (missingFileIds.has(fileId)) {
      const err = new Error("File not found");
      err.code = 404;
      throw err;
    }
    if (failFileIds.has(fileId)) {
      const err = new Error("Storage unavailable");
      err.code = 503;
      throw err;
    }
    state.deletedFiles.push(fileId);
  };

  return { state, tablesDBOverride, deleteMediaFileOverride };
}

test("deleteAdminProduct succeeds for product with no linked images", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockProductAppwrite({
    product: { $id: "prd-empty" },
    images: [],
  });

  const res = await deleteAdminProduct("prd-empty", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });

  assert.deepEqual(res, { deleted: true, id: "prd-empty", deletedImages: 0 });
  assert.equal(state.productDeleted, true);
});

test("deleteAdminProduct deletes parent product first, then storage files and linked image rows", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockProductAppwrite({
    product: { $id: "prd-multi" },
    images: [
      { $id: "img-1", productId: "prd-multi", fileId: "prd-f1" },
      { $id: "img-2", productId: "prd-multi", fileId: "prd-f2" },
    ],
  });

  const res = await deleteAdminProduct("prd-multi", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });

  assert.deepEqual(res, { deleted: true, id: "prd-multi", deletedImages: 2 });
  assert.equal(state.productDeleted, true);
  assert.equal(state.images.length, 0);
  assert.deepEqual(state.deletedFiles, ["prd-f1", "prd-f2"]);

  const prdIdx = state.callLog.indexOf(`deleteRow:${appwriteConfig.productsTableId}:prd-multi`);
  const f1Idx = state.callLog.indexOf("deleteFile:prd-f1");
  const img1Idx = state.callLog.indexOf(`deleteRow:${appwriteConfig.productImagesTableId}:img-1`);
  assert.ok(prdIdx >= 0 && f1Idx > prdIdx && img1Idx > f1Idx);
});

test("deleteAdminProduct aborts on product DB delete failure without touching images or storage", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockProductAppwrite({
    product: { $id: "prd-fail" },
    images: [{ $id: "img-1", productId: "prd-fail", fileId: "prd-f1" }],
    failProductDelete: true,
  });

  await assert.rejects(
    () =>
      deleteAdminProduct("prd-fail", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    /Product DB delete failed/
  );

  assert.equal(state.productDeleted, false);
  assert.equal(state.images.length, 1);
  assert.equal(state.deletedFiles.length, 0);
});

test("deleteAdminProduct treats missing image files (404) idempotently", async () => {
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockProductAppwrite({
    product: { $id: "prd-missing-file" },
    images: [{ $id: "img-1", productId: "prd-missing-file", fileId: "prd-gone" }],
    missingFileIds: new Set(["prd-gone"]),
  });

  const res = await deleteAdminProduct("prd-missing-file", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });

  assert.deepEqual(res, { deleted: true, id: "prd-missing-file", deletedImages: 1 });
  assert.equal(state.images.length, 0);
});

test("deleteAdminProduct retains image row on storage failure so retry completes cleanup", async () => {
  const failFileIds = new Set(["prd-f2"]);
  const { state, tablesDBOverride, deleteMediaFileOverride } = makeMockProductAppwrite({
    product: { $id: "prd-retry" },
    images: [
      { $id: "img-1", productId: "prd-retry", fileId: "prd-f1" },
      { $id: "img-2", productId: "prd-retry", fileId: "prd-f2" },
    ],
    failFileIds,
  });

  await assert.rejects(
    () =>
      deleteAdminProduct("prd-retry", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    (err) => err.code === "PRODUCT_CLEANUP_INCOMPLETE"
  );

  // img-1 cleaned up; img-2 retained because prd-f2 failed
  assert.equal(state.productDeleted, true);
  assert.equal(state.images.length, 1);
  assert.equal(state.images[0].$id, "img-2");

  // Retry succeeds once storage recovers
  failFileIds.clear();
  const retryRes = await deleteAdminProduct("prd-retry", {
    tablesDBOverride,
    deleteMediaFileOverride,
  });
  assert.deepEqual(retryRes, { deleted: true, id: "prd-retry", deletedImages: 1 });
  assert.equal(state.images.length, 0);

  // Subsequent call returns 404
  await assert.rejects(
    () =>
      deleteAdminProduct("prd-retry", {
        tablesDBOverride,
        deleteMediaFileOverride,
      }),
    (err) => err.code === 404
  );
});

// ---------------------------------------------------------------------------
// Part B (R-07): Admin Sign-Out & Logout Reliability
// ---------------------------------------------------------------------------

function makeLogoutRequest({
  origin = "https://motherwood.in",
  cookieValue = "secret-session-token",
} = {}) {
  const projectId = appwriteConfig.projectId;
  const req = new Request("https://motherwood.in/api/admin/auth/logout", {
    method: "POST",
    headers: {
      host: "motherwood.in",
      ...(origin ? { origin } : {}),
    },
  });
  req.cookies = {
    get(name) {
      if (cookieValue && name === `a_session_${projectId}`) {
        return { name, value: cookieValue };
      }
      return undefined;
    },
  };
  return req;
}

test("handleAdminLogout succeeds, calls deleteSession, and clears session cookies", async () => {
  let deletedSecret = null;
  const res = await handleAdminLogout(makeLogoutRequest(), {
    deleteSessionImpl: async (secret) => {
      deletedSecret = secret;
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(deletedSecret, "secret-session-token");
  assert.equal(res.clearCookies.length, 2);
  for (const c of res.clearCookies) {
    assert.equal(c.options.maxAge, 0);
    assert.equal(c.options.httpOnly, true);
  }
});

test("handleAdminLogout clears cookies even when Appwrite deleteSession times out or fails", async () => {
  const timeoutRes = await handleAdminLogout(makeLogoutRequest(), {
    timeoutMs: 15,
    deleteSessionImpl: () => new Promise(() => {}),
  });
  assert.equal(timeoutRes.status, 200);
  assert.equal(timeoutRes.body.ok, true);
  assert.equal(timeoutRes.clearCookies.length, 2);

  const failRes = await handleAdminLogout(makeLogoutRequest(), {
    deleteSessionImpl: async () => {
      const err = new Error("Appwrite 503");
      err.code = 503;
      throw err;
    },
  });
  assert.equal(failRes.status, 200);
  assert.equal(failRes.body.ok, true);
  assert.equal(failRes.clearCookies.length, 2);
});

test("handleAdminLogout preserves CSRF origin protection", async () => {
  let called = false;
  const res = await handleAdminLogout(
    makeLogoutRequest({ origin: "https://evil.example" }),
    {
      deleteSessionImpl: async () => {
        called = true;
      },
    }
  );
  assert.equal(res.status, 403);
  assert.equal(called, false);
  assert.equal(res.clearCookies.length, 0);
});

test("performAdminSignOut always clears user state and redirects to /admin/login even on network failure", async () => {
  let cleared = false;
  let redirectedTo = "";

  await performAdminSignOut({
    fetchImpl: async () => {
      throw new Error("Network offline");
    },
    onClearUser: () => {
      cleared = true;
    },
    onRedirect: (target) => {
      redirectedTo = target;
    },
  });

  assert.equal(cleared, true);
  assert.equal(redirectedTo, "/admin/login");
});

