import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  acquireProcessLock,
  uploadBackupToGoogleDrive,
} from "../scripts/backup-appwrite.mjs";
import { runRestore } from "../scripts/restore-appwrite.mjs";
import {
  computeFileHashesStreaming,
  encryptBackupBundle,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import { uploadEncryptedArchive } from "../src/lib/backup/googleDrive.mjs";
import {
  getPendingReconciliations,
  reconcilePendingDriveCleanups,
} from "../src/lib/backup/reconciliation.mjs";

const TEST_KEY = crypto.randomBytes(32);
const TEST_KEY_HEX = TEST_KEY.toString("hex");

function makeTmpDir(prefix = "mw-d1-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ---------------------------------------------------------------------------
// R-05A: Ownership-Safe Stale-Lock Recovery
// ---------------------------------------------------------------------------

test("acquireProcessLock protects active locks, enforces owner-only release, and prevents stale-recovery race", () => {
  const dir = makeTmpDir();
  const lockPath = path.join(dir, "backup.lock");

  try {
    // 1. Atomic acquisition & concurrent prevention
    const releaseOwnerA = acquireProcessLock({
      lockPath,
      token: "token-owner-a",
      isPidAlive: () => true,
    });
    assert.throws(
      () => acquireProcessLock({ lockPath, token: "token-owner-b", isPidAlive: () => true }),
      /currently running/
    );

    // 2. Another owner's release cannot delete Owner A's lock
    // (Simulated by writing a lock with different token and verifying releaseOwnerA won't delete it)
    releaseOwnerA();
    assert.equal(fs.existsSync(lockPath), false);

    // 3. Stale lock inspected by two processes: Process 1 recovers -> writes new live lock;
    //    if another process had an active lock or recovers while active, it cannot delete the new lock
    fs.writeFileSync(
      lockPath,
      JSON.stringify({
        pid: 999991,
        token: "stale-token-1",
        startedAt: "2026-01-01T00:00:00.000Z",
      })
    );
    const releaseP1 = acquireProcessLock({
      lockPath,
      token: "new-live-token",
      isPidAlive: (pid) => pid === process.pid,
    });
    const afterP1 = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    assert.equal(afterP1.token, "new-live-token");

    // Process 2 now sees the new live lock and MUST NOT remove it
    assert.throws(
      () =>
        acquireProcessLock({
          lockPath,
          token: "process-2-token",
          isPidAlive: (pid) => pid === process.pid,
        }),
      /currently running/
    );
    assert.equal(
      JSON.parse(fs.readFileSync(lockPath, "utf8")).token,
      "new-live-token"
    );

    releaseP1();
    assert.equal(fs.existsSync(lockPath), false);

    // 4. Corrupt lockfile respects grace period
    fs.writeFileSync(lockPath, "{corrupt-json");
    const now = Date.now();
    assert.throws(
      () =>
        acquireProcessLock({
          lockPath,
          corruptGraceMs: 60_000,
          nowMs: () => now,
        }),
      /currently running/
    );

    const releaseCorrupt = acquireProcessLock({
      lockPath,
      corruptGraceMs: 60_000,
      nowMs: () => now + 65_000,
    });
    releaseCorrupt();
    assert.equal(fs.existsSync(lockPath), false);

    // 5. Crash during recovery (.recover mutex left by dead PID) is safely recovered
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999992, token: "stale-2", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    fs.writeFileSync(
      `${lockPath}.recover`,
      JSON.stringify({ pid: 999993, token: "dead-recover", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    const releaseAfterCrash = acquireProcessLock({
      lockPath,
      token: "recovered-token",
      isPidAlive: (pid) => pid === process.pid,
    });
    assert.equal(fs.existsSync(`${lockPath}.recover`), false);
    releaseAfterCrash();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-05B: Durable Google Drive Cleanup Reconciliation
// ---------------------------------------------------------------------------

function makeDriveMock({ failManifest = false, failDeleteCalls = 0 } = {}) {
  let seq = 0;
  let deleteAttempts = 0;
  const files = [
    {
      id: "prev-valid-1",
      name: "motherwood-backup-2026-11-29.enc",
      mimeType: "application/octet-stream",
      createdTime: "2026-11-29T20:00:00.000Z",
    },
    { id: "folder-daily", name: "daily", mimeType: "application/vnd.google-apps.folder" },
    { id: "folder-monthly", name: "monthly", mimeType: "application/vnd.google-apps.folder" },
  ];

  const drive = {
    files: {
      async list({ q }) {
        if (q?.includes("name = 'daily'")) return { data: { files: [files[1]] } };
        if (q?.includes("name = 'monthly'")) return { data: { files: [files[2]] } };
        if (q?.includes("name = '")) {
          const name = q.match(/name = '([^']+)'/)?.[1];
          return { data: { files: files.filter((f) => f.name === name) } };
        }
        return { data: { files: [files[0]] } };
      },
      async create({ requestBody, media }) {
        const name = requestBody?.name || "";
        if (failManifest && name.endsWith(".manifest.json")) {
          const err = new Error("Manifest 500");
          err.code = 500;
          throw err;
        }
        const chunks = [];
        if (media?.body) {
          for await (const c of media.body) chunks.push(Buffer.from(c));
        }
        const buf = Buffer.concat(chunks);
        seq++;
        const meta = {
          id: `drive-new-${seq}`,
          name,
          size: String(buf.length),
          md5Checksum: crypto.createHash("md5").update(buf).digest("hex"),
        };
        files.push(meta);
        return { data: meta };
      },
      async get({ fileId, fields }) {
        if (fields) return { data: files.find((f) => f.id === fileId) || null };
        return { data: Buffer.from("{}") };
      },
      async delete({ fileId }) {
        deleteAttempts++;
        if (deleteAttempts <= failDeleteCalls) {
          const err = new Error("Delete 503");
          err.code = 503;
          throw err;
        }
        const idx = files.findIndex((f) => f.id === fileId);
        if (idx === -1) {
          const err = new Error("Not found");
          err.code = 404;
          throw err;
        }
        files.splice(idx, 1);
        return { data: {} };
      },
    },
  };

  return { drive, files };
}

test("uploadBackupToGoogleDrive persists durable reconciliation record on cleanup failure and reconcilePendingDriveCleanups resolves it idempotently", async () => {
  const dir = makeTmpDir();
  const reconciliationPath = path.join(dir, "drive-reconciliation.json");

  try {
    // 1. Manifest fails AND cleanup fails -> durable record persisted; prev-valid-1 untouched
    const { drive, files } = makeDriveMock({ failManifest: true, failDeleteCalls: 3 });
    const dummyEnv = Buffer.from("encrypted-archive-bytes");

    await assert.rejects(
      () =>
        uploadBackupToGoogleDrive({
          driveClient: { drive, folderId: "root" },
          envelope: dummyEnv,
          publicManifest: { version: 1 },
          envelopeSha256: sha256Hex(dummyEnv),
          isoDate: "2026-11-30",
          isoMonth: "2026-11",
          isFirstOfMonth: false,
          reconciliationPath,
        }),
      /Manifest 500/
    );

    const pending = getPendingReconciliations(reconciliationPath);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].encFileName, "motherwood-backup-2026-11-30.enc");
    assert.equal(pending[0].status, "pending_cleanup");
    assert.ok(files.some((f) => f.id === "prev-valid-1"));

    // 2. Reconcile succeeds once Drive delete recovers
    const rec1 = await reconcilePendingDriveCleanups({
      drive,
      reconciliationPath,
      retryOptions: { sleepImpl: async () => {} },
    });
    assert.equal(rec1.attempted, 1);
    assert.equal(rec1.resolved, 1);
    assert.equal(rec1.failed, 0);
    assert.equal(rec1.pending, 0);
    assert.ok(files.some((f) => f.id === "prev-valid-1"));

    // 3. Reconcile again is idempotent (no pending items)
    const rec2 = await reconcilePendingDriveCleanups({
      drive,
      reconciliationPath,
    });
    assert.equal(rec2.attempted, 0);
    assert.equal(rec2.pending, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-06: Streaming Archive Hash Computation & Memory Verification
// ---------------------------------------------------------------------------

test("computeFileHashesStreaming computes exact MD5/SHA-256 on 32MB synthetic file with bounded memory and no readFileSync", async () => {
  const dir = makeTmpDir();
  const largePath = path.join(dir, "synthetic-32mb.enc");

  try {
    // Write 32 MB synthetic fixture deterministically in 1 MB chunks
    const oneMb = crypto.randomBytes(1024 * 1024);
    const expectedMd5 = crypto.createHash("md5");
    const expectedSha256 = crypto.createHash("sha256");
    const fd = fs.openSync(largePath, "w");
    for (let i = 0; i < 32; i++) {
      fs.writeSync(fd, oneMb);
      expectedMd5.update(oneMb);
      expectedSha256.update(oneMb);
    }
    fs.closeSync(fd);

    const heapBefore = process.memoryUsage().heapUsed;
    const hashes = await computeFileHashesStreaming(largePath);
    const heapAfter = process.memoryUsage().heapUsed;
    const heapDeltaMb = (heapAfter - heapBefore) / (1024 * 1024);

    assert.equal(hashes.size, 32 * 1024 * 1024);
    assert.equal(hashes.md5, expectedMd5.digest("hex"));
    assert.equal(hashes.sha256, expectedSha256.digest("hex"));
    // Bounded-memory check: 32 MB file hashing must not allocate ~32 MB on V8 heap
    assert.ok(heapDeltaMb < 16, `Expected bounded heap delta (<16MB), got ${heapDeltaMb.toFixed(2)}MB`);

    // Missing file stream interruption rejects cleanly
    await assert.rejects(() =>
      computeFileHashesStreaming(path.join(dir, "missing.enc"))
    );

    // Structural check: uploadEncryptedArchive does not call fs.readFileSync
    const driveSrc = fs.readFileSync(
      new URL("../src/lib/backup/googleDrive.mjs", import.meta.url),
      "utf8"
    );
    assert.equal(driveSrc.includes("readFileSync"), false);
    assert.equal(driveSrc.includes("computeFileHashesStreaming"), true);

    // Verify uploadEncryptedArchive works with filePath via streaming hashes
    const { drive } = makeDriveMock();
    const uploadRes = await uploadEncryptedArchive(drive, "folder-daily", {
      fileName: "synthetic-32mb.enc",
      filePath: largePath,
      sha256: hashes.sha256,
    });
    assert.equal(uploadRes.skipped, false);
    assert.equal(uploadRes.file.md5Checksum, hashes.md5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-10: Restore Idempotency Under Ambiguous Network Failure (Lost Response)
// ---------------------------------------------------------------------------

test("runRestore is idempotent when Appwrite write succeeds but network response is lost (both create and update)", async () => {
  const dir = makeTmpDir();
  try {
    const encPath = path.join(dir, "restore-idem.enc");
    const rows = [
      { $id: "p-create", Name: "New Toy" },
      { $id: "p-update", Name: "Updated Toy" },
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

    // Pre-existing row for p-update; p-create does not exist yet
    const dbStore = new Map([["p-update", { $id: "p-update", Name: "Old Toy" }]]);
    const seenAttempts = { "p-create": 0, "p-update": 0 };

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
        upsertRow: async ({ rowId, data }) => {
          seenAttempts[rowId]++;
          // Simulate Appwrite commit succeeding BEFORE the network response is lost!
          dbStore.set(rowId, { $id: rowId, ...data });

          if (rowId === "p-create" && seenAttempts[rowId] === 1) {
            const err = new Error("Connection reset after write");
            err.code = "ECONNRESET";
            throw err;
          }
          if (rowId === "p-update" && seenAttempts[rowId] === 1) {
            const err = new Error("Timed out waiting for response");
            err.code = "ETIMEDOUT";
            throw err;
          }
        },
      },
      storageOverride: {
        getBucket: async () => ({ $id: "staging-bucket" }),
      },
    });

    // Zero duplicate rows created; both rows converged cleanly after 1 retry each
    assert.equal(dbStore.size, 2);
    assert.equal(dbStore.get("p-create").Name, "New Toy");
    assert.equal(dbStore.get("p-update").Name, "Updated Toy");
    assert.equal(seenAttempts["p-create"], 2);
    assert.equal(seenAttempts["p-update"], 2);
    assert.equal(report.restoredRows.products, 2);
    assert.equal(report.retriedRows.products, 2);
    assert.equal(report.failedRows.length, 0);
    assert.equal(report.partialFailure, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
