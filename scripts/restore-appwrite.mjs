#!/usr/bin/env node
/**
 * MotherWood Toys — Encrypted Appwrite Restore Script
 *
 * Decrypts an AES-256-GCM backup archive (from local file or Google Drive file ID),
 * verifies manifest & SHA-256 checksums, and restores to a STAGING Appwrite project
 * (refuses production unless explicitly confirmed).
 *
 * Usage:
 *   node scripts/restore-appwrite.mjs --file=./backups/tmp/motherwood-backup-YYYY-MM-DD.enc --dry-run
 *   node scripts/restore-appwrite.mjs --drive-file-id=<FILE_ID> --dry-run
 *   node scripts/restore-appwrite.mjs --drive-file-id=<FILE_ID>
 */

import fs from "node:fs";
import { Client, Permission, Role, Storage, TablesDB } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import {
  decryptBackupBundle,
  parseEncryptionKey,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import {
  createDriveClient,
  downloadDriveFile,
} from "../src/lib/backup/googleDrive.mjs";
import { logger, sanitizeError } from "../src/lib/logger.js";

const SYSTEM_FIELDS = new Set([
  "$id",
  "$sequence",
  "$tableId",
  "$databaseId",
  "$createdAt",
  "$updatedAt",
  "$permissions",
]);

function parseArgs(argv) {
  const args = {
    file: "",
    driveFileId: "",
    dryRun: false,
    allowProduction: false,
    confirmProjectId: "",
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--file" && argv[i + 1]) {
      args.file = argv[i + 1];
      i++;
    } else if (argv[i].startsWith("--file=")) {
      args.file = argv[i].split("=")[1] || "";
    } else if (argv[i] === "--drive-file-id" && argv[i + 1]) {
      args.driveFileId = argv[i + 1];
      i++;
    } else if (argv[i].startsWith("--drive-file-id=")) {
      args.driveFileId = argv[i].split("=")[1] || "";
    } else if (argv[i] === "--dry-run") {
      args.dryRun = true;
    } else if (argv[i] === "--allow-production") {
      args.allowProduction = true;
    } else if (argv[i].startsWith("--confirm-project-id=")) {
      args.confirmProjectId = argv[i].split("=")[1] || "";
    }
  }
  return args;
}

export function verifyBundleIntegrity(bundle) {
  if (!bundle?.manifest || !bundle?.tables || !Array.isArray(bundle?.files)) {
    throw new Error("Corrupted backup bundle structure.");
  }

  for (const [tableId, meta] of Object.entries(bundle.manifest.tables || {})) {
    const rows = bundle.tables[tableId] || [];
    if (rows.length !== meta.rowCount) {
      throw new Error(`Row count mismatch on table ${tableId}.`);
    }
    const actualHash = sha256Hex(Buffer.from(JSON.stringify(rows), "utf8"));
    if (actualHash !== meta.sha256) {
      throw new Error(`Checksum mismatch on table ${tableId}.`);
    }
  }

  const manifestFiles = new Map(
    (bundle.manifest.files || []).map((f) => [f.fileId, f])
  );

  for (const file of bundle.files) {
    const buf = Buffer.from(file.dataBase64, "base64");
    const actualHash = sha256Hex(buf);
    if (actualHash !== file.sha256) {
      throw new Error(`Checksum mismatch on file ${file.$id}.`);
    }
    const expected = manifestFiles.get(file.$id);
    if (!expected || expected.sha256 !== actualHash) {
      throw new Error(`Manifest mismatch on file ${file.$id}.`);
    }
    if (file.$id.startsWith("ref-") && file.$permissions?.length > 0) {
      throw new Error(
        `Security check failed: private file ${file.$id} has public permissions.`
      );
    }
  }

  return true;
}

function stripSystemFields(row) {
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    if (!SYSTEM_FIELDS.has(k)) clean[k] = v;
  }
  return clean;
}

export async function runRestore({
  file = "",
  driveFileId = "",
  driveClient = null,
  dryRun = false,
  allowProduction = false,
  confirmProjectId = "",
}) {
  if (!file && !driveFileId) {
    throw new Error("Either --file=<path.enc> or --drive-file-id=<id> is required.");
  }
  if (file && driveFileId) {
    throw new Error("Specify only one of --file or --drive-file-id.");
  }

  const key32 = parseEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);

  let envelope;
  let source = "local";
  if (driveFileId) {
    const { drive } = driveClient || createDriveClient();
    const downloaded = await downloadDriveFile(drive, driveFileId);
    envelope = downloaded.buffer;
    source = `google-drive:${driveFileId}`;
  } else {
    envelope = fs.readFileSync(file);
  }

  const { bundle, envelopeSha256 } = decryptBackupBundle(envelope, key32);

  verifyBundleIntegrity(bundle);

  if (dryRun) {
    return {
      mode: "dry-run",
      source,
      verified: true,
      envelopeSha256,
      tables: Object.fromEntries(
        Object.entries(bundle.manifest.tables).map(([k, v]) => [k, v.rowCount])
      ),
      fileCount: bundle.files.length,
    };
  }

  const targetEndpoint =
    process.env.RESTORE_APPWRITE_ENDPOINT ||
    process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
  const targetProjectId = process.env.RESTORE_APPWRITE_PROJECT_ID;
  const targetApiKey = process.env.RESTORE_APPWRITE_API_KEY;
  const targetDatabaseId =
    process.env.RESTORE_APPWRITE_DATABASE_ID ||
    process.env.APPWRITE_DATABASE_ID;
  const targetBucketId =
    process.env.RESTORE_APPWRITE_BUCKET_ID ||
    process.env.APPWRITE_IMAGES_BUCKET_ID ||
    "motherwood_media";

  if (!targetEndpoint || !targetProjectId || !targetApiKey || !targetDatabaseId) {
    throw new Error(
      "Missing RESTORE_APPWRITE_* staging environment variables."
    );
  }

  const prodProjectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
  if (
    targetProjectId === prodProjectId &&
    (!allowProduction || confirmProjectId !== prodProjectId)
  ) {
    throw new Error(
      "Refusing to restore into the production Appwrite project without --allow-production --confirm-project-id."
    );
  }

  const client = new Client()
    .setEndpoint(targetEndpoint)
    .setProject(targetProjectId)
    .setKey(targetApiKey);
  const tablesDB = new TablesDB(client);
  const storage = new Storage(client);

  let restoredFiles = 0;
  for (const f of bundle.files) {
    const permissions = f.$id.startsWith("ref-")
      ? []
      : [Permission.read(Role.any())];

    try {
      await storage.getFile({ bucketId: targetBucketId, fileId: f.$id });
    } catch {
      const buf = Buffer.from(f.dataBase64, "base64");
      await storage.createFile({
        bucketId: targetBucketId,
        fileId: f.$id,
        file: InputFile.fromBuffer(buf, f.name),
        permissions,
      });
      restoredFiles++;
    }
  }

  const restoredRows = {};
  for (const [tableId, rows] of Object.entries(bundle.tables)) {
    let count = 0;
    for (const row of rows) {
      const data = stripSystemFields(row);
      await tablesDB.upsertRow({
        databaseId: targetDatabaseId,
        tableId,
        rowId: row.$id,
        data,
      });
      count++;
    }
    restoredRows[tableId] = count;
  }

  return {
    mode: "restore",
    source,
    targetProjectId,
    restoredFiles,
    restoredRows,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  logger.info("restore.started", {
    service: "restore",
    operation: args.dryRun ? "appwrite_restore_dry_run" : "appwrite_restore",
    outcome: "started",
  });
  runRestore(args)
    .then((res) => {
      logger.info("restore.completed", {
        service: "restore",
        operation: args.dryRun ? "appwrite_restore_dry_run" : "appwrite_restore",
        durationMs: Date.now() - startedAt,
        fileCount: res.restoredFiles ?? res.fileCount ?? 0,
        outcome: "success",
      });
    })
    .catch((err) => {
      logger.error("restore.failed", {
        service: "restore",
        operation: args.dryRun ? "appwrite_restore_dry_run" : "appwrite_restore",
        durationMs: Date.now() - startedAt,
        outcome: "failed",
        ...sanitizeError(err, { fallbackCategory: "restore_error" }),
      });
      process.exit(1);
    });
}
