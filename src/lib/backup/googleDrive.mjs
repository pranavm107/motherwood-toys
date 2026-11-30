import crypto from "node:crypto";
import fs from "node:fs";
import { Readable } from "node:stream";
import { google } from "googleapis";
import { computeFileHashesStreaming, sha256Hex } from "./crypto.mjs";
import { logger, sanitizeError } from "../logger.js";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export const DRIVE_TIMEOUTS = {
  oauth: 30_000,
  metadata: 30_000,
  upload: 120_000,
  download: 120_000,
};

export const RETRY_POLICY = {
  maxAttempts: 3,
  initialDelayMs: 1000,
  backoffMultiplier: 2,
  maxDelayMs: 8000,
};

const RETRYABLE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "ECONNREFUSED",
  "ECONNABORTED",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

const AMBIGUOUS_UPLOAD_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNABORTED",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const AMBIGUOUS_UPLOAD_STATUSES = new Set([408, 500, 502, 503, 504]);

export function parseOAuthClientConfig(
  env = process.env,
  { requireRefreshToken = true, requireFolderId = true } = {}
) {
  const clientId = (env.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  const refreshToken = (env.GOOGLE_OAUTH_REFRESH_TOKEN || "").trim();
  const folderId = (env.GOOGLE_DRIVE_BACKUP_FOLDER_ID || "").trim();

  if (!clientId) {
    throw new Error("Missing GOOGLE_OAUTH_CLIENT_ID.");
  }
  if (!clientSecret) {
    throw new Error("Missing GOOGLE_OAUTH_CLIENT_SECRET.");
  }
  if (requireRefreshToken && !refreshToken) {
    throw new Error("Missing GOOGLE_OAUTH_REFRESH_TOKEN.");
  }
  if (requireFolderId && !folderId) {
    throw new Error("Missing GOOGLE_DRIVE_BACKUP_FOLDER_ID.");
  }

  return { clientId, clientSecret, refreshToken, folderId };
}

export function createOAuth2Client({
  clientId,
  clientSecret,
  redirectUri = "http://localhost:3000/oauth2callback",
  refreshToken = "",
}) {
  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );
  if (refreshToken) {
    oauth2Client.setCredentials({ refresh_token: refreshToken });
  }
  return oauth2Client;
}

export async function refreshAccessToken(oauth2Client, retryOptions = {}) {
  const res = await withRetry(
    () =>
      Promise.race([
        oauth2Client.getAccessToken(),
        new Promise((_, reject) => {
          const t = setTimeout(() => {
            const err = new Error("Google OAuth2 token refresh timed out.");
            err.code = "ETIMEDOUT";
            reject(err);
          }, DRIVE_TIMEOUTS.oauth);
          t.unref?.();
        }),
      ]),
    {
      label: "Google OAuth2 token refresh",
      ...retryOptions,
    }
  );
  if (!res?.token) {
    throw new Error("Failed to obtain access token from OAuth refresh token.");
  }
  return res.token;
}

export function createDriveClient(env = process.env) {
  const { clientId, clientSecret, refreshToken, folderId } =
    parseOAuthClientConfig(env, {
      requireRefreshToken: true,
      requireFolderId: true,
    });
  const auth = createOAuth2Client({
    clientId,
    clientSecret,
    refreshToken,
  });
  const drive = google.drive({ version: "v3", auth });
  return { drive, folderId, auth };
}

export async function ensureRootBackupFolder(
  drive,
  folderName = "MotherWood Backups"
) {
  const q = `'root' in parents and name = '${escapeDriveQueryValue(folderName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

  const res = await withRetry(
    () =>
      drive.files.list(
        {
          q,
          pageSize: 10,
          fields: "files(id, name)",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive find root folder ${folderName}` }
  );

  const existing = res.data?.files?.[0];
  if (existing?.id) {
    return { id: existing.id, name: existing.name || folderName, created: false };
  }

  const created = await withRetry(
    () =>
      drive.files.create(
        {
          requestBody: {
            name: folderName,
            mimeType: "application/vnd.google-apps.folder",
          },
          fields: "id, name",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive create root folder ${folderName}` }
  );

  if (!created.data?.id) {
    throw new Error(`Failed to create Drive root folder '${folderName}'.`);
  }
  return {
    id: created.data.id,
    name: created.data.name || folderName,
    created: true,
  };
}

export function sanitizeDriveError(err) {
  return sanitizeError(err, { fallbackCategory: "google_drive_error" });
}

export function isRetryableError(err) {
  if (!err) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") {
    return true;
  }
  const rawStatus = err?.status ?? err?.response?.status ?? err?.code;
  const status = typeof rawStatus === "string" ? Number(rawStatus) : rawStatus;
  if (Number.isFinite(status) && RETRYABLE_STATUSES.has(status)) {
    return true;
  }
  const code = err?.code || err?.cause?.code || err?.errno;
  if (typeof code === "string" && RETRYABLE_CODES.has(code)) {
    return true;
  }
  return false;
}

function isAmbiguousUploadError(err) {
  if (!err) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") {
    return true;
  }
  const rawStatus = err?.status ?? err?.response?.status ?? err?.code;
  const status = typeof rawStatus === "string" ? Number(rawStatus) : rawStatus;
  if (Number.isFinite(status) && AMBIGUOUS_UPLOAD_STATUSES.has(status)) {
    return true;
  }
  const code = err?.code || err?.cause?.code || err?.errno;
  return typeof code === "string" && AMBIGUOUS_UPLOAD_CODES.has(code);
}

export function parseRetryAfterMs(err, nowMs = Date.now()) {
  const headers = err?.response?.headers;
  const raw =
    typeof headers?.get === "function"
      ? headers.get("retry-after")
      : headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (!raw) return null;

  const trimmed = String(raw).trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - nowMs);
  }
  return null;
}

export function computeRetryDelayMs({
  attempt,
  initialDelayMs = RETRY_POLICY.initialDelayMs,
  backoffMultiplier = RETRY_POLICY.backoffMultiplier,
  maxDelayMs = RETRY_POLICY.maxDelayMs,
  retryAfterMs = null,
  randomFn = Math.random,
} = {}) {
  const expDelay = initialDelayMs * backoffMultiplier ** Math.max(0, attempt - 1);
  const capped = Math.min(maxDelayMs, expDelay);
  const rawRand = Number(randomFn());
  const clampedRand = Number.isFinite(rawRand)
    ? Math.min(1, Math.max(0, rawRand))
    : 0.5;
  const jittered = Math.round(capped * (0.5 + 0.5 * clampedRand));
  if (typeof retryAfterMs === "number" && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    return Math.min(maxDelayMs, Math.max(jittered, retryAfterMs));
  }
  return Math.min(maxDelayMs, jittered);
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry(
  fn,
  {
    maxAttempts = RETRY_POLICY.maxAttempts,
    initialDelayMs = RETRY_POLICY.initialDelayMs,
    backoffMultiplier = RETRY_POLICY.backoffMultiplier,
    maxDelayMs = RETRY_POLICY.maxDelayMs,
    sleepImpl = defaultSleep,
    randomFn = Math.random,
    nowFn = Date.now,
    label = "Google Drive request",
    onRetry = null,
  } = {}
) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn({ attempt });
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !isRetryableError(err)) {
        throw err;
      }
      const retryAfterMs = parseRetryAfterMs(err, nowFn());
      const delayMs = computeRetryDelayMs({
        attempt,
        initialDelayMs,
        backoffMultiplier,
        maxDelayMs,
        retryAfterMs,
        randomFn,
      });
      const safeErr = sanitizeDriveError(err);
      if (typeof onRetry === "function") {
        onRetry({ label, attempt, maxAttempts, delayMs, ...safeErr });
      } else {
        logger.warn("backup.drive.retry", {
          service: "google-drive",
          operation: label,
          attempt,
          maxAttempts,
          durationMs: delayMs,
          outcome: "retrying",
          ...safeErr,
        });
      }
      await sleepImpl(delayMs);
    }
  }
  throw new Error(`${label} failed: ${lastErr?.name || "Error"}`);
}

function escapeDriveQueryValue(val) {
  return String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function listFilesInFolder(
  drive,
  folderId,
  { name = "", retryOptions = {} } = {}
) {
  const files = [];
  let pageToken = undefined;
  const nameClause = name ? ` and name = '${escapeDriveQueryValue(name)}'` : "";
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false${nameClause}`;

  do {
    const res = await withRetry(
      () =>
        drive.files.list(
          {
            q,
            pageSize: 100,
            pageToken,
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
            fields:
              "nextPageToken, files(id, name, mimeType, size, md5Checksum, sha256Checksum, createdTime, modifiedTime, appProperties)",
          },
          { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
        ),
      { label: "Drive files.list", ...retryOptions }
    );
    files.push(...(res.data?.files || []));
    pageToken = res.data?.nextPageToken || undefined;
  } while (pageToken);

  return files;
}

export async function ensureSubfolder(drive, parentFolderId, folderName) {
  const q = `'${escapeDriveQueryValue(parentFolderId)}' in parents and name = '${escapeDriveQueryValue(folderName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

  const res = await withRetry(
    () =>
      drive.files.list(
        {
          q,
          pageSize: 10,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true,
          fields: "files(id, name)",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive find folder ${folderName}` }
  );

  const existing = res.data?.files?.[0];
  if (existing?.id) return existing.id;

  const created = await withRetry(
    () =>
      drive.files.create(
        {
          supportsAllDrives: true,
          requestBody: {
            name: folderName,
            mimeType: "application/vnd.google-apps.folder",
            parents: [parentFolderId],
          },
          fields: "id, name",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive create folder ${folderName}` }
  );

  if (!created.data?.id) {
    throw new Error(`Failed to create Drive subfolder '${folderName}'.`);
  }
  return created.data.id;
}

export async function verifyUploadedFile(
  drive,
  fileId,
  { expectedSize, expectedSha256, expectedMd5, retryOptions = {} }
) {
  const res = await withRetry(
    () =>
      drive.files.get(
        {
          fileId,
          supportsAllDrives: true,
          fields:
            "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive verify ${fileId}`, ...retryOptions }
  );

  const meta = res.data;
  if (!meta?.id) {
    throw new Error(`Uploaded file ${fileId} not found during verification.`);
  }
  if (
    expectedSize !== undefined &&
    meta.size !== undefined &&
    Number(meta.size) !== expectedSize
  ) {
    throw new Error(
      `Uploaded file ${fileId} size mismatch: expected ${expectedSize}, got ${meta.size}.`
    );
  }
  if (expectedSha256 && meta.sha256Checksum && meta.sha256Checksum !== expectedSha256) {
    throw new Error(`Uploaded file ${fileId} SHA-256 mismatch.`);
  }
  if (expectedMd5 && meta.md5Checksum && meta.md5Checksum !== expectedMd5) {
    throw new Error(`Uploaded file ${fileId} MD5 mismatch.`);
  }
  return meta;
}

export async function uploadEncryptedArchive(
  drive,
  folderId,
  {
    fileName,
    buffer = null,
    filePath = "",
    mimeType = "application/octet-stream",
    sha256 = "",
    appProperties = {},
    skipIfExists = false,
    retryOptions = {},
  }
) {
  const existing = await listFilesInFolder(drive, folderId, {
    name: fileName,
    retryOptions,
  });
  if (skipIfExists && existing.length > 0) {
    return {
      skipped: true,
      file: existing[0],
      replacedCount: 0,
    };
  }

  let expectedSize;
  let expectedMd5;
  let expectedSha256 = sha256;

  if (filePath) {
    const streamed = await computeFileHashesStreaming(filePath);
    expectedSize = streamed.size;
    expectedMd5 = streamed.md5;
    if (!expectedSha256) expectedSha256 = streamed.sha256;
  } else if (Buffer.isBuffer(buffer)) {
    expectedSize = buffer.length;
    expectedMd5 = crypto.createHash("md5").update(buffer).digest("hex");
    if (!expectedSha256) expectedSha256 = sha256Hex(buffer);
  } else {
    throw new Error("Either buffer or filePath is required for Drive upload.");
  }

  const existingIds = new Set(existing.map((f) => f.id).filter(Boolean));
  const uploadKey = sha256Hex(
    Buffer.from(`${folderId}:${fileName}:${expectedSha256}`, "utf8")
  ).slice(0, 24);

  let reconciledMeta = null;
  let needsReconcile = false;

  const created = await withRetry(
    async ({ attempt }) => {
      if (attempt > 1 && needsReconcile) {
        const currentFiles = await listFilesInFolder(drive, folderId, {
          name: fileName,
          retryOptions,
        });
        const candidates = currentFiles.filter(
          (f) => f.id && !existingIds.has(f.id)
        );
        for (const candidate of candidates) {
          if (
            candidate.appProperties?.uploadKey &&
            candidate.appProperties.uploadKey !== uploadKey
          ) {
            continue;
          }
          try {
            const verified = await verifyUploadedFile(drive, candidate.id, {
              expectedSize,
              expectedSha256,
              expectedMd5,
              retryOptions,
            });
            reconciledMeta = verified;
            return { data: { id: verified.id }, reconciled: true };
          } catch {
            // Candidate is incomplete/corrupt; clean up only this newly-created invalid candidate
            await withRetry(
              () =>
                drive.files.delete(
                  { fileId: candidate.id, supportsAllDrives: true },
                  { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
                ),
              { label: `Drive delete invalid candidate ${candidate.id}`, ...retryOptions }
            ).catch(() => {});
          }
        }
      }

      const bodyStream = filePath
        ? fs.createReadStream(filePath)
        : Readable.from(buffer);

      try {
        return await drive.files.create(
          {
            supportsAllDrives: true,
            requestBody: {
              name: fileName,
              parents: [folderId],
              appProperties: {
                ...appProperties,
                uploadKey,
                ...(expectedSha256 ? { sha256: expectedSha256 } : {}),
              },
            },
            media: {
              mimeType,
              body: bodyStream,
            },
            fields:
              "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
          },
          { timeout: DRIVE_TIMEOUTS.upload, retry: false }
        );
      } catch (err) {
        if (isAmbiguousUploadError(err)) {
          needsReconcile = true;
        }
        throw err;
      }
    },
    { label: `Drive upload ${fileName}`, ...retryOptions }
  );

  const fileId = created.data?.id;
  if (!fileId) {
    throw new Error(`Drive upload for ${fileName} did not return a file ID.`);
  }

  const verifiedMeta =
    reconciledMeta ||
    (await verifyUploadedFile(drive, fileId, {
      expectedSize,
      expectedSha256,
      expectedMd5,
      retryOptions,
    }));

  // Remove older duplicates only after the new upload is verified
  let replacedCount = 0;
  for (const oldFile of existing) {
    if (oldFile.id && oldFile.id !== fileId) {
      await withRetry(
        () =>
          drive.files.delete(
            {
              fileId: oldFile.id,
              supportsAllDrives: true,
            },
            { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
          ),
        { label: `Drive delete superseded ${oldFile.id}`, ...retryOptions }
      );
      replacedCount++;
    }
  }

  return {
    skipped: false,
    file: verifiedMeta,
    replacedCount,
  };
}

export async function enforceFolderRetention(drive, folderId, maxKeep) {
  const allFiles = await listFilesInFolder(drive, folderId);
  const archives = allFiles
    .filter((f) => f.name?.endsWith(".enc"))
    .sort((a, b) => {
      const nameCmp = (b.name || "").localeCompare(a.name || "");
      if (nameCmp !== 0) return nameCmp;
      return new Date(b.createdTime || 0) - new Date(a.createdTime || 0);
    });

  const toDelete = archives.slice(maxKeep);
  if (toDelete.length === 0) return 0;

  const manifestsByName = new Map(
    allFiles
      .filter((f) => f.name?.endsWith(".manifest.json"))
      .map((f) => [f.name, f])
  );

  for (const archive of toDelete) {
    await withRetry(
      () =>
        drive.files.delete({
          fileId: archive.id,
          supportsAllDrives: true,
        }),
      { label: `Drive delete expired ${archive.name}` }
    );

    const manifestName = archive.name.replace(/\.enc$/, ".manifest.json");
    const manifestFile = manifestsByName.get(manifestName);
    if (manifestFile?.id) {
      await withRetry(
        () =>
          drive.files.delete({
            fileId: manifestFile.id,
            supportsAllDrives: true,
          }),
        { label: `Drive delete expired manifest ${manifestName}` }
      ).catch(() => {});
    }
  }

  return toDelete.length;
}

export async function downloadDriveFile(drive, fileId, { retryOptions = {} } = {}) {
  if (!fileId) {
    throw new Error("Drive file ID is required.");
  }

  const metaRes = await withRetry(
    () =>
      drive.files.get(
        {
          fileId,
          supportsAllDrives: true,
          fields:
            "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
        },
        { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
      ),
    { label: `Drive get metadata ${fileId}`, ...retryOptions }
  );
  const meta = metaRes.data;
  if (!meta?.id) {
    throw new Error(`Drive file ${fileId} not found.`);
  }

  const mediaRes = await withRetry(
    () =>
      drive.files.get(
        {
          fileId,
          alt: "media",
          supportsAllDrives: true,
        },
        { responseType: "arraybuffer", timeout: DRIVE_TIMEOUTS.download, retry: false }
      ),
    { label: `Drive download ${fileId}`, ...retryOptions }
  );

  const buffer = Buffer.isBuffer(mediaRes.data)
    ? mediaRes.data
    : Buffer.from(mediaRes.data);

  if (meta.size !== undefined && buffer.length !== Number(meta.size)) {
    throw new Error(
      `Downloaded Drive file ${fileId} size mismatch: expected ${meta.size}, got ${buffer.length}.`
    );
  }

  const actualSha256 = sha256Hex(buffer);
  const expectedSha256 = meta.sha256Checksum || meta.appProperties?.sha256;
  if (expectedSha256 && actualSha256 !== expectedSha256) {
    throw new Error(`Downloaded Drive file ${fileId} SHA-256 checksum mismatch.`);
  }

  if (meta.md5Checksum) {
    const actualMd5 = crypto.createHash("md5").update(buffer).digest("hex");
    if (actualMd5 !== meta.md5Checksum) {
      throw new Error(`Downloaded Drive file ${fileId} MD5 checksum mismatch.`);
    }
  }

  return { buffer, metadata: meta, sha256: actualSha256 };
}

/**
 * Deletes a Google Drive file with bounded retry. Treats 404 as idempotent success.
 */
export async function deleteDriveFile(drive, fileId, { retryOptions = {} } = {}) {
  if (!fileId) return { deleted: false, skipped: true };

  try {
    await withRetry(
      () =>
        drive.files.delete(
          { fileId, supportsAllDrives: true },
          { timeout: DRIVE_TIMEOUTS.metadata, retry: false }
        ),
      { label: `Drive delete ${fileId}`, ...retryOptions }
    );
    return { deleted: true, fileId };
  } catch (err) {
    const status = Number(err?.code ?? err?.status ?? err?.response?.status);
    if (status === 404) {
      return { deleted: true, fileId, alreadyMissing: true };
    }
    throw err;
  }
}

