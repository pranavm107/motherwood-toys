import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encryptBackupBundle, sha256Hex } from "../src/lib/backup/crypto.mjs";
import {
  parseVerifyArgs,
  verifyDriveBackup,
} from "../scripts/verify-drive-backup.mjs";

function makeSyntheticBundle() {
  const tables = {
    products: [{ $id: "p1", name: "Toy", slug: "toy", published: true }],
    product_images: [],
    enquiries: [],
    workshops: [],
    workshop_registrations: [],
    instagram_posts: [],
    site_settings: [],
    enquiry_notes: [],
  };
  const refBytes = Buffer.from("private-ref-bytes", "utf8");
  const files = [
    {
      $id: "ref-001",
      name: "ref.png",
      mimeType: "image/png",
      sizeOriginal: refBytes.length,
      $permissions: [],
      sha256: sha256Hex(refBytes),
      dataBase64: refBytes.toString("base64"),
    },
  ];
  return {
    manifest: {
      version: 1,
      createdAt: "2026-11-29T00:00:00.000Z",
      projectId: "synthetic",
      databaseId: "motherwood_database",
      bucketId: "motherwood_media",
      tables: Object.fromEntries(
        Object.entries(tables).map(([k, rows]) => [
          k,
          {
            rowCount: rows.length,
            sha256: sha256Hex(Buffer.from(JSON.stringify(rows), "utf8")),
          },
        ])
      ),
      files: [
        {
          fileId: "ref-001",
          sizeOriginal: refBytes.length,
          isPrivate: true,
          sha256: sha256Hex(refBytes),
        },
      ],
    },
    tables,
    files,
  };
}

function createMockDriveClient({ envelope, manifestBuf }) {
  const encMd5 = crypto.createHash("md5").update(envelope).digest("hex");
  const encSha256 = sha256Hex(envelope);
  const manMd5 = crypto.createHash("md5").update(manifestBuf).digest("hex");
  const manSha256 = sha256Hex(manifestBuf);

  const drive = {
    files: {
      list: async ({ q }) => {
        if (q.includes("'root-folder-id' in parents")) {
          return {
            data: {
              files: [
                {
                  id: "daily-folder-id",
                  name: "daily",
                  mimeType: "application/vnd.google-apps.folder",
                },
              ],
            },
          };
        }
        return {
          data: {
            files: [
              {
                id: "enc-file-id",
                name: "motherwood-backup-2026-11-29.enc",
                size: String(envelope.length),
                md5Checksum: encMd5,
                sha256Checksum: encSha256,
                createdTime: "2026-11-29T20:00:00.000Z",
              },
              {
                id: "manifest-file-id",
                name: "motherwood-backup-2026-11-29.manifest.json",
                size: String(manifestBuf.length),
                md5Checksum: manMd5,
                sha256Checksum: manSha256,
                createdTime: "2026-11-29T20:00:01.000Z",
              },
            ],
          },
        };
      },
      get: async ({ fileId, alt }) => {
        if (fileId === "enc-file-id") {
          if (alt === "media") return { data: envelope };
          return {
            data: {
              id: "enc-file-id",
              name: "motherwood-backup-2026-11-29.enc",
              size: String(envelope.length),
              md5Checksum: encMd5,
              sha256Checksum: encSha256,
              createdTime: "2026-11-29T20:00:00.000Z",
            },
          };
        }
        if (fileId === "manifest-file-id") {
          if (alt === "media") return { data: manifestBuf };
          return {
            data: {
              id: "manifest-file-id",
              name: "motherwood-backup-2026-11-29.manifest.json",
              size: String(manifestBuf.length),
              md5Checksum: manMd5,
              sha256Checksum: manSha256,
            },
          };
        }
        throw new Error(`Unexpected fileId: ${fileId}`);
      },
      create: async () => {
        throw new Error("Read-only verify must never call drive.files.create");
      },
      update: async () => {
        throw new Error("Read-only verify must never call drive.files.update");
      },
      delete: async () => {
        throw new Error("Read-only verify must never call drive.files.delete");
      },
    },
  };

  return { drive, folderId: "root-folder-id" };
}

test("parseVerifyArgs validates defaults, flags, and folder constraints", () => {
  const defaults = parseVerifyArgs([]);
  assert.equal(defaults.folder, "daily");
  assert.equal(defaults.metadataOnly, false);
  assert.equal(defaults.driveFileId, "");

  const monthly = parseVerifyArgs(["--folder=monthly", "--metadata-only"]);
  assert.equal(monthly.folder, "monthly");
  assert.equal(monthly.metadataOnly, true);

  const byId = parseVerifyArgs(["--drive-file-id=file-123"]);
  assert.equal(byId.driveFileId, "file-123");

  assert.throws(() => parseVerifyArgs(["--folder=weekly"]), /Invalid --folder/);
  assert.throws(() => parseVerifyArgs(["--unknown-flag"]), /Unknown/);
});

test("verifyDriveBackup performs read-only discovery, download, decryption, and manifest cross-check", async () => {
  const key = crypto.randomBytes(32);
  const bundle = makeSyntheticBundle();
  const { envelope, plaintextSha256, envelopeSha256 } = encryptBackupBundle(
    bundle,
    key
  );
  const manifestBuf = Buffer.from(
    JSON.stringify({ ...bundle.manifest, plaintextSha256, envelopeSha256 }),
    "utf8"
  );

  const driveClient = createMockDriveClient({ envelope, manifestBuf });
  const result = await verifyDriveBackup({
    folder: "daily",
    driveClient,
    encryptionKeyRaw: key.toString("hex"),
  });

  assert.equal(result.mode, "read-only-full-verify");
  assert.equal(result.verified, true);
  assert.equal(result.driveChecksumVerified, true);
  assert.equal(result.manifestChecked, true);
  assert.equal(result.manifestMatched, true);
  assert.equal(result.decrypted, true);
  assert.equal(result.bundleIntegrityVerified, true);
  assert.equal(result.fileCount, 1);
  assert.equal(result.privateRefFileCount, 1);
  assert.equal(result.tableCounts.products, 1);
});

test("verifyDriveBackup rejects tampered companion manifest and supports metadata-only mode", async () => {
  const key = crypto.randomBytes(32);
  const bundle = makeSyntheticBundle();
  const { envelope, plaintextSha256 } = encryptBackupBundle(bundle, key);
  const badManifestBuf = Buffer.from(
    JSON.stringify({
      ...bundle.manifest,
      plaintextSha256,
      envelopeSha256: "0".repeat(64),
    }),
    "utf8"
  );

  const driveClient = createMockDriveClient({
    envelope,
    manifestBuf: badManifestBuf,
  });

  await assert.rejects(
    () =>
      verifyDriveBackup({
        folder: "daily",
        driveClient,
        encryptionKeyRaw: key.toString("hex"),
      }),
    /manifest SHA-256 mismatch/
  );

  const metaOnly = await verifyDriveBackup({
    folder: "daily",
    metadataOnly: true,
    driveClient,
    encryptionKeyRaw: "",
  });
  assert.equal(metaOnly.mode, "read-only-metadata");
  assert.equal(metaOnly.verified, true);
  assert.equal(metaOnly.decrypted, false);
  assert.equal(metaOnly.manifestPresent, true);
});

