import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encryptBackupBundle, sha256Hex } from "../src/lib/backup/crypto.mjs";
import { parseArgs, runRestore } from "../scripts/restore-appwrite.mjs";

function createTestArchive() {
  const key = crypto.randomBytes(32);
  const publicBytes = Buffer.from("public-img", "utf8");
  const privateBytes = Buffer.from("private-ref-img", "utf8");

  const tables = {
    products: [
      {
        $id: "prod_1",
        $databaseId: "old_db",
        $tableId: "products",
        $createdAt: "2026-01-01T00:00:00.000Z",
        $updatedAt: "2026-01-01T00:00:00.000Z",
        $permissions: [],
        name: "Koala Swing",
        slug: "koala-swing",
        published: true,
      },
    ],
    enquiries: [
      {
        $id: "enq_1",
        status: "new",
        referenceFileId: "ref-001",
      },
    ],
  };

  const files = [
    {
      $id: "prd-001",
      name: "koala.jpg",
      mimeType: "image/jpeg",
      sizeOriginal: publicBytes.length,
      $permissions: ['read("any")'],
      sha256: sha256Hex(publicBytes),
      dataBase64: publicBytes.toString("base64"),
    },
    {
      $id: "ref-001",
      name: "ref.png",
      mimeType: "image/png",
      sizeOriginal: privateBytes.length,
      $permissions: [],
      sha256: sha256Hex(privateBytes),
      dataBase64: privateBytes.toString("base64"),
    },
  ];

  const bundle = {
    manifest: {
      version: 1,
      createdAt: "2026-11-29T00:00:00.000Z",
      projectId: "prod-proj",
      databaseId: "motherwood_database",
      bucketId: "motherwood_media",
      tables: Object.fromEntries(
        Object.entries(tables).map(([k, rows]) => [
          k,
          {
            rowCount: rows.length,
            sha256: sha256Hex(Buffer.from(JSON.stringify(rows), "utf8")),
          },
        ])
      ),
      files: files.map((f) => ({
        fileId: f.$id,
        sizeOriginal: f.sizeOriginal,
        isPrivate: f.$id.startsWith("ref-"),
        sha256: f.sha256,
      })),
    },
    tables,
    files,
  };

  const { envelope } = encryptBackupBundle(bundle, key);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-restore-test-"));
  const filePath = path.join(tmpDir, "test-backup.enc");
  fs.writeFileSync(filePath, envelope);

  return {
    filePath,
    keyHex: key.toString("hex"),
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

function makeStagingEnv(keyHex, overrides = {}) {
  return {
    BACKUP_ENCRYPTION_KEY: keyHex,
    NEXT_PUBLIC_APPWRITE_PROJECT_ID: "prod-project-id",
    RESTORE_APPWRITE_ENDPOINT: "https://sgp.cloud.appwrite.io/v1",
    RESTORE_APPWRITE_PROJECT_ID: "staging-project-id",
    RESTORE_APPWRITE_API_KEY: "staging-api-key",
    RESTORE_APPWRITE_DATABASE_ID: "staging_database",
    RESTORE_APPWRITE_BUCKET_ID: "staging_media",
    ...overrides,
  };
}

test("runRestore requires all 5 RESTORE_APPWRITE_* env vars with no production fallbacks", async () => {
  const { filePath, keyHex, cleanup } = createTestArchive();
  try {
    const required = [
      "RESTORE_APPWRITE_ENDPOINT",
      "RESTORE_APPWRITE_PROJECT_ID",
      "RESTORE_APPWRITE_API_KEY",
      "RESTORE_APPWRITE_DATABASE_ID",
      "RESTORE_APPWRITE_BUCKET_ID",
    ];

    for (const missingKey of required) {
      const env = makeStagingEnv(keyHex, {
        NEXT_PUBLIC_APPWRITE_ENDPOINT: "https://prod.example.com/v1",
        APPWRITE_DATABASE_ID: "prod_db",
        APPWRITE_IMAGES_BUCKET_ID: "prod_bucket",
        [missingKey]: "",
      });

      await assert.rejects(
        () => runRestore({ file: filePath, env }),
        new RegExp(missingKey)
      );
    }
  } finally {
    cleanup();
  }
});

test("runRestore and parseArgs unconditionally refuse production project ID and override flags", async () => {
  assert.throws(() => parseArgs(["--allow-production"]), /prohibited/);
  assert.throws(() => parseArgs(["--confirm-project-id=prod-project-id"]), /prohibited/);

  const { filePath, keyHex, cleanup } = createTestArchive();
  try {
    const env = makeStagingEnv(keyHex, {
      RESTORE_APPWRITE_PROJECT_ID: "prod-project-id",
      NEXT_PUBLIC_APPWRITE_PROJECT_ID: "prod-project-id",
    });

    await assert.rejects(
      () => runRestore({ file: filePath, env }),
      /matches production/
    );
  } finally {
    cleanup();
  }
});

test("runRestore verifies staging database and bucket exist before any writes", async () => {
  const { filePath, keyHex, cleanup } = createTestArchive();
  try {
    let writeCalls = 0;
    const baseTablesDB = {
      get: async () => ({ $id: "staging_database" }),
      upsertRow: async () => {
        writeCalls++;
      },
    };
    const baseStorage = {
      getBucket: async () => ({ $id: "staging_media" }),
      getFile: async () => ({ $id: "existing" }),
      createFile: async () => {
        writeCalls++;
      },
    };

    // Missing staging database
    await assert.rejects(
      () =>
        runRestore({
          file: filePath,
          env: makeStagingEnv(keyHex),
          tablesDBOverride: {
            ...baseTablesDB,
            get: async () => {
              throw Object.assign(new Error("Database not found"), { code: 404 });
            },
          },
          storageOverride: baseStorage,
        }),
      /Database not found/
    );
    assert.equal(writeCalls, 0);

    // Missing staging bucket
    await assert.rejects(
      () =>
        runRestore({
          file: filePath,
          env: makeStagingEnv(keyHex),
          tablesDBOverride: baseTablesDB,
          storageOverride: {
            ...baseStorage,
            getBucket: async () => {
              throw Object.assign(new Error("Bucket not found"), { code: 404 });
            },
          },
        }),
      /Bucket not found/
    );
    assert.equal(writeCalls, 0);
  } finally {
    cleanup();
  }
});

test("runRestore propagates permission and network errors from storage.getFile instead of treating them as missing", async () => {
  const { filePath, keyHex, cleanup } = createTestArchive();
  try {
    for (const err of [
      Object.assign(new Error("Forbidden"), { code: 403 }),
      Object.assign(new Error("Socket hang up"), { code: "ECONNRESET" }),
    ]) {
      let createCalls = 0;
      await assert.rejects(
        () =>
          runRestore({
            file: filePath,
            env: makeStagingEnv(keyHex),
            tablesDBOverride: {
              get: async () => ({ $id: "staging_database" }),
              upsertRow: async () => {},
            },
            storageOverride: {
              getBucket: async () => ({ $id: "staging_media" }),
              getFile: async () => {
                throw err;
              },
              createFile: async () => {
                createCalls++;
              },
            },
          }),
        new RegExp(err.message)
      );
      assert.equal(createCalls, 0);
    }
  } finally {
    cleanup();
  }
});

test("dry-run performs no Appwrite mutations and valid staging restore preserves existing files, strips system fields, and keeps ref- private", async () => {
  const { filePath, keyHex, cleanup } = createTestArchive();
  try {
    let dryWriteCalls = 0;
    const dryRes = await runRestore({
      file: filePath,
      dryRun: true,
      env: { BACKUP_ENCRYPTION_KEY: keyHex },
      tablesDBOverride: {
        get: async () => {
          dryWriteCalls++;
        },
        upsertRow: async () => {
          dryWriteCalls++;
        },
      },
      storageOverride: {
        getBucket: async () => {
          dryWriteCalls++;
        },
        getFile: async () => {
          dryWriteCalls++;
        },
        createFile: async () => {
          dryWriteCalls++;
        },
      },
    });
    assert.equal(dryRes.mode, "dry-run");
    assert.equal(dryRes.verified, true);
    assert.equal(dryWriteCalls, 0);

    // Valid staging restore: prd-001 already exists, ref-001 is 404 (created privately)
    const createdFiles = [];
    const upsertedRows = [];

    const restoreRes = await runRestore({
      file: filePath,
      env: makeStagingEnv(keyHex),
      tablesDBOverride: {
        get: async ({ databaseId }) => {
          assert.equal(databaseId, "staging_database");
          return { $id: databaseId };
        },
        upsertRow: async (payload) => {
          upsertedRows.push(payload);
        },
      },
      storageOverride: {
        getBucket: async ({ bucketId }) => {
          assert.equal(bucketId, "staging_media");
          return { $id: bucketId };
        },
        getFile: async ({ fileId }) => {
          if (fileId === "prd-001") return { $id: "prd-001" };
          throw Object.assign(new Error("File not found"), {
            code: 404,
            type: "storage_file_not_found",
          });
        },
        createFile: async (payload) => {
          createdFiles.push(payload);
        },
      },
    });

    assert.equal(restoreRes.mode, "restore");
    assert.equal(restoreRes.targetProjectId, "staging-project-id");
    assert.equal(restoreRes.restoredFiles, 1);
    assert.equal(createdFiles.length, 1);
    assert.equal(createdFiles[0].fileId, "ref-001");
    assert.deepEqual(createdFiles[0].permissions, []);

    assert.equal(upsertedRows.length, 2);
    assert.equal(upsertedRows[0].databaseId, "staging_database");
    assert.equal(upsertedRows[0].tableId, "products");
    assert.equal(upsertedRows[0].rowId, "prod_1");
    assert.equal("$id" in upsertedRows[0].data, false);
    assert.equal("$databaseId" in upsertedRows[0].data, false);
    assert.equal("$permissions" in upsertedRows[0].data, false);
    assert.equal(upsertedRows[0].data.slug, "koala-swing");
  } finally {
    cleanup();
  }
});

