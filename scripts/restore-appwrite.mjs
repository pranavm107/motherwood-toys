#!/usr/bin/env node
/**
 * MotherWood Toys — Encrypted Appwrite Staging Restore Script
 *
 * Decrypts an AES-256-GCM backup archive (from local file or Google Drive file ID),
 * verifies manifest & SHA-256 checksums, and restores ONLY to an explicit STAGING
 * Appwrite project (unconditionally refuses production projects).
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

const TRANSIENT_NETWORK_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

export function isTransientRestoreError(err) {
  if (!err || typeof err !== "object") return false;
  const status = Number(err.code ?? err.status ?? err.response?.status);
  if (status === 429 || status >= 500) return true;
  if (status >= 400 && status < 500) return false;
  const netCode = String(err.code || err.cause?.code || "").toUpperCase();
  if (TRANSIENT_NETWORK_CODES.has(netCode)) return true;
  return err.name === "TimeoutError" || err.name === "AbortError";
}

export async function upsertRowWithRetry(
  tablesDB,
  params,
  {
    maxAttempts = 3,
    baseDelayMs = 150,
    maxDelayMs = 2000,
    sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)),
    randomFn = Math.random,
  } = {}
) {
  let attempt = 0;
  while (true) {
    attempt++;
    try {
      await tablesDB.upsertRow(params);
      return { ok: true, attempts: attempt, retried: attempt > 1 };
    } catch (err) {
      const transient = isTransientRestoreError(err);
      if (!transient || attempt >= maxAttempts) {
        return {
          ok: false,
          attempts: attempt,
          retried: attempt > 1,
          transient,
          error: err,
        };
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(exp * 0.25 * randomFn());
      await sleepImpl(exp + jitter);
    }
  }
}

export function parseArgs(argv) {
  const args = {
    file: "",
    driveFileId: "",
    dryRun: false,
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
    } else if (
      argv[i] === "--allow-production" ||
      argv[i].startsWith("--confirm-project-id")
    ) {
      throw new Error(
        "Production restoration override flags are prohibited; restore-appwrite.mjs only supports staging projects."
      );
    }
  }
  return args;
}

export function isAppwriteNotFoundError(err) {
  if (!err || typeof err !== "object") return false;
  const code = Number(err.code ?? err.status ?? err.response?.status);
  const type = String(err.type || "").toLowerCase();
  return (
    code === 404 ||
    type === "storage_file_not_found" ||
    type === "document_not_found" ||
    type === "row_not_found"
  );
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
  tablesDBOverride = null,
  storageOverride = null,
  env = process.env,
  retryOptions = {},
}) {
  if (!file && !driveFileId) {
    throw new Error("Either --file=<path.enc> or --drive-file-id=<id> is required.");
  }
  if (file && driveFileId) {
    throw new Error("Specify only one of --file or --drive-file-id.");
  }

  const key32 = parseEncryptionKey(env.BACKUP_ENCRYPTION_KEY);

  let envelope;
  let source = "local";
  if (driveFileId) {
    const { drive } = driveClient || createDriveClient(env);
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

  const requiredRestoreVars = [
    "RESTORE_APPWRITE_ENDPOINT",
    "RESTORE_APPWRITE_PROJECT_ID",
    "RESTORE_APPWRITE_API_KEY",
    "RESTORE_APPWRITE_DATABASE_ID",
    "RESTORE_APPWRITE_BUCKET_ID",
  ];
  const missingVars = requiredRestoreVars.filter(
    (name) => !String(env[name] || "").trim()
  );
  if (missingVars.length > 0) {
    throw new Error(
      `Missing required staging restore environment variables: ${missingVars.join(", ")}.`
    );
  }

  const targetEndpoint = String(env.RESTORE_APPWRITE_ENDPOINT).trim();
  const targetProjectId = String(env.RESTORE_APPWRITE_PROJECT_ID).trim();
  const targetApiKey = String(env.RESTORE_APPWRITE_API_KEY).trim();
  const targetDatabaseId = String(env.RESTORE_APPWRITE_DATABASE_ID).trim();
  const targetBucketId = String(env.RESTORE_APPWRITE_BUCKET_ID).trim();

  const prodProjectId = String(env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "").trim();
  if (prodProjectId && targetProjectId === prodProjectId) {
    throw new Error(
      "Refusing to restore: RESTORE_APPWRITE_PROJECT_ID matches production NEXT_PUBLIC_APPWRITE_PROJECT_ID."
    );
  }

  let tablesDB = tablesDBOverride;
  let storage = storageOverride;
  if (!tablesDB || !storage) {
    const client = new Client()
      .setEndpoint(targetEndpoint)
      .setProject(targetProjectId)
      .setKey(targetApiKey);
    tablesDB = tablesDB || new TablesDB(client);
    storage = storage || new Storage(client);
  }

  // Verify staging database and storage bucket exist and are accessible before writing any data.
  await tablesDB.get({ databaseId: targetDatabaseId });
  await storage.getBucket({ bucketId: targetBucketId });

  let restoredFiles = 0;
  let skippedFiles = 0;
  for (const f of bundle.files) {
    const permissions = f.$id.startsWith("ref-")
      ? []
      : [Permission.read(Role.any())];

    let fileExists = false;
    try {
      await storage.getFile({ bucketId: targetBucketId, fileId: f.$id });
      fileExists = true;
      skippedFiles++;
    } catch (err) {
      if (!isAppwriteNotFoundError(err)) {
        throw err;
      }
    }

    if (!fileExists) {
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
  const retriedRows = {};
  const skippedRows = {};
  const failedRows = [];

  for (const [tableId, rows] of Object.entries(bundle.tables)) {
    let count = 0;
    let tableRetried = 0;
    let tableSkipped = 0;

    for (const row of rows) {
      if (!row?.$id) {
        tableSkipped++;
        continue;
      }
      const data = stripSystemFields(row);
      const res = await upsertRowWithRetry(
        tablesDB,
        {
          databaseId: targetDatabaseId,
          tableId,
          rowId: row.$id,
          data,
        },
        retryOptions
      );

      if (res.ok) {
        count++;
        if (res.retried) tableRetried++;
      } else {
        const sanitized = sanitizeError(res.error, {
          fallbackCategory: res.transient ? "transient_exhausted" : "permanent_error",
        });
        failedRows.push({
          tableId,
          rowId: row.$id,
          attempts: res.attempts,
          transient: res.transient,
          ...sanitized,
        });
        logger.warn("restore.row.failed", {
          service: "restore",
          operation: "runRestore",
          outcome: "row_failed",
          attempt: res.attempts,
          ...sanitized,
        });
      }
    }
    restoredRows[tableId] = count;
    retriedRows[tableId] = tableRetried;
    skippedRows[tableId] = tableSkipped;
  }

  return {
    mode: "restore",
    source,
    targetProjectId,
    restoredFiles,
    skippedFiles,
    restoredRows,
    retriedRows,
    skippedRows,
    failedRows,
    partialFailure: failedRows.length > 0,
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
      if (res.partialFailure) {
        logger.error("restore.partial_failure", {
          service: "restore",
          operation: args.dryRun ? "appwrite_restore_dry_run" : "appwrite_restore",
          durationMs: Date.now() - startedAt,
          recordCount: res.failedRows?.length || 0,
          outcome: "partial_failure",
        });
        process.exitCode = 1;
        return;
      }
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
