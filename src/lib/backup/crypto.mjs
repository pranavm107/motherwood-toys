import crypto from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("MWBK", "ascii");
const VERSION = 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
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

