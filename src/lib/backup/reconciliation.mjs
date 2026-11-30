import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { deleteDriveFile } from "./googleDrive.mjs";
import { logger, sanitizeError } from "../logger.js";

export const DEFAULT_RECONCILIATION_PATH = path.join(
  process.cwd(),
  "backups",
  "drive-reconciliation.json"
);

function readLedger(reconciliationPath) {
  if (!fs.existsSync(reconciliationPath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(reconciliationPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLedgerAtomic(reconciliationPath, entries) {
  const dir = path.dirname(reconciliationPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${reconciliationPath}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), "utf8");
  fs.renameSync(tmpPath, reconciliationPath);
}

/**
 * Persists a sanitized reconciliation record for an incomplete Google Drive
 * `.enc` archive whose manifest upload and immediate cleanup both failed.
 * Never stores secrets, tokens, keys, or customer PII.
 */
export function recordIncompleteDriveUpload(
  entry,
  { reconciliationPath = DEFAULT_RECONCILIATION_PATH } = {}
) {
  const fileId = String(entry?.incompleteEncFileId || "").trim();
  if (!fileId) return null;

  const ledger = readLedger(reconciliationPath);
  const nowIso = new Date().toISOString();
  const sanitizedRecord = {
    incompleteEncFileId: fileId,
    folderId: String(entry.folderId || ""),
    encFileName: String(entry.encFileName || ""),
    manifestFileName: String(entry.manifestFileName || ""),
    errorCategory: String(entry.errorCategory || "cleanup_error"),
    ...(typeof entry.httpStatus === "number" ? { httpStatus: entry.httpStatus } : {}),
    status: "pending_cleanup",
    recordedAt: nowIso,
    updatedAt: nowIso,
  };

  const existingIdx = ledger.findIndex((r) => r.incompleteEncFileId === fileId);
  if (existingIdx >= 0) {
    ledger[existingIdx] = {
      ...ledger[existingIdx],
      ...sanitizedRecord,
      recordedAt: ledger[existingIdx].recordedAt || nowIso,
    };
  } else {
    ledger.push(sanitizedRecord);
  }

  writeLedgerAtomic(reconciliationPath, ledger);
  return sanitizedRecord;
}

export function getPendingReconciliations(
  reconciliationPath = DEFAULT_RECONCILIATION_PATH
) {
  return readLedger(reconciliationPath).filter(
    (r) => r.status === "pending_cleanup"
  );
}

/**
 * Attempts idempotent cleanup of all pending incomplete Google Drive `.enc`
 * archives recorded in the durable local ledger. Never deletes valid backups.
 */
export async function reconcilePendingDriveCleanups({
  drive,
  reconciliationPath = DEFAULT_RECONCILIATION_PATH,
  retryOptions = {},
} = {}) {
  const ledger = readLedger(reconciliationPath);
  const pending = ledger.filter((r) => r.status === "pending_cleanup");

  let attempted = 0;
  let resolved = 0;
  let failed = 0;

  for (const record of pending) {
    attempted++;
    try {
      await deleteDriveFile(drive, record.incompleteEncFileId, { retryOptions });
      record.status = "resolved";
      record.resolvedAt = new Date().toISOString();
      record.updatedAt = record.resolvedAt;
      resolved++;
    } catch (err) {
      failed++;
      const sanitized = sanitizeError(err, { fallbackCategory: "cleanup_error" });
      record.errorCategory = sanitized.errorCategory;
      if (sanitized.httpStatus) record.httpStatus = sanitized.httpStatus;
      record.updatedAt = new Date().toISOString();
      logger.warn("backup.drive.reconcile_failed", {
        service: "google-drive",
        operation: "reconcilePendingDriveCleanups",
        outcome: "reconcile_pending",
        ...sanitized,
      });
    }
  }

  if (attempted > 0) {
    writeLedgerAtomic(reconciliationPath, ledger);
  }

  return {
    attempted,
    resolved,
    failed,
    pending: ledger.filter((r) => r.status === "pending_cleanup").length,
  };
}

