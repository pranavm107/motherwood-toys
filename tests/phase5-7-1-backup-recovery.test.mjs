import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  decryptBackupBundle,
  encryptBackupBundle,
  parseEncryptionKey,
  sha256Hex,
} from "../src/lib/backup/crypto.mjs";
import { verifyBundleIntegrity } from "../scripts/restore-appwrite.mjs";

function createSyntheticBundle() {
  const tables = {
    products: [{ $id: "prd_1", name: "Koala Swing", slug: "koala-swing", published: true }],
    product_images: [{ $id: "pimg_1", productId: "prd_1", fileId: "prd-synthetic001" }],
    enquiries: [{ $id: "enq_1", status: "new", referenceFileId: "ref-synthetic001" }],
    workshops: [{ $id: "wrk_1", title: "Woodworking Basics", published: true }],
    workshop_registrations: [{ $id: "wreg_1", workshopId: "wrk_1", status: "confirmed" }],
    instagram_posts: [{ $id: "ig_1", caption: "Synthetic post", published: true }],
    site_settings: [{ $id: "set_1", key: "announcement", value: "Synthetic" }],
    enquiry_notes: [{ $id: "note_1", enquiryId: "enq_1", body: "Follow up" }],
  };

  const publicBytes = Buffer.from("synthetic-public-image-bytes", "utf8");
  const privateBytes = Buffer.from("synthetic-private-ref-bytes", "utf8");

  const files = [
    {
      $id: "prd-synthetic001",
      name: "koala.jpg",
      mimeType: "image/jpeg",
      sizeOriginal: publicBytes.length,
      $permissions: ['read("any")'],
      sha256: sha256Hex(publicBytes),
      dataBase64: publicBytes.toString("base64"),
    },
    {
      $id: "ref-synthetic001",
      name: "ref.png",
      mimeType: "image/png",
      sizeOriginal: privateBytes.length,
      $permissions: [],
      sha256: sha256Hex(privateBytes),
      dataBase64: privateBytes.toString("base64"),
    },
  ];

  const tableManifest = Object.fromEntries(
    Object.entries(tables).map(([tableId, rows]) => [
      tableId,
      {
        rowCount: rows.length,
        sha256: sha256Hex(Buffer.from(JSON.stringify(rows), "utf8")),
      },
    ])
  );

  const fileManifest = files.map((f) => ({
    fileId: f.$id,
    sizeOriginal: f.sizeOriginal,
    isPrivate: f.$id.startsWith("ref-"),
    sha256: f.sha256,
  }));

  return {
    manifest: {
      version: 1,
      createdAt: "2026-11-29T00:00:00.000Z",
      projectId: "synthetic-project",
      databaseId: "motherwood_database",
      bucketId: "motherwood_media",
      tables: tableManifest,
      files: fileManifest,
    },
    tables,
    files,
  };
}

test("encryptBackupBundle and decryptBackupBundle complete deterministic round-trip and verify SHA-256 hashes", () => {
  const rawKeyBytes = crypto.randomBytes(32);
  const hexKey = parseEncryptionKey(rawKeyBytes.toString("hex"));
  const base64Key = parseEncryptionKey(rawKeyBytes.toString("base64"));
  const originalBundle = createSyntheticBundle();

  const first = encryptBackupBundle(originalBundle, hexKey);
  const second = encryptBackupBundle(originalBundle, base64Key);

  // Random IV produces distinct ciphertext envelopes while plaintext SHA-256 remains identical
  assert.notEqual(first.envelope.equals(second.envelope), true);
  assert.equal(first.plaintextSha256, second.plaintextSha256);
  assert.equal(first.envelopeSha256, sha256Hex(first.envelope));
  assert.equal(second.envelopeSha256, sha256Hex(second.envelope));

  const decrypted = decryptBackupBundle(first.envelope, base64Key);
  assert.deepEqual(decrypted.bundle, originalBundle);
  assert.equal(decrypted.plaintextSha256, first.plaintextSha256);
  assert.equal(decrypted.envelopeSha256, first.envelopeSha256);
  assert.equal(verifyBundleIntegrity(decrypted.bundle), true);
});

test("decryptBackupBundle rejects an incorrect encryption key", () => {
  const correctKey = crypto.randomBytes(32);
  const wrongKey = crypto.randomBytes(32);
  const { envelope } = encryptBackupBundle(createSyntheticBundle(), correctKey);

  assert.throws(() => decryptBackupBundle(envelope, wrongKey));
});

test("decryptBackupBundle rejects modified ciphertext and modified auth tag", () => {
  const key = crypto.randomBytes(32);
  const { envelope } = encryptBackupBundle(createSyntheticBundle(), key);

  const tamperedCiphertext = Buffer.from(envelope);
  tamperedCiphertext[tamperedCiphertext.length - 1] ^= 0xff;
  assert.throws(() => decryptBackupBundle(tamperedCiphertext, key));

  const tamperedTag = Buffer.from(envelope);
  tamperedTag[20] ^= 0xff; // Inside [17..32] GCM authTag region
  assert.throws(() => decryptBackupBundle(tamperedTag, key));
});

test("decryptBackupBundle rejects truncated archives, invalid headers, and unsupported versions", () => {
  const key = crypto.randomBytes(32);
  const { envelope } = encryptBackupBundle(createSyntheticBundle(), key);

  assert.throws(() => decryptBackupBundle(Buffer.alloc(0), key), /truncated/);
  assert.throws(() => decryptBackupBundle(envelope.subarray(0, 20), key), /truncated/);

  const badHeader = Buffer.from(envelope);
  badHeader.write("BAD!", 0, "ascii");
  assert.throws(() => decryptBackupBundle(badHeader, key), /header/);

  const badVersion = Buffer.from(envelope);
  badVersion[4] = 99;
  assert.throws(() => decryptBackupBundle(badVersion, key), /version/);
});

test("parseEncryptionKey rejects missing and malformed key formats", () => {
  assert.throws(() => parseEncryptionKey(""), /required/);
  assert.throws(() => parseEncryptionKey("   "), /required/);
  assert.throws(() => parseEncryptionKey("abcd"), /32 bytes/);
  assert.throws(() => parseEncryptionKey(crypto.randomBytes(16).toString("hex")), /32 bytes/);
  assert.throws(() => parseEncryptionKey(crypto.randomBytes(16).toString("base64")), /32 bytes/);
  assert.throws(() => parseEncryptionKey("not-valid-hex-or-base64!"), /32 bytes/);
});

