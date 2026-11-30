import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  acquireProcessLock,
  runBackup,
  uploadBackupToGoogleDrive,
} from "../scripts/backup-appwrite.mjs";
import {
  isTransientRestoreError,
  runRestore,
  upsertRowWithRetry,
} from "../scripts/restore-appwrite.mjs";
import {
  decryptBackupBundle,
  encryptBackupBundle,
  encryptBackupJsonFileToEnvelope,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import {
  getBackupTablesConfig,
  validateBackupTablesExist,
} from "../src/lib/backup/tableRegistry.mjs";

const TEST_KEY = crypto.randomBytes(32);
const TEST_KEY_HEX = TEST_KEY.toString("hex");

function makeTmpDir(prefix = "mw-batch-d-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ---------------------------------------------------------------------------
// R-05A: Backup Lock Acquisition & Stale Lock Recovery
// ---------------------------------------------------------------------------

test("acquireProcessLock enforces exclusivity for active PID, recovers dead PID stale lock, and cleans up on release", () => {
  const dir = makeTmpDir();
  const lockPath = path.join(dir, "backup.lock");

  try {
    // 1. Acquire and prevent concurrent acquisition while active
    const release = acquireProcessLock({
      lockPath,
      isPidAlive: () => true,
    });
    assert.equal(fs.existsSync(lockPath), true);

    assert.throws(
      () => acquireProcessLock({ lockPath, isPidAlive: () => true }),
      /currently running/
    );

    release();
    assert.equal(fs.existsSync(lockPath), false);

    // 2. Stale lock from dead PID is recovered automatically
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999999, startedAt: "2026-01-01T00:00:00.000Z" })
    );
    const releaseRecovered = acquireProcessLock({
      lockPath,
      isPidAlive: (pid) => pid === process.pid,
    });
    const current = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    assert.equal(current.pid, process.pid);
    releaseRecovered();
    assert.equal(fs.existsSync(lockPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-05B: Google Drive Partial Upload Recovery
// ---------------------------------------------------------------------------

function makeMockDrive({ failManifest = false, failDelete = false } = {}) {
  const files = [
    {
      id: "prev-daily-1",
      name: "motherwood-backup-2026-11-29.enc",
      mimeType: "application/octet-stream",
      createdTime: "2026-11-29T20:00:00.000Z",
    },
    {
      id: "folder-daily",
      name: "daily",
      mimeType: "application/vnd.google-apps.folder",
    },
    {
      id: "folder-monthly",
      name: "monthly",
      mimeType: "application/vnd.google-apps.folder",
    },
  ];
  let seq = 0;
  const deletedIds = [];

  const drive = {
    files: {
      async list({ q }) {
        if (q?.includes("name = 'daily'")) {
          return { data: { files: [files[1]] } };
        }
        if (q?.includes("name = 'monthly'")) {
          return { data: { files: [files[2]] } };
        }
        if (q?.includes("trashed = false") && q?.includes("name = '")) {
          const name = q.match(/name = '([^']+)'/)?.[1];
          return { data: { files: files.filter((f) => f.name === name) } };
        }
        return { data: { files: [files[0]] } };
      },
      async create({ requestBody, media }) {
        const name = requestBody?.name || "";
        if (failManifest && name.endsWith(".manifest.json")) {
          const err = new Error("Drive manifest upload 500");
          err.code = 500;
          throw err;
        }
        // Drain stream if provided
        const chunks = [];
        if (media?.body && typeof media.body.on === "function") {
          for await (const c of media.body) chunks.push(Buffer.from(c));
        }
        const buf = Buffer.concat(chunks);
        seq++;
        const meta = {
          id: `drive-file-${seq}`,
          name,
          size: String(buf.length),
          md5Checksum: crypto.createHash("md5").update(buf).digest("hex"),
        };
        files.push(meta);
        return { data: meta };
      },
      async get({ fileId, fields }) {
        if (fields) {
          const found = files.find((f) => f.id === fileId);
          return { data: found || null };
        }
        return { data: Buffer.from("{}") };
      },
      async delete({ fileId }) {
        if (failDelete) {
          const err = new Error("Drive delete 503");
          err.code = 503;
          throw err;
        }
        deletedIds.push(fileId);
        const idx = files.findIndex((f) => f.id === fileId);
        if (idx >= 0) files.splice(idx, 1);
        return { data: {} };
      },
    },
  };

  return { drive, deletedIds, files };
}

test("uploadBackupToGoogleDrive cleans up incomplete .enc when manifest fails and preserves previous backups", async () => {
  const { drive, deletedIds, files } = makeMockDrive({ failManifest: true });
  const dummyEnv = Buffer.from("encrypted-archive-bytes");

  await assert.rejects(
    () =>
      uploadBackupToGoogleDrive({
        driveClient: { drive, folderId: "root-folder" },
        envelope: dummyEnv,
        publicManifest: { version: 1 },
        envelopeSha256: sha256Hex(dummyEnv),
        isoDate: "2026-11-30",
        isoMonth: "2026-11",
        isFirstOfMonth: false,
      }),
    /Drive manifest upload 500/
  );

  // Incomplete .enc was deleted; previous backup prev-daily-1 remains untouched
  assert.equal(deletedIds.length, 1);
  assert.ok(files.some((f) => f.id === "prev-daily-1"));
});

test("uploadBackupToGoogleDrive attaches reconciliation metadata when cleanup also fails", async () => {
  const { drive } = makeMockDrive({ failManifest: true, failDelete: true });
  const dummyEnv = Buffer.from("encrypted-archive-bytes");

  await assert.rejects(
    () =>
      uploadBackupToGoogleDrive({
        driveClient: { drive, folderId: "root-folder" },
        envelope: dummyEnv,
        publicManifest: { version: 1 },
        envelopeSha256: sha256Hex(dummyEnv),
        isoDate: "2026-11-30",
        isoMonth: "2026-11",
        isFirstOfMonth: false,
      }),
    (err) =>
      Boolean(err.reconciliation?.incompleteEncFileId) &&
      err.reconciliation?.encFileName === "motherwood-backup-2026-11-30.enc"
  );
});

// ---------------------------------------------------------------------------
// R-06: Streaming Encryption & Bounded-Memory Backup Compatibility
// ---------------------------------------------------------------------------

test("encryptBackupJsonFileToEnvelope streams large JSON to MWBK v1 format compatible with decryptBackupBundle and cleans up .tmp on error", async () => {
  const dir = makeTmpDir();
  try {
    const jsonPath = path.join(dir, "bundle.json");
    const outPath = path.join(dir, "archive.enc");

    const largePayload = {
      manifest: { version: 1, tables: {}, files: [] },
      tables: { products: [{ $id: "p1", Name: "Test Toy" }] },
      files: [
        {
          $id: "prd-big",
          name: "big.bin",
          sha256: "abc",
          dataBase64: crypto.randomBytes(512 * 1024).toString("base64"),
        },
      ],
    };
    fs.writeFileSync(jsonPath, JSON.stringify(largePayload));

    const encRes = await encryptBackupJsonFileToEnvelope({
      jsonFilePath: jsonPath,
      outFilePath: outPath,
      key32: TEST_KEY,
    });

    assert.equal(fs.existsSync(outPath), true);
    const envelope = fs.readFileSync(outPath);
    assert.equal(sha256Hex(envelope), encRes.envelopeSha256);

    // Must decrypt identically with existing decryptBackupBundle
    const dec = decryptBackupBundle(envelope, TEST_KEY);
    assert.equal(dec.plaintextSha256, encRes.plaintextSha256);
    assert.equal(dec.bundle.files[0].$id, "prd-big");

    // Stream interruption cleans up .tmp and does not produce outPath
    const failOut = path.join(dir, "failed.enc");
    await assert.rejects(() =>
      encryptBackupJsonFileToEnvelope({
        jsonFilePath: path.join(dir, "missing.json"),
        outFilePath: failOut,
        key32: TEST_KEY,
      })
    );
    assert.equal(fs.existsSync(failOut), false);
    const leftoverTmp = fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"));
    assert.equal(leftoverTmp.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-09: Backup Table Registry Validation
// ---------------------------------------------------------------------------

test("getBackupTablesConfig validates 11 tables, rejects empty/duplicate names, and validateBackupTablesExist detects missing tables", async () => {
  const defaults = getBackupTablesConfig({});
  assert.equal(defaults.length, 11);
  assert.deepEqual(
    defaults.map((t) => t.manifestKey),
    [
      "products",
      "product_images",
      "enquiries",
      "workshops",
      "workshop_batches",
      "workshop_pricing_options",
      "workshop_registrations",
      "workshop_images",
      "instagram_posts",
      "site_settings",
      "enquiry_notes",
    ]
  );

  // Empty override rejected
  assert.throws(
    () => getBackupTablesConfig({ APPWRITE_PRODUCTS_TABLE_ID: "   " }),
    /is empty/
  );

  // Duplicate table ID rejected
  assert.throws(
    () =>
      getBackupTablesConfig({
        APPWRITE_PRODUCTS_TABLE_ID: "shared",
        APPWRITE_WORKSHOPS_TABLE_ID: "shared",
      }),
    /Duplicate backup table ID/
  );

  // Missing table in Appwrite fails safely
  await assert.rejects(
    () =>
      validateBackupTablesExist(
        {
          listRows: async ({ tableId }) => {
            if (tableId === "workshops") {
              const err = new Error("Not found");
              err.code = 404;
              throw err;
            }
            return { rows: [] };
          },
        },
        "db-1",
        defaults
      ),
    /does not exist/
  );
});

test("runBackup produces streaming encrypted archive and manifest using table registry", async () => {
  const dir = makeTmpDir();
  const outDir = path.join(dir, "out");
  const lockPath = path.join(dir, "backup.lock");

  try {
    const res = await runBackup({
      outDir,
      lockPath,
      env: {
        NEXT_PUBLIC_APPWRITE_ENDPOINT: "https://sgp.cloud.appwrite.io/v1",
        NEXT_PUBLIC_APPWRITE_PROJECT_ID: "prod-proj",
        APPWRITE_API_KEY: "dummy-key",
        APPWRITE_DATABASE_ID: "prod-db",
        APPWRITE_IMAGES_BUCKET_ID: "motherwood_media",
        BACKUP_ENCRYPTION_KEY: TEST_KEY_HEX,
      },
      tablesDBOverride: {
        listRows: async ({ tableId }) => ({
          rows: [{ $id: `${tableId}-1`, title: "Row" }],
        }),
      },
      storageOverride: {
        listFiles: async () => ({
          files: [
            {
              $id: "prd-img1",
              name: "img1.png",
              mimeType: "image/png",
              sizeOriginal: 4,
              $createdAt: "2026-11-30T00:00:00.000Z",
              $updatedAt: "2026-11-30T00:00:00.000Z",
            },
          ],
        }),
        getFileDownload: async () => Buffer.from("data"),
      },
    });

    assert.equal(res.fileCount, 1);
    assert.equal(res.tableCounts.products, 1);
    assert.equal(fs.existsSync(lockPath), false);
    const outFiles = fs.readdirSync(outDir);
    assert.ok(outFiles.some((f) => f.endsWith(".enc")));
    assert.ok(outFiles.some((f) => f.endsWith(".manifest.json")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-10: Restore Per-Row Retry & Reporting
// ---------------------------------------------------------------------------

test("upsertRowWithRetry retries transient errors, does not retry permanent errors, and isTransientRestoreError classifies accurately", async () => {
  assert.equal(isTransientRestoreError({ code: 429 }), true);
  assert.equal(isTransientRestoreError({ code: 503 }), true);
  assert.equal(isTransientRestoreError({ code: "ETIMEDOUT" }), true);
  assert.equal(isTransientRestoreError({ code: 400 }), false);
  assert.equal(isTransientRestoreError({ code: 403 }), false);

  let transientCalls = 0;
  const okRetry = await upsertRowWithRetry(
    {
      upsertRow: async () => {
        transientCalls++;
        if (transientCalls < 3) {
          const err = new Error("503");
          err.code = 503;
          throw err;
        }
      },
    },
    {},
    { sleepImpl: async () => {}, randomFn: () => 0 }
  );
  assert.equal(okRetry.ok, true);
  assert.equal(okRetry.attempts, 3);
  assert.equal(okRetry.retried, true);

  let permCalls = 0;
  const permFail = await upsertRowWithRetry(
    {
      upsertRow: async () => {
        permCalls++;
        const err = new Error("Bad schema");
        err.code = 400;
        throw err;
      },
    },
    {},
    { sleepImpl: async () => {} }
  );
  assert.equal(permFail.ok, false);
  assert.equal(permFail.attempts, 1);
  assert.equal(permFail.transient, false);
  assert.equal(permCalls, 1);
});

test("runRestore handles transient retry, retry exhaustion, permanent row failure, independent row continuation, and production block", async () => {
  const dir = makeTmpDir();
  try {
    const encPath = path.join(dir, "test.enc");
    const rows = [
      { $id: "p-ok", Name: "Ok" },
      { $id: "p-retry", Name: "Retry" },
      { $id: "p-perm", Name: "PermanentFail" },
      { $id: "p-exhaust", Name: "Exhaust" },
      { Name: "MissingId" },
    ];
    const manifest = {
      version: 1,
      tables: {
        products: {
          rowCount: rows.length,
          sha256: sha256Hex(Buffer.from(JSON.stringify(rows), "utf8")),
        },
      },
      files: [],
    };
    const { envelope } = encryptBackupBundle(
      { manifest, tables: { products: rows }, files: [] },
      TEST_KEY
    );
    fs.writeFileSync(encPath, envelope);

    let retryRowAttempts = 0;
    const upsertedIds = new Set();

    const report = await runRestore({
      file: encPath,
      env: {
        BACKUP_ENCRYPTION_KEY: TEST_KEY_HEX,
        NEXT_PUBLIC_APPWRITE_PROJECT_ID: "prod-proj",
        RESTORE_APPWRITE_ENDPOINT: "https://sgp.cloud.appwrite.io/v1",
        RESTORE_APPWRITE_PROJECT_ID: "staging-proj",
        RESTORE_APPWRITE_API_KEY: "staging-key",
        RESTORE_APPWRITE_DATABASE_ID: "staging-db",
        RESTORE_APPWRITE_BUCKET_ID: "staging-bucket",
      },
      retryOptions: { sleepImpl: async () => {}, randomFn: () => 0 },
      tablesDBOverride: {
        get: async () => ({ $id: "staging-db" }),
        upsertRow: async ({ rowId }) => {
          if (rowId === "p-retry") {
            retryRowAttempts++;
            if (retryRowAttempts === 1) {
              const err = new Error("429");
              err.code = 429;
              throw err;
            }
          }
          if (rowId === "p-perm") {
            const err = new Error("Validation");
            err.code = 400;
            throw err;
          }
          if (rowId === "p-exhaust") {
            const err = new Error("503");
            err.code = 503;
            throw err;
          }
          upsertedIds.add(rowId);
        },
      },
      storageOverride: {
        getBucket: async () => ({ $id: "staging-bucket" }),
      },
    });

    assert.equal(report.restoredRows.products, 2); // p-ok, p-retry
    assert.equal(report.retriedRows.products, 1); // p-retry
    assert.equal(report.skippedRows.products, 1); // MissingId
    assert.equal(report.failedRows.length, 2); // p-perm, p-exhaust
    assert.equal(report.partialFailure, true);
    assert.deepEqual([...upsertedIds].sort(), ["p-ok", "p-retry"]);

    // Production restore protection remains enforced
    await assert.rejects(
      () =>
        runRestore({
          file: encPath,
          env: {
            BACKUP_ENCRYPTION_KEY: TEST_KEY_HEX,
            NEXT_PUBLIC_APPWRITE_PROJECT_ID: "prod-proj",
            RESTORE_APPWRITE_ENDPOINT: "https://sgp.cloud.appwrite.io/v1",
            RESTORE_APPWRITE_PROJECT_ID: "prod-proj",
            RESTORE_APPWRITE_API_KEY: "prod-key",
            RESTORE_APPWRITE_DATABASE_ID: "prod-db",
            RESTORE_APPWRITE_BUCKET_ID: "prod-bucket",
          },
        }),
      /matches production/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

