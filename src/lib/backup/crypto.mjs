import crypto from "node:crypto";
import fs from "node:fs";
import { createGzip, gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("MWBK", "ascii");
const VERSION = 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Computes byte size, MD5, and SHA-256 of a file using a single bounded-memory
 * stream pass (never reads the entire file into memory via fs.readFileSync).
 */
export function computeFileHashesStreaming(filePath) {
  return new Promise((resolve, reject) => {
    const md5Hash = crypto.createHash("md5");
    const sha256Hash = crypto.createHash("sha256");
    let size = 0;
    let settled = false;

    const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });

    const fail = (err) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(err);
    };

    stream.on("data", (chunk) => {
      size += chunk.length;
      md5Hash.update(chunk);
      sha256Hash.update(chunk);
    });

    stream.on("error", fail);

    stream.on("end", () => {
      if (settled) return;
      settled = true;
      resolve({
        size,
        md5: md5Hash.digest("hex"),
        sha256: sha256Hash.digest("hex"),
      });
    });
  });
}

/**
 * Parses a 32-byte encryption key encoded as 64 hex chars or 44-char base64.
 */
export function parseEncryptionKey(rawKey) {
  const input = String(rawKey || "").trim();
  if (!input) {
    throw new Error("BACKUP_ENCRYPTION_KEY is required.");
  }

  let keyBuf;
  if (/^[0-9a-fA-F]{64}$/.test(input)) {
    keyBuf = Buffer.from(input, "hex");
  } else {
    keyBuf = Buffer.from(input, "base64");
  }

  if (keyBuf.length !== 32) {
    throw new Error(
      "BACKUP_ENCRYPTION_KEY must be exactly 32 bytes (64 hex chars or 32-byte base64)."
    );
  }

  return keyBuf;
}

/**
 * Compresses and encrypts a JSON-serializable bundle using AES-256-GCM.
 * Envelope format: [MWBK (4B)][version (1B)][IV (12B)][authTag (16B)][ciphertext]
 */
export function encryptBackupBundle(bundleObj, key32) {
  const jsonBuf = Buffer.from(JSON.stringify(bundleObj), "utf8");
  const compressed = gzipSync(jsonBuf, { level: 9 });
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv("aes-256-gcm", key32, iv);
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope = Buffer.concat([
    MAGIC,
    Buffer.from([VERSION]),
    iv,
    authTag,
    ciphertext,
  ]);

  return {
    envelope,
    plaintextSha256: sha256Hex(jsonBuf),
    envelopeSha256: sha256Hex(envelope),
  };
}

/**
 * Streams a plaintext JSON file through gzip + AES-256-GCM encryption into `outFilePath`,
 * producing an archive 100% compatible with `decryptBackupBundle()` without buffering
 * the entire plaintext, compressed payload, or ciphertext in memory.
 *
 * Writes to a `.tmp` sibling file first and atomically renames to `outFilePath` only after
 * cipher finalization and authTag insertion succeed. Cleans up `.tmp` on any failure.
 */
export async function encryptBackupJsonFileToEnvelope({
  jsonFilePath,
  outFilePath,
  key32,
}) {
  const tmpPath = `${outFilePath}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  const iv = crypto.randomBytes(IV_LENGTH);
  const headerSize = MAGIC.length + 1 + IV_LENGTH + TAG_LENGTH;
  const placeholderHeader = Buffer.alloc(headerSize);
  MAGIC.copy(placeholderHeader, 0);
  placeholderHeader[4] = VERSION;
  iv.copy(placeholderHeader, 5);

  const plaintextHash = crypto.createHash("sha256");
  const gzip = createGzip({ level: 9 });
  const cipher = crypto.createCipheriv("aes-256-gcm", key32, iv);

  let fd = null;
  let offset = 0;

  try {
    fd = fs.openSync(tmpPath, "w+");
    fs.writeSync(fd, placeholderHeader, 0, headerSize, 0);
    offset = headerSize;

    await new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(jsonFilePath, {
        highWaterMark: 64 * 1024,
      });

      const onError = (err) => {
        readStream.destroy();
        gzip.destroy();
        cipher.destroy();
        reject(err);
      };

      readStream.on("error", onError);
      gzip.on("error", onError);
      cipher.on("error", onError);

      readStream.on("data", (chunk) => {
        plaintextHash.update(chunk);
      });

      cipher.on("data", (encChunk) => {
        try {
          fs.writeSync(fd, encChunk, 0, encChunk.length, offset);
          offset += encChunk.length;
        } catch (writeErr) {
          onError(writeErr);
        }
      });

      cipher.on("end", resolve);

      readStream.pipe(gzip).pipe(cipher);
    });

    const authTag = cipher.getAuthTag();
    fs.writeSync(fd, authTag, 0, TAG_LENGTH, MAGIC.length + 1 + IV_LENGTH);
    fs.closeSync(fd);
    fd = null;

    // Compute envelopeSha256 by streaming the finalized temp file
    const envelopeSha256 = await new Promise((resolve, reject) => {
      const h = crypto.createHash("sha256");
      const s = fs.createReadStream(tmpPath, { highWaterMark: 64 * 1024 });
      s.on("data", (chunk) => h.update(chunk));
      s.on("error", reject);
      s.on("end", () => resolve(h.digest("hex")));
    });

    fs.renameSync(tmpPath, outFilePath);

    return {
      outFilePath,
      envelopeBytes: offset,
      plaintextSha256: plaintextHash.digest("hex"),
      envelopeSha256,
    };
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure during cleanup
      }
    }
    fs.rmSync(tmpPath, { force: true });
    throw err;
  }
}

/**
 * Decrypts and authenticates an AES-256-GCM backup envelope.
 * Throws if the key is wrong or any byte has been tampered with.
 */
export function decryptBackupBundle(envelope, key32) {
  const minLen = MAGIC.length + 1 + IV_LENGTH + TAG_LENGTH + 1;
  if (!Buffer.isBuffer(envelope) || envelope.length < minLen) {
    throw new Error("Invalid or truncated backup archive.");
  }

  if (!envelope.subarray(0, 4).equals(MAGIC)) {
    throw new Error("Invalid backup archive header.");
  }

  const version = envelope[4];
  if (version !== VERSION) {
    throw new Error(`Unsupported backup archive version: ${version}`);
  }

  const ivStart = 5;
  const tagStart = ivStart + IV_LENGTH;
  const dataStart = tagStart + TAG_LENGTH;

  const iv = envelope.subarray(ivStart, tagStart);
  const authTag = envelope.subarray(tagStart, dataStart);
  const ciphertext = envelope.subarray(dataStart);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key32, iv);
  decipher.setAuthTag(authTag);

  const compressed = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  const jsonBuf = gunzipSync(compressed);
  const bundle = JSON.parse(jsonBuf.toString("utf8"));

  return {
    bundle,
    plaintextSha256: sha256Hex(jsonBuf),
    envelopeSha256: sha256Hex(envelope),
  };
}

