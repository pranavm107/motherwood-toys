#!/usr/bin/env node
/**
 * MotherWood Toys — Read-Only Google Drive Backup Verification Command
 *
 * Strictly read-only: never writes to Google Drive, Appwrite, or local disk,
 * and never prints encryption keys, OAuth tokens, or customer PII.
 *
 * Usage:
 *   node --env-file=.env.local scripts/verify-drive-backup.mjs
 *   node --env-file=.env.local scripts/verify-drive-backup.mjs --folder=monthly
 *   node --env-file=.env.local scripts/verify-drive-backup.mjs --drive-file-id=<FILE_ID>
 *   node --env-file=.env.local scripts/verify-drive-backup.mjs --metadata-only
 */

import {
  decryptBackupBundle,
  parseEncryptionKey,
} from "../src/lib/backup/crypto.mjs";
import {
  createDriveClient,
  downloadDriveFile,
  listFilesInFolder,
} from "../src/lib/backup/googleDrive.mjs";
import { logger, sanitizeError } from "../src/lib/logger.js";
import { verifyBundleIntegrity } from "./restore-appwrite.mjs";

export function printHelp() {
  console.log(`MotherWood Toys — Read-Only Google Drive Backup Verification

Usage:
  node --env-file=.env.local scripts/verify-drive-backup.mjs [options]

Options:
  --drive-file-id=<id>   Verify a specific Google Drive .enc file ID directly
  --folder=<name>        Subfolder to inspect when --drive-file-id is omitted: daily | monthly (default: daily)
  --metadata-only        List and verify Drive metadata only without downloading or decrypting
  --help                 Show this help message
`);
}

export function parseVerifyArgs(argv) {
  const args = {
    driveFileId: "",
    folder: "daily",
    metadataOnly: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      return args;
    } else if (arg === "--metadata-only") {
      args.metadataOnly = true;
    } else if (arg.startsWith("--drive-file-id=")) {
      args.driveFileId = arg.slice("--drive-file-id=".length).trim();
    } else if (arg === "--drive-file-id" && argv[i + 1]) {
      args.driveFileId = argv[++i].trim();
    } else if (arg.startsWith("--folder=")) {
      args.folder = arg.slice("--folder=".length).trim().toLowerCase();
    } else if (arg === "--folder" && argv[i + 1]) {
      args.folder = argv[++i].trim().toLowerCase();
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  if (args.folder !== "daily" && args.folder !== "monthly") {
    throw new Error(`Invalid --folder "${args.folder}". Must be "daily" or "monthly".`);
  }

  return args;
}

export async function findLatestDriveBackup(drive, rootFolderId, subfolderName) {
  const rootEntries = await listFilesInFolder(drive, rootFolderId, {
    name: subfolderName,
  });
  const subfolder = rootEntries.find(
    (f) => f.mimeType === "application/vnd.google-apps.folder"
  );
  if (!subfolder?.id) {
    throw new Error(`Drive subfolder "${subfolderName}" not found.`);
  }

  const files = await listFilesInFolder(drive, subfolder.id);
  const archives = files
    .filter((f) => typeof f.name === "string" && f.name.endsWith(".enc"))
    .sort((a, b) => {
      const timeCmp = String(b.createdTime || "").localeCompare(
        String(a.createdTime || "")
      );
      if (timeCmp !== 0) return timeCmp;
      return String(b.name || "").localeCompare(String(a.name || ""));
    });

  if (archives.length === 0) {
    throw new Error(`No .enc backup archives found in Drive "${subfolderName}/".`);
  }

  const latestArchive = archives[0];
  const expectedManifestName = latestArchive.name.replace(/\.enc$/, ".manifest.json");
  const manifestFile = files.find((f) => f.name === expectedManifestName) || null;

  return {
    subfolderId: subfolder.id,
    archiveCount: archives.length,
    latestArchive,
    manifestFile,
  };
}

export async function verifyDriveBackup({
  driveFileId = "",
  folder = "daily",
  metadataOnly = false,
  driveClient = null,
  encryptionKeyRaw = process.env.BACKUP_ENCRYPTION_KEY,
} = {}) {
  const { drive, folderId } = driveClient || createDriveClient();

  let targetFileId = driveFileId;
  let targetMeta = null;
  let manifestFile = null;
  let archiveCount = null;
  let sourceLocation = "direct-file-id";

  if (!targetFileId) {
    const discovered = await findLatestDriveBackup(drive, folderId, folder);
    targetFileId = discovered.latestArchive.id;
    targetMeta = discovered.latestArchive;
    manifestFile = discovered.manifestFile;
    archiveCount = discovered.archiveCount;
    sourceLocation = `${folder}/`;
  }

  if (metadataOnly) {
    if (!targetMeta) {
      const { metadata } = await downloadDriveFile(drive, targetFileId);
      targetMeta = metadata;
    }
    return {
      mode: "read-only-metadata",
      sourceLocation,
      archiveCount,
      fileId: targetFileId,
      fileName: targetMeta?.name || null,
      createdTime: targetMeta?.createdTime || null,
      sizeBytes: targetMeta?.size !== undefined ? Number(targetMeta.size) : null,
      manifestPresent: Boolean(manifestFile),
      decrypted: false,
      verified: Boolean(targetMeta?.id),
    };
  }

  const key32 = parseEncryptionKey(encryptionKeyRaw);
  const downloaded = await downloadDriveFile(drive, targetFileId);
  const meta = downloaded.metadata || targetMeta;

  const { bundle, plaintextSha256, envelopeSha256 } = decryptBackupBundle(
    downloaded.buffer,
    key32
  );
  verifyBundleIntegrity(bundle);

  let manifestChecked = false;
  let manifestMatched = null;
  if (manifestFile?.id) {
    const manifestDownload = await downloadDriveFile(drive, manifestFile.id);
    const parsedManifest = JSON.parse(manifestDownload.buffer.toString("utf8"));
    manifestChecked = true;
    manifestMatched =
      parsedManifest.envelopeSha256 === envelopeSha256 &&
      parsedManifest.plaintextSha256 === plaintextSha256;
    if (!manifestMatched) {
      throw new Error("Companion Google Drive manifest SHA-256 mismatch.");
    }
  }

  const privateRefFileCount = bundle.files.filter((f) =>
    String(f.$id || "").startsWith("ref-")
  ).length;

  return {
    mode: "read-only-full-verify",
    sourceLocation,
    archiveCount,
    fileId: targetFileId,
    fileName: meta?.name || null,
    createdTime: meta?.createdTime || null,
    sizeBytes: downloaded.buffer.length,
    driveChecksumVerified: true,
    manifestChecked,
    manifestMatched,
    decrypted: true,
    bundleIntegrityVerified: true,
    envelopeSha256,
    plaintextSha256,
    tableCounts: Object.fromEntries(
      Object.entries(bundle.manifest.tables || {}).map(([k, v]) => [k, v.rowCount])
    ),
    fileCount: bundle.files.length,
    privateRefFileCount,
    verified: true,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let args;
  try {
    args = parseVerifyArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Argument error: ${err.message}`);
    process.exit(1);
  }

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const startedAt = Date.now();
  logger.info("backup.verify.started", {
    service: "backup-verify",
    operation: args.metadataOnly ? "drive_metadata_verify" : "drive_full_verify",
    outcome: "started",
  });

  verifyDriveBackup(args)
    .then((result) => {
      logger.info("backup.verify.completed", {
        service: "backup-verify",
        operation: args.metadataOnly ? "drive_metadata_verify" : "drive_full_verify",
        durationMs: Date.now() - startedAt,
        fileCount: result.fileCount ?? 0,
        outcome: "success",
      });
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      logger.error("backup.verify.failed", {
        service: "backup-verify",
        operation: args.metadataOnly ? "drive_metadata_verify" : "drive_full_verify",
        durationMs: Date.now() - startedAt,
        outcome: "failed",
        ...sanitizeError(err, { fallbackCategory: "backup_verify_error" }),
      });
      console.error(`Verification failed: ${err.message}`);
      process.exit(1);
    });
}
