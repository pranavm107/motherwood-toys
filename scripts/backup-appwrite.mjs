#!/usr/bin/env node
/**
 * MotherWood Toys — Encrypted Appwrite Backup Script
 *
 * Exports all 8 Appwrite tables (cursor-paginated) + complete motherwood_media
 * bucket, generates SHA-256 manifest, encrypts with AES-256-GCM, and optionally
 * uploads to Google Drive (daily/ with 30-day retention, monthly/ with 12-month
 * retention).
 *
 * Usage:
 *   node scripts/backup-appwrite.mjs --out ./backups/tmp
 *   node scripts/backup-appwrite.mjs --upload
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, Query, Storage, TablesDB } from "node-appwrite";
import {
  encryptBackupBundle,
  parseEncryptionKey,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import {
  createDriveClient,
  enforceFolderRetention,
  ensureSubfolder,
  uploadEncryptedArchive,
} from "../src/lib/backup/googleDrive.mjs";
import { logger, sanitizeError } from "../src/lib/logger.js";

const TABLES = [
  "products",
  "product_images",
  "enquiries",
  "workshops",
  "workshop_registrations",
  "instagram_posts",
  "site_settings",
  "enquiry_notes",
];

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

function acquireProcessLock() {
  const lockPath = path.join(os.tmpdir(), "motherwood-appwrite-backup.lock");
  try {
    const fd = fs.openSync(lockPath, "wx");
    fs.writeFileSync(fd, `${process.pid}\n${new Date().toISOString()}\n`);
    fs.closeSync(fd);
    return () => fs.rmSync(lockPath, { force: true });
  } catch (err) {
    if (err?.code === "EEXIST") {
      throw new Error(
        `Another backup process appears to be running (lockfile: ${lockPath}).`
      );
    }
    throw err;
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

async function exportBucketPaginated(storage, bucketId) {
  const files = [];
  let cursor = null;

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
      // Enforce private permissions for customer reference files
      const permissions = meta.$id.startsWith("ref-")
        ? []
        : Array.isArray(meta.$permissions)
          ? meta.$permissions
          : [];

      files.push({
        $id: meta.$id,
        name: meta.name,
        mimeType: meta.mimeType,
        sizeOriginal: meta.sizeOriginal,
        $createdAt: meta.$createdAt,
        $updatedAt: meta.$updatedAt,
        $permissions: permissions,
        sha256: sha256Hex(buf),
        dataBase64: buf.toString("base64"),
      });
    }

    if (batch.length < 100) break;
    cursor = batch[batch.length - 1].$id;
  }

  return files;
}

export async function uploadBackupToGoogleDrive({
  driveClient = null,
  envelope,
  publicManifest,
  envelopeSha256,
  isoDate,
  isoMonth,
  isFirstOfMonth,
}) {
  const { drive, folderId } = driveClient || createDriveClient();

  const dailyFolderId = await ensureSubfolder(drive, folderId, "daily");
  const monthlyFolderId = await ensureSubfolder(drive, folderId, "monthly");

  const dailyBase = `motherwood-backup-${isoDate}`;
  const dailyUpload = await uploadEncryptedArchive(drive, dailyFolderId, {
    fileName: `${dailyBase}.enc`,
    buffer: envelope,
    mimeType: "application/octet-stream",
    sha256: envelopeSha256,
    appProperties: {
      backupType: "daily",
      backupDate: isoDate,
    },
    skipIfExists: false,
  });

  await uploadEncryptedArchive(drive, dailyFolderId, {
    fileName: `${dailyBase}.manifest.json`,
    buffer: Buffer.from(JSON.stringify(publicManifest, null, 2), "utf8"),
    mimeType: "application/json",
    appProperties: {
      backupType: "daily-manifest",
      backupDate: isoDate,
    },
    skipIfExists: false,
  });

  let monthlyFileId = null;
  let monthlySkipped = false;

  if (isFirstOfMonth) {
    const monthlyBase = `motherwood-backup-${isoMonth}`;
    const monthlyUpload = await uploadEncryptedArchive(drive, monthlyFolderId, {
      fileName: `${monthlyBase}.enc`,
      buffer: envelope,
      mimeType: "application/octet-stream",
      sha256: envelopeSha256,
      appProperties: {
        backupType: "monthly",
        backupMonth: isoMonth,
      },
      skipIfExists: true,
    });

    monthlyFileId = monthlyUpload.file?.id || null;
    monthlySkipped = monthlyUpload.skipped;

    if (!monthlyUpload.skipped) {
      await uploadEncryptedArchive(drive, monthlyFolderId, {
        fileName: `${monthlyBase}.manifest.json`,
        buffer: Buffer.from(JSON.stringify(publicManifest, null, 2), "utf8"),
        mimeType: "application/json",
        appProperties: {
          backupType: "monthly-manifest",
          backupMonth: isoMonth,
        },
        skipIfExists: true,
      });
    }
  }

  // Enforce retention only after the new upload is verified
  const dailyPruned = await enforceFolderRetention(drive, dailyFolderId, 30);
  const monthlyPruned = await enforceFolderRetention(drive, monthlyFolderId, 12);

  return {
    driveUploaded: true,
    dailyFileId: dailyUpload.file?.id || null,
    monthlyFileId,
    monthlySkipped,
    dailyPruned,
    monthlyPruned,
  };
}

export async function runBackup({
  upload = false,
  outDir = "",
  driveClient = null,
} = {}) {
  const releaseLock = acquireProcessLock();
  try {
    const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
    const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
    const apiKey = process.env.APPWRITE_API_KEY;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const bucketId = process.env.APPWRITE_IMAGES_BUCKET_ID || "motherwood_media";

    if (!endpoint || !projectId || !apiKey || !databaseId) {
      throw new Error("Missing Appwrite server environment variables.");
    }

    const key32 = parseEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);

    const client = new Client()
      .setEndpoint(endpoint)
      .setProject(projectId)
      .setKey(apiKey);
    const tablesDB = new TablesDB(client);
    const storage = new Storage(client);

    const tablesData = {};
    const tableManifest = {};

    for (const tableId of TABLES) {
      const rows = await exportTablePaginated(tablesDB, databaseId, tableId);
      tablesData[tableId] = rows;
      tableManifest[tableId] = {
        rowCount: rows.length,
        sha256: sha256Hex(Buffer.from(JSON.stringify(rows), "utf8")),
      };
    }

    const files = await exportBucketPaginated(storage, bucketId);
    const fileManifest = files.map((f) => ({
      fileId: f.$id,
      sizeOriginal: f.sizeOriginal,
      isPrivate: f.$id.startsWith("ref-"),
      sha256: f.sha256,
    }));

    const now = new Date();
    const isoDate = now.toISOString().slice(0, 10);
    const isoMonth = now.toISOString().slice(0, 7);

    const manifest = {
      version: 1,
      createdAt: now.toISOString(),
      projectId,
      databaseId,
      bucketId,
      tables: tableManifest,
      files: fileManifest,
    };

    const bundle = { manifest, tables: tablesData, files };
    const { envelope, plaintextSha256, envelopeSha256 } = encryptBackupBundle(
      bundle,
      key32
    );

    const publicManifest = {
      ...manifest,
      plaintextSha256,
      envelopeSha256,
    };

    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      const base = `motherwood-backup-${isoDate}`;
      fs.writeFileSync(path.join(outDir, `${base}.enc`), envelope);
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
        envelope,
        publicManifest,
        envelopeSha256,
        isoDate,
        isoMonth,
        isFirstOfMonth: now.getUTCDate() === 1,
      });
    }

    return {
      createdAt: now.toISOString(),
      tableCounts: Object.fromEntries(
        Object.entries(tableManifest).map(([k, v]) => [k, v.rowCount])
      ),
      fileCount: files.length,
      envelopeBytes: envelope.length,
      envelopeSha256,
      ...driveResult,
    };
  } finally {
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
