#!/usr/bin/env node
/**
 * MotherWood Toys — Encrypted Appwrite Backup Script
 *
 * Exports all 8 configured Appwrite tables (cursor-paginated) + complete
 * motherwood_media bucket via bounded-memory streaming, generates SHA-256
 * manifest, encrypts with AES-256-GCM, and optionally uploads to Google Drive
 * (daily/ with 30-day retention, monthly/ with 12-month retention).
 *
 * Usage:
 *   node scripts/backup-appwrite.mjs --out ./backups/tmp
 *   node scripts/backup-appwrite.mjs --upload
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, Query, Storage, TablesDB } from "node-appwrite";
import {
  encryptBackupJsonFileToEnvelope,
  parseEncryptionKey,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import {
  createDriveClient,
  deleteDriveFile,
  enforceFolderRetention,
  ensureSubfolder,
  uploadEncryptedArchive,
} from "../src/lib/backup/googleDrive.mjs";
import {
  getBackupTablesConfig,
  validateBackupTablesExist,
} from "../src/lib/backup/tableRegistry.mjs";
import {
  DEFAULT_RECONCILIATION_PATH,
  recordIncompleteDriveUpload,
} from "../src/lib/backup/reconciliation.mjs";
import { logger, sanitizeError } from "../src/lib/logger.js";

function parseArgs(argv) {
  const args = { upload: false, outDir: "" };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--upload") args.upload = true;
    if (argv[i] === "--out" && argv[i + 1]) {
      args.outDir = argv[i + 1];
      i++;
    } else if (argv[i].startsWith("--out=")) {
      args.outDir = argv[i].split("=")[1] || "";
    }
  }
  return args;
}

export function defaultIsPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM means the process exists but is owned by another user
    return err?.code === "EPERM";
  }
}

function readLockRecord(lockPath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    if (parsed && Number.isInteger(parsed.pid) && typeof parsed.token === "string") {
      return parsed;
    }
    return parsed && Number.isInteger(parsed.pid) ? parsed : null;
  } catch {
    return null;
  }
}

function isLockRecordStale(existing, lockPath, { isPidAlive, corruptGraceMs, nowMs }) {
  if (existing && Number.isInteger(existing.pid)) {
    return {
      stale: !isPidAlive(existing.pid),
      reason: "dead_pid",
      pid: existing.pid,
      token: existing.token || null,
    };
  }

  let ageMs = 0;
  try {
    ageMs = nowMs() - fs.statSync(lockPath).mtimeMs;
  } catch {
    ageMs = corruptGraceMs + 1;
  }

  return {
    stale: ageMs >= corruptGraceMs,
    reason: "corrupt_lock",
    pid: null,
    token: null,
  };
}

/**
 * Acquires an exclusive process lockfile with ownership-safe stale-lock recovery.
 * - Associates ownership with `{ pid, token, startedAt }`.
 * - Uses an exclusive `.recover` mutex so two processes inspecting the same stale
 *   lock cannot race and delete a newly acquired lock.
 * - Only the exact `{ pid, token }` owner can release the lock.
 */
export function acquireProcessLock({
  lockPath = path.join(os.tmpdir(), "motherwood-appwrite-backup.lock"),
  isPidAlive = defaultIsPidAlive,
  corruptGraceMs = 60_000,
  nowMs = () => Date.now(),
  token = crypto.randomBytes(16).toString("hex"),
} = {}) {
  const lockPayload = JSON.stringify({
    pid: process.pid,
    token,
    startedAt: new Date(nowMs()).toISOString(),
  });

  const makeRelease = () => () => {
    try {
      const current = readLockRecord(lockPath);
      if (current?.pid === process.pid && current?.token === token) {
        fs.rmSync(lockPath, { force: true });
      }
    } catch {
      // Lock already removed or unreadable; do not delete another owner's lock
    }
  };

  try {
    const fd = fs.openSync(lockPath, "wx");
    fs.writeFileSync(fd, `${lockPayload}\n`);
    fs.closeSync(fd);
    return makeRelease();
  } catch (err) {
    if (err?.code !== "EEXIST") {
      throw err;
    }
  }

  const initialRecord = readLockRecord(lockPath);
  const initialCheck = isLockRecordStale(initialRecord, lockPath, {
    isPidAlive,
    corruptGraceMs,
    nowMs,
  });

  if (!initialCheck.stale) {
    throw new Error(
      `Another backup process is currently running (pid=${initialCheck.pid ?? "unknown"}, lockfile=${lockPath}).`
    );
  }

  // Acquire exclusive recovery mutex before modifying lockPath
  const recoverPath = `${lockPath}.recover`;
  let recoverAcquired = false;
  try {
    try {
      const rfd = fs.openSync(recoverPath, "wx");
      fs.writeFileSync(
        rfd,
        JSON.stringify({ pid: process.pid, token, startedAt: new Date(nowMs()).toISOString() })
      );
      fs.closeSync(rfd);
      recoverAcquired = true;
    } catch (recErr) {
      if (recErr?.code === "EEXIST") {
        // Check if the recovery mutex itself is stale (e.g. crashed during recovery)
        const recRecord = readLockRecord(recoverPath);
        const recCheck = isLockRecordStale(recRecord, recoverPath, {
          isPidAlive,
          corruptGraceMs,
          nowMs,
        });
        if (!recCheck.stale) {
          throw new Error(
            `Another backup process is already recovering or acquiring the lock (${lockPath}).`
          );
        }

        // Atomically claim the stale .recover mutex via rename so two contenders
        // cannot delete a newly created .recover mutex after inspecting the old one.
        const claimedRecoverPath = `${recoverPath}.${token}.claimed`;
        try {
          fs.renameSync(recoverPath, claimedRecoverPath);
        } catch (renameErr) {
          if (renameErr?.code === "ENOENT") {
            throw new Error(
              `Another backup process is already recovering or acquiring the lock (${lockPath}).`
            );
          }
          throw renameErr;
        }

        try {
          const claimedRec = readLockRecord(claimedRecoverPath);
          if (recCheck.token && claimedRec?.token !== recCheck.token) {
            throw new Error(
              `Recovery mutex ownership changed during recovery (${lockPath}).`
            );
          }
        } finally {
          fs.rmSync(claimedRecoverPath, { force: true });
        }

        logger.warn("backup.lock.recovery_mutex_recovered", {
          service: "backup",
          operation: "acquireProcessLock",
          outcome: "recovered",
          category: recCheck.reason,
        });

        const rfd = fs.openSync(recoverPath, "wx");
        fs.writeFileSync(
          rfd,
          JSON.stringify({ pid: process.pid, token, startedAt: new Date(nowMs()).toISOString() })
        );
        fs.closeSync(rfd);
        recoverAcquired = true;
      } else {
        throw recErr;
      }
    }

    // Re-verify inside the exclusive recovery mutex that lockPath is still the exact
    // stale lock we inspected (token/pid unchanged) and still stale.
    const currentRecord = readLockRecord(lockPath);
    if (currentRecord) {
      if (initialCheck.token && currentRecord.token !== initialCheck.token) {
        throw new Error(
          `Lock ownership changed while attempting recovery (pid=${currentRecord.pid}, lockfile=${lockPath}).`
        );
      }
      const recheck = isLockRecordStale(currentRecord, lockPath, {
        isPidAlive,
        corruptGraceMs,
        nowMs,
      });
      if (!recheck.stale) {
        throw new Error(
          `Another backup process is currently running (pid=${recheck.pid ?? "unknown"}, lockfile=${lockPath}).`
        );
      }
    }

    logger.warn("backup.lock.stale_recovered", {
      service: "backup",
      operation: "acquireProcessLock",
      outcome: "recovered",
      category: initialCheck.reason,
    });

    fs.rmSync(lockPath, { force: true });
    const fd = fs.openSync(lockPath, "wx");
    fs.writeFileSync(fd, `${lockPayload}\n`);
    fs.closeSync(fd);
    return makeRelease();
  } finally {
    if (recoverAcquired) {
      try {
        const rec = readLockRecord(recoverPath);
        if (rec?.pid === process.pid && rec?.token === token) {
          fs.rmSync(recoverPath, { force: true });
        }
      } catch {
        fs.rmSync(recoverPath, { force: true });
      }
    }
  }
}

async function exportTablePaginated(tablesDB, databaseId, tableId) {
  const rows = [];
  let cursor = null;

  while (true) {
    const queries = [Query.limit(100)];
    if (cursor) queries.push(Query.cursorAfter(cursor));

    const res = await tablesDB.listRows({
      databaseId,
      tableId,
      queries,
      total: false,
    });

    const batch = res.rows || [];
    rows.push(...batch);
    if (batch.length < 100) break;
    cursor = batch[batch.length - 1].$id;
  }

  return rows;
}

/**
 * Streams exported tables and bucket files into a temporary JSON bundle file
 * so media buffers are processed one file at a time without retaining all
 * base64-encoded file payloads in memory simultaneously.
 */
async function streamExportBundleToJsonFile({
  tablesDB,
  storage,
  databaseId,
  bucketId,
  projectId,
  tableSpecs,
  jsonFilePath,
}) {
  const tableManifest = {};
  const fileManifest = [];
  const tableCounts = {};

  const tempTablesDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-tables-"));
  const writeStream = fs.createWriteStream(jsonFilePath, { encoding: "utf8" });
  let streamError = null;
  const onStreamError = (err) => {
    streamError = err;
  };
  writeStream.on("error", onStreamError);

  const writeChunk = (str) =>
    new Promise((resolve, reject) => {
      if (streamError) {
        reject(streamError);
        return;
      }
      if (writeStream.write(str)) {
        resolve();
      } else {
        writeStream.once("drain", () => {
          if (streamError) reject(streamError);
          else resolve();
        });
      }
    });

  try {
    // 1. Export tables one at a time, computing per-table SHA-256 and writing to temp
    for (const { manifestKey, tableId } of tableSpecs) {
      const rows = await exportTablePaginated(tablesDB, databaseId, tableId);
      const rowsJson = JSON.stringify(rows);
      tableManifest[manifestKey] = {
        rowCount: rows.length,
        sha256: sha256Hex(Buffer.from(rowsJson, "utf8")),
      };
      tableCounts[manifestKey] = rows.length;
      fs.writeFileSync(path.join(tempTablesDir, `${manifestKey}.json`), rowsJson);
    }

    // 2. Write streaming JSON bundle: {"manifest":..., "tables":{...}, "files":[...]}
    await writeChunk('{"tables":{');
    for (let i = 0; i < tableSpecs.length; i++) {
      const { manifestKey } = tableSpecs[i];
      if (i > 0) await writeChunk(",");
      const rowsJson = fs.readFileSync(
        path.join(tempTablesDir, `${manifestKey}.json`),
        "utf8"
      );
      await writeChunk(`${JSON.stringify(manifestKey)}:${rowsJson}`);
    }
    await writeChunk('},"files":[');

    // 3. Stream bucket files one by one
    let cursor = null;
    let firstFile = true;

    while (true) {
      const queries = [Query.limit(100)];
      if (cursor) queries.push(Query.cursorAfter(cursor));

      const res = await storage.listFiles({ bucketId, queries });
      const batch = res.files || [];

      for (const meta of batch) {
        const arrayBuf = await storage.getFileDownload({
          bucketId,
          fileId: meta.$id,
        });
        const buf = Buffer.from(arrayBuf);
        const fileSha256 = sha256Hex(buf);
        const permissions = meta.$id.startsWith("ref-")
          ? []
          : Array.isArray(meta.$permissions)
            ? meta.$permissions
            : [];

        fileManifest.push({
          fileId: meta.$id,
          sizeOriginal: meta.sizeOriginal,
          isPrivate: meta.$id.startsWith("ref-"),
          sha256: fileSha256,
        });

        const fileEntryJson = JSON.stringify({
          $id: meta.$id,
          name: meta.name,
          mimeType: meta.mimeType,
          sizeOriginal: meta.sizeOriginal,
          $createdAt: meta.$createdAt,
          $updatedAt: meta.$updatedAt,
          $permissions: permissions,
          sha256: fileSha256,
          dataBase64: buf.toString("base64"),
        });

        await writeChunk(`${firstFile ? "" : ","}${fileEntryJson}`);
        firstFile = false;
      }

      if (batch.length < 100) break;
      cursor = batch[batch.length - 1].$id;
    }

    const now = new Date();
    const manifest = {
      version: 1,
      createdAt: now.toISOString(),
      projectId,
      databaseId,
      bucketId,
      tables: tableManifest,
      files: fileManifest,
    };

    await writeChunk(`],"manifest":${JSON.stringify(manifest)}}`);
    await new Promise((resolve, reject) => {
      writeStream.end(resolve);
      writeStream.on("error", reject);
    });

    return { now, manifest, tableCounts, fileCount: fileManifest.length };
  } catch (err) {
    writeStream.destroy();
    throw err;
  } finally {
    fs.rmSync(tempTablesDir, { recursive: true, force: true });
  }
}

async function uploadArchiveWithManifestRecovery(
  drive,
  folderId,
  {
    encFileName,
    manifestFileName,
    encFilePath,
    publicManifest,
    envelopeSha256,
    appProps,
    reconciliationPath = DEFAULT_RECONCILIATION_PATH,
  }
) {
  const encUpload = await uploadEncryptedArchive(drive, folderId, {
    fileName: encFileName,
    filePath: encFilePath,
    mimeType: "application/octet-stream",
    sha256: envelopeSha256,
    appProperties: appProps.enc,
    skipIfExists: appProps.skipIfExists,
  });

  if (encUpload.skipped) {
    return { encUpload, skipped: true };
  }

  try {
    await uploadEncryptedArchive(drive, folderId, {
      fileName: manifestFileName,
      buffer: Buffer.from(JSON.stringify(publicManifest, null, 2), "utf8"),
      mimeType: "application/json",
      appProperties: appProps.manifest,
      skipIfExists: appProps.skipIfExists,
    });
    return { encUpload, skipped: false };
  } catch (manifestErr) {
    const incompleteEncId = encUpload.file?.id || null;
    if (incompleteEncId) {
      try {
        await deleteDriveFile(drive, incompleteEncId);
        logger.warn("backup.drive.incomplete_cleaned", {
          service: "google-drive",
          operation: "uploadArchiveWithManifestRecovery",
          outcome: "cleaned",
          ...sanitizeError(manifestErr, { fallbackCategory: "upload_error" }),
        });
      } catch (cleanupErr) {
        const sanitizedCleanup = sanitizeError(cleanupErr, {
          fallbackCategory: "cleanup_error",
        });
        logger.error("backup.drive.cleanup_failed", {
          service: "google-drive",
          operation: "uploadArchiveWithManifestRecovery",
          outcome: "reconcile_required",
          ...sanitizedCleanup,
        });
        const reconciliation = {
          incompleteEncFileId: incompleteEncId,
          folderId,
          encFileName,
          manifestFileName,
          ...sanitizedCleanup,
        };
        recordIncompleteDriveUpload(reconciliation, { reconciliationPath });
        manifestErr.reconciliation = reconciliation;
      }
    }
    throw manifestErr;
  }
}

export async function uploadBackupToGoogleDrive({
  driveClient = null,
  envelope = null,
  encFilePath = "",
  publicManifest,
  envelopeSha256,
  isoDate,
  isoMonth,
  isFirstOfMonth,
  reconciliationPath = DEFAULT_RECONCILIATION_PATH,
}) {
  const { drive, folderId } = driveClient || createDriveClient();

  let tempEncPath = encFilePath;
  let ownsTempEnc = false;
  if (!tempEncPath && Buffer.isBuffer(envelope)) {
    tempEncPath = path.join(
      os.tmpdir(),
      `mw-upload-${crypto.randomBytes(6).toString("hex")}.enc`
    );
    fs.writeFileSync(tempEncPath, envelope);
    ownsTempEnc = true;
  }

  try {
    const dailyFolderId = await ensureSubfolder(drive, folderId, "daily");
    const monthlyFolderId = await ensureSubfolder(drive, folderId, "monthly");

    const dailyBase = `motherwood-backup-${isoDate}`;
    const dailyRes = await uploadArchiveWithManifestRecovery(drive, dailyFolderId, {
      encFileName: `${dailyBase}.enc`,
      manifestFileName: `${dailyBase}.manifest.json`,
      encFilePath: tempEncPath,
      publicManifest,
      envelopeSha256,
      reconciliationPath,
      appProps: {
        skipIfExists: false,
        enc: { backupType: "daily", backupDate: isoDate },
        manifest: { backupType: "daily-manifest", backupDate: isoDate },
      },
    });

    let monthlyFileId = null;
    let monthlySkipped = false;

    if (isFirstOfMonth) {
      const monthlyBase = `motherwood-backup-${isoMonth}`;
      const monthlyRes = await uploadArchiveWithManifestRecovery(
        drive,
        monthlyFolderId,
        {
          encFileName: `${monthlyBase}.enc`,
          manifestFileName: `${monthlyBase}.manifest.json`,
          encFilePath: tempEncPath,
          publicManifest,
          envelopeSha256,
          reconciliationPath,
          appProps: {
            skipIfExists: true,
            enc: { backupType: "monthly", backupMonth: isoMonth },
            manifest: { backupType: "monthly-manifest", backupMonth: isoMonth },
          },
        }
      );
      monthlyFileId = monthlyRes.encUpload.file?.id || null;
      monthlySkipped = monthlyRes.skipped;
    }

    // Enforce retention only after all uploads & manifests succeed
    const dailyPruned = await enforceFolderRetention(drive, dailyFolderId, 30);
    const monthlyPruned = await enforceFolderRetention(drive, monthlyFolderId, 12);

    return {
      driveUploaded: true,
      dailyFileId: dailyRes.encUpload.file?.id || null,
      monthlyFileId,
      monthlySkipped,
      dailyPruned,
      monthlyPruned,
    };
  } finally {
    if (ownsTempEnc && tempEncPath) {
      fs.rmSync(tempEncPath, { force: true });
    }
  }
}

export async function runBackup({
  upload = false,
  outDir = "",
  driveClient = null,
  tablesDBOverride = null,
  storageOverride = null,
  env = process.env,
  lockPath = undefined,
  reconciliationPath = DEFAULT_RECONCILIATION_PATH,
} = {}) {
  const releaseLock = acquireProcessLock({ ...(lockPath ? { lockPath } : {}) });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-backup-work-"));

  try {
    const endpoint = env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
    const projectId = env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
    const apiKey = env.APPWRITE_API_KEY;
    const databaseId = env.APPWRITE_DATABASE_ID;
    const bucketId = env.APPWRITE_IMAGES_BUCKET_ID || "motherwood_media";

    if (!endpoint || !projectId || !apiKey || !databaseId) {
      throw new Error("Missing Appwrite server environment variables.");
    }

    const key32 = parseEncryptionKey(env.BACKUP_ENCRYPTION_KEY);
    const tableSpecs = getBackupTablesConfig(env);

    let tablesDB = tablesDBOverride;
    let storage = storageOverride;
    if (!tablesDB || !storage) {
      const client = new Client()
        .setEndpoint(endpoint)
        .setProject(projectId)
        .setKey(apiKey);
      tablesDB = tablesDB || new TablesDB(client);
      storage = storage || new Storage(client);
    }

    await validateBackupTablesExist(tablesDB, databaseId, tableSpecs);

    const jsonBundlePath = path.join(workDir, "bundle.json");
    const encWorkPath = path.join(workDir, "archive.enc");

    const { now, manifest, tableCounts, fileCount } =
      await streamExportBundleToJsonFile({
        tablesDB,
        storage,
        databaseId,
        bucketId,
        projectId,
        tableSpecs,
        jsonFilePath: jsonBundlePath,
      });

    const { envelopeBytes, plaintextSha256, envelopeSha256 } =
      await encryptBackupJsonFileToEnvelope({
        jsonFilePath: jsonBundlePath,
        outFilePath: encWorkPath,
        key32,
      });

    // Remove plaintext JSON immediately after encryption finalizes
    fs.rmSync(jsonBundlePath, { force: true });

    const isoDate = now.toISOString().slice(0, 10);
    const isoMonth = now.toISOString().slice(0, 7);

    const publicManifest = {
      ...manifest,
      plaintextSha256,
      envelopeSha256,
    };

    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      const base = `motherwood-backup-${isoDate}`;
      fs.copyFileSync(encWorkPath, path.join(outDir, `${base}.enc`));
      fs.writeFileSync(
        path.join(outDir, `${base}.manifest.json`),
        JSON.stringify(publicManifest, null, 2)
      );
    }

    let driveResult = {
      driveUploaded: false,
      dailyFileId: null,
      monthlyFileId: null,
      monthlySkipped: false,
      dailyPruned: 0,
      monthlyPruned: 0,
    };

    if (upload) {
      driveResult = await uploadBackupToGoogleDrive({
        driveClient,
        encFilePath: encWorkPath,
        publicManifest,
        envelopeSha256,
        isoDate,
        isoMonth,
        isFirstOfMonth: now.getUTCDate() === 1,
        reconciliationPath,
      });
    }

    return {
      createdAt: now.toISOString(),
      tableCounts,
      fileCount,
      envelopeBytes,
      envelopeSha256,
      ...driveResult,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    releaseLock();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  logger.info("backup.started", {
    service: "backup",
    operation: args.upload ? "appwrite_backup_upload" : "appwrite_backup_local",
    outcome: "started",
  });
  runBackup(args)
    .then((res) => {
      logger.info("backup.completed", {
        service: "backup",
        operation: args.upload ? "appwrite_backup_upload" : "appwrite_backup_local",
        durationMs: Date.now() - startedAt,
        fileCount: res.fileCount,
        outcome: "success",
      });
    })
    .catch((err) => {
      logger.error("backup.failed", {
        service: "backup",
        operation: args.upload ? "appwrite_backup_upload" : "appwrite_backup_local",
        durationMs: Date.now() - startedAt,
        outcome: "failed",
        ...sanitizeError(err, { fallbackCategory: "backup_error" }),
      });
      process.exit(1);
    });
}
