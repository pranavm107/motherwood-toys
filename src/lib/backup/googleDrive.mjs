import crypto from "node:crypto";
import fs from "node:fs";
import { Readable } from "node:stream";
import { google } from "googleapis";
import { sha256Hex } from "./crypto.mjs";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const RETRYABLE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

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

export async function refreshAccessToken(oauth2Client) {
  const res = await withRetry(() => oauth2Client.getAccessToken(), {
    label: "Google OAuth2 token refresh",
  });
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
      drive.files.list({
        q,
        pageSize: 10,
        fields: "files(id, name)",
      }),
    { label: `Drive find root folder ${folderName}` }
  );

  const existing = res.data?.files?.[0];
  if (existing?.id) {
    return { id: existing.id, name: existing.name || folderName, created: false };
  }

  const created = await withRetry(
    () =>
      drive.files.create({
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
        },
        fields: "id, name",
      }),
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

function isRetryableError(err) {
  const status = err?.code ?? err?.status ?? err?.response?.status;
  if (typeof status === "number" && RETRYABLE_STATUSES.has(status)) {
    return true;
  }
  const code = err?.code || err?.cause?.code;
  if (typeof code === "string" && RETRYABLE_CODES.has(code)) {
    return true;
  }
  return false;
}

export async function withRetry(
  fn,
  { maxAttempts = 3, baseDelayMs = 500, label = "Google Drive request" } = {}
) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !isRetryableError(err)) {
        throw err;
      }
      const delay = baseDelayMs * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw new Error(`${label} failed: ${lastErr?.message || "unknown error"}`);
}

function escapeDriveQueryValue(val) {
  return String(val).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function listFilesInFolder(drive, folderId, { name = "" } = {}) {
  const files = [];
  let pageToken = undefined;
  const nameClause = name ? ` and name = '${escapeDriveQueryValue(name)}'` : "";
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false${nameClause}`;

  do {
    const res = await withRetry(
      () =>
        drive.files.list({
          q,
          pageSize: 100,
          pageToken,
          supportsAllDrives: true,
          includeItemsFromAllDrives: true,
          fields:
            "nextPageToken, files(id, name, mimeType, size, md5Checksum, sha256Checksum, createdTime, modifiedTime, appProperties)",
        }),
      { label: "Drive files.list" }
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
      drive.files.list({
        q,
        pageSize: 10,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        fields: "files(id, name)",
      }),
    { label: `Drive find folder ${folderName}` }
  );

  const existing = res.data?.files?.[0];
  if (existing?.id) return existing.id;

  const created = await withRetry(
    () =>
      drive.files.create({
        supportsAllDrives: true,
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: [parentFolderId],
        },
        fields: "id, name",
      }),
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
  { expectedSize, expectedSha256, expectedMd5 }
) {
  const res = await withRetry(
    () =>
      drive.files.get({
        fileId,
        supportsAllDrives: true,
        fields:
          "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
      }),
    { label: `Drive verify ${fileId}` }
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
  }
) {
  const existing = await listFilesInFolder(drive, folderId, { name: fileName });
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
    const stat = fs.statSync(filePath);
    expectedSize = stat.size;
    const fileBytes = fs.readFileSync(filePath);
    expectedMd5 = crypto.createHash("md5").update(fileBytes).digest("hex");
    if (!expectedSha256) expectedSha256 = sha256Hex(fileBytes);
  } else if (Buffer.isBuffer(buffer)) {
    expectedSize = buffer.length;
    expectedMd5 = crypto.createHash("md5").update(buffer).digest("hex");
    if (!expectedSha256) expectedSha256 = sha256Hex(buffer);
  } else {
    throw new Error("Either buffer or filePath is required for Drive upload.");
  }

  const created = await withRetry(
    () => {
      const bodyStream = filePath
        ? fs.createReadStream(filePath)
        : Readable.from(buffer);
      return drive.files.create({
        supportsAllDrives: true,
        requestBody: {
          name: fileName,
          parents: [folderId],
          appProperties: {
            ...appProperties,
            ...(expectedSha256 ? { sha256: expectedSha256 } : {}),
          },
        },
        media: {
          mimeType,
          body: bodyStream,
        },
        fields: "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
      });
    },
    { label: `Drive upload ${fileName}` }
  );

  const fileId = created.data?.id;
  if (!fileId) {
    throw new Error(`Drive upload for ${fileName} did not return a file ID.`);
  }

  const verifiedMeta = await verifyUploadedFile(drive, fileId, {
    expectedSize,
    expectedSha256,
    expectedMd5,
  });

  // Remove older duplicates only after the new upload is verified
  let replacedCount = 0;
  for (const oldFile of existing) {
    if (oldFile.id && oldFile.id !== fileId) {
      await withRetry(
        () =>
          drive.files.delete({
            fileId: oldFile.id,
            supportsAllDrives: true,
          }),
        { label: `Drive delete superseded ${oldFile.id}` }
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

export async function downloadDriveFile(drive, fileId) {
  if (!fileId) {
    throw new Error("Drive file ID is required.");
  }

  const metaRes = await withRetry(
    () =>
      drive.files.get({
        fileId,
        supportsAllDrives: true,
        fields:
          "id, name, size, md5Checksum, sha256Checksum, createdTime, appProperties",
      }),
    { label: `Drive get metadata ${fileId}` }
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
        { responseType: "arraybuffer" }
      ),
    { label: `Drive download ${fileId}` }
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

