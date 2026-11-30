import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { acquireProcessLock } from "../scripts/backup-appwrite.mjs";
import { computeFileHashesStreaming } from "../src/lib/backup/crypto.mjs";
import {
  getPendingReconciliations,
  reconcilePendingDriveCleanups,
  recordIncompleteDriveUpload,
} from "../src/lib/backup/reconciliation.mjs";

function makeTmpDir(prefix = "mw-d2-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// ---------------------------------------------------------------------------
// R-05A: Recovery Mutex Crash Safety
// ---------------------------------------------------------------------------

test("recovery mutex protects active recovery, recovers dead/corrupt .recover mutexes, and prevents concurrent claim races", () => {
  const dir = makeTmpDir();
  const lockPath = path.join(dir, "backup.lock");
  const recoverPath = `${lockPath}.recover`;

  try {
    // 1. Active .recover mutex blocks contenders and leaves backup.lock untouched
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999901, token: "stale-main", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    fs.writeFileSync(
      recoverPath,
      JSON.stringify({ pid: process.pid, token: "active-recover", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    assert.throws(
      () =>
        acquireProcessLock({
          lockPath,
          token: "contender-1",
          isPidAlive: (pid) => pid === process.pid,
        }),
      /already recovering/
    );
    assert.equal(JSON.parse(fs.readFileSync(lockPath, "utf8")).token, "stale-main");
    fs.rmSync(recoverPath, { force: true });

    // 2. Corrupt .recover mutex respects grace period
    fs.writeFileSync(recoverPath, "{corrupt-recover");
    const now = Date.now();
    assert.throws(
      () =>
        acquireProcessLock({
          lockPath,
          token: "contender-corrupt-early",
          corruptGraceMs: 60_000,
          nowMs: () => now,
          isPidAlive: (pid) => pid === process.pid,
        }),
      /already recovering/
    );

    const releaseAfterCorrupt = acquireProcessLock({
      lockPath,
      token: "winner-after-corrupt",
      corruptGraceMs: 60_000,
      nowMs: () => now + 65_000,
      isPidAlive: (pid) => pid === process.pid,
    });
    assert.equal(fs.existsSync(recoverPath), false);
    assert.equal(JSON.parse(fs.readFileSync(lockPath, "utf8")).token, "winner-after-corrupt");
    releaseAfterCorrupt();

    // 3. Stale .recover mutex after simulated crash is recovered; subsequent contender cannot delete new lock
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ pid: 999902, token: "stale-main-2", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    fs.writeFileSync(
      recoverPath,
      JSON.stringify({ pid: 999903, token: "dead-recover-2", startedAt: "2026-01-01T00:00:00.000Z" })
    );
    const releaseWinner = acquireProcessLock({
      lockPath,
      token: "winner-2",
      isPidAlive: (pid) => pid === process.pid,
    });
    assert.equal(fs.existsSync(recoverPath), false);

    assert.throws(
      () =>
        acquireProcessLock({
          lockPath,
          token: "loser-2",
          isPidAlive: (pid) => pid === process.pid,
        }),
      /currently running/
    );
    assert.equal(JSON.parse(fs.readFileSync(lockPath, "utf8")).token, "winner-2");
    releaseWinner();
    assert.equal(fs.existsSync(lockPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-05B: Reconciliation Correctness & Atomicity
// ---------------------------------------------------------------------------

test("reconciliation ledger handles multiple entries, partial failures, idempotency, corrupt files, and atomic updates", async () => {
  const dir = makeTmpDir();
  const ledgerPath = path.join(dir, "drive-reconciliation.json");

  try {
    // 1. Corrupt ledger file recovers gracefully without crashing
    fs.writeFileSync(ledgerPath, "{invalid-json");
    assert.deepEqual(getPendingReconciliations(ledgerPath), []);

    // 2. Record multiple pending entries
    recordIncompleteDriveUpload(
      {
        incompleteEncFileId: "inc-1",
        folderId: "daily",
        encFileName: "motherwood-backup-2026-11-28.enc",
        manifestFileName: "motherwood-backup-2026-11-28.manifest.json",
        errorCategory: "cleanup_error",
      },
      { reconciliationPath: ledgerPath }
    );
    recordIncompleteDriveUpload(
      {
        incompleteEncFileId: "inc-2",
        folderId: "daily",
        encFileName: "motherwood-backup-2026-11-29.enc",
        manifestFileName: "motherwood-backup-2026-11-29.manifest.json",
        errorCategory: "cleanup_error",
      },
      { reconciliationPath: ledgerPath }
    );
    assert.equal(getPendingReconciliations(ledgerPath).length, 2);

    // 3. Partial reconciliation: inc-1 succeeds, inc-2 fails (retains pending), valid-prev untouched
    const driveState = new Set(["inc-1", "inc-2", "valid-prev"]);
    let failInc2 = true;
    const mockDrive = {
      files: {
        async delete({ fileId }) {
          if (fileId === "inc-2" && failInc2) {
            const err = new Error("503");
            err.code = 503;
            throw err;
          }
          if (!driveState.has(fileId)) {
            const err = new Error("404");
            err.code = 404;
            throw err;
          }
          driveState.delete(fileId);
          return { data: {} };
        },
      },
    };

    const res1 = await reconcilePendingDriveCleanups({
      drive: mockDrive,
      reconciliationPath: ledgerPath,
      retryOptions: { sleepImpl: async () => {} },
    });
    assert.equal(res1.attempted, 2);
    assert.equal(res1.resolved, 1);
    assert.equal(res1.failed, 1);
    assert.equal(res1.pending, 1);
    assert.equal(driveState.has("inc-1"), false);
    assert.equal(driveState.has("inc-2"), true);
    assert.equal(driveState.has("valid-prev"), true);

    // 4. Second reconciliation only processes inc-2 (resolved inc-1 is not reprocessed)
    failInc2 = false;
    const res2 = await reconcilePendingDriveCleanups({
      drive: mockDrive,
      reconciliationPath: ledgerPath,
      retryOptions: { sleepImpl: async () => {} },
    });
    assert.equal(res2.attempted, 1);
    assert.equal(res2.resolved, 1);
    assert.equal(res2.pending, 0);
    assert.equal(driveState.has("valid-prev"), true);

    // 5. Third reconciliation is idempotent (0 attempted)
    const res3 = await reconcilePendingDriveCleanups({
      drive: mockDrive,
      reconciliationPath: ledgerPath,
    });
    assert.equal(res3.attempted, 0);

    // No leftover .tmp files
    const tmpFiles = fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"));
    assert.equal(tmpFiles.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// R-06: Isolated Child-Process RSS-Based Streaming Memory Verification (32MB & 128MB)
// ---------------------------------------------------------------------------

function runIsolatedStreamingBenchmark(sizeMb) {
  const dir = makeTmpDir(`mw-rss-${sizeMb}mb-`);
  const filePath = path.join(dir, `fixture-${sizeMb}mb.enc`);

  try {
    const oneMb = crypto.randomBytes(1024 * 1024);
    const refMd5 = crypto.createHash("md5");
    const refSha256 = crypto.createHash("sha256");
    const fd = fs.openSync(filePath, "w");
    for (let i = 0; i < sizeMb; i++) {
      fs.writeSync(fd, oneMb);
      refMd5.update(oneMb);
      refSha256.update(oneMb);
    }
    fs.closeSync(fd);

    const expectedMd5 = refMd5.digest("hex");
    const expectedSha256 = refSha256.digest("hex");

    const script = `
      import fs from "node:fs";
      import { computeFileHashesStreaming } from ${JSON.stringify(
        new URL("../src/lib/backup/crypto.mjs", import.meta.url).href
      )};
      const snap = () => {
        const m = process.memoryUsage();
        return {
          rssMb: +(m.rss / 1048576).toFixed(2),
          heapUsedMb: +(m.heapUsed / 1048576).toFixed(2),
          externalMb: +(m.external / 1048576).toFixed(2),
          arrayBuffersMb: +(m.arrayBuffers / 1048576).toFixed(2),
        };
      };
      const before = snap();
      let peakRssMb = before.rssMb;
      const timer = setInterval(() => {
        const cur = snap();
        if (cur.rssMb > peakRssMb) peakRssMb = cur.rssMb;
      }, 15);
      const res = await computeFileHashesStreaming(${JSON.stringify(filePath)});
      clearInterval(timer);
      const after = snap();
      if (after.rssMb > peakRssMb) peakRssMb = after.rssMb;
      console.log(JSON.stringify({ before, peakRssMb, after, res }));
    `;

    const child = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8" }
    );
    assert.equal(child.status, 0, child.stderr);
    const outLine = child.stdout.trim().split("\n").pop();
    const metrics = JSON.parse(outLine);

    assert.equal(metrics.res.size, sizeMb * 1024 * 1024);
    assert.equal(metrics.res.md5, expectedMd5);
    assert.equal(metrics.res.sha256, expectedSha256);

    return metrics;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("computeFileHashesStreaming maintains bounded RSS/heap/external memory across 32MB and 128MB fixtures", () => {
  const m32 = runIsolatedStreamingBenchmark(32);
  const m128 = runIsolatedStreamingBenchmark(128);

  const rssDelta32 = m32.peakRssMb - m32.before.rssMb;
  const rssDelta128 = m128.peakRssMb - m128.before.rssMb;
  const arrayBufDelta128 = m128.after.arrayBuffersMb - m128.before.arrayBuffersMb;

  // Streaming a 128MB file must not allocate 128MB of RSS/heap/external buffers
  assert.ok(rssDelta32 < 64, `32MB RSS delta too high: ${rssDelta32.toFixed(2)}MB`);
  assert.ok(rssDelta128 < 64, `128MB RSS delta too high: ${rssDelta128.toFixed(2)}MB`);
  assert.ok(arrayBufDelta128 < 32, `128MB arrayBuffers delta too high: ${arrayBufDelta128.toFixed(2)}MB`);
  console.log("RSS_BENCHMARK_32MB:", JSON.stringify(m32));
  console.log("RSS_BENCHMARK_128MB:", JSON.stringify(m128));
});

test("computeFileHashesStreaming handles stream interruption cleanly", async () => {
  const dir = makeTmpDir();
  try {
    await assert.rejects(() =>
      computeFileHashesStreaming(path.join(dir, "nonexistent.enc"))
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
