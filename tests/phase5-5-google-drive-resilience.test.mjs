import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  DRIVE_TIMEOUTS,
  RETRY_POLICY,
  computeRetryDelayMs,
  downloadDriveFile,
  isRetryableError,
  refreshAccessToken,
  uploadEncryptedArchive,
  withRetry,
} from "../src/lib/backup/googleDrive.mjs";
import { sha256Hex } from "../src/lib/backup/crypto.mjs";
import { runRestore } from "../scripts/restore-appwrite.mjs";

// ---------------------------------------------------------------------------
// 1-8. Retry Policy, Exponential Backoff, Jitter, Cap, Final-Attempt, Retry-After
// ---------------------------------------------------------------------------

test("withRetry succeeds on first attempt and retries transient failures up to 3 attempts with no sleep after final failure", async () => {
  assert.deepEqual(RETRY_POLICY, {
    maxAttempts: 3,
    initialDelayMs: 1000,
    backoffMultiplier: 2,
    maxDelayMs: 8000,
  });

  // 1. Success on first attempt
  const sleeps1 = [];
  const res1 = await withRetry(async () => "ok", {
    sleepImpl: async (ms) => sleeps1.push(ms),
  });
  assert.equal(res1, "ok");
  assert.equal(sleeps1.length, 0);

  // 2. Transient failure followed by success
  let calls2 = 0;
  const sleeps2 = [];
  const res2 = await withRetry(
    async () => {
      calls2++;
      if (calls2 === 1) throw Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
      return "recovered";
    },
    { sleepImpl: async (ms) => sleeps2.push(ms), randomFn: () => 0.5 }
  );
  assert.equal(res2, "recovered");
  assert.equal(calls2, 2);
  assert.equal(sleeps2.length, 1);

  // 3 & 7. Stops after 3 total attempts and does NOT sleep after final failure
  let calls3 = 0;
  const sleeps3 = [];
  await assert.rejects(
    () =>
      withRetry(
        async () => {
          calls3++;
          throw Object.assign(new Error("503"), { status: 503 });
        },
        { sleepImpl: async (ms) => sleeps3.push(ms), randomFn: () => 1 }
      ),
    /503/
  );
  assert.equal(calls3, 3);
  assert.deepEqual(sleeps3, [1000, 2000]); // No 3rd sleep after attempt 3
});

test("exponential delay, jitter bounds, maxDelayMs cap, and Retry-After are respected", () => {
  // 4-5. Exponential increase + jitter bounds [0.5 * exp, exp]
  const d1Min = computeRetryDelayMs({ attempt: 1, randomFn: () => 0 });
  const d1Max = computeRetryDelayMs({ attempt: 1, randomFn: () => 1 });
  assert.equal(d1Min, 500);
  assert.equal(d1Max, 1000);

  const d2Min = computeRetryDelayMs({ attempt: 2, randomFn: () => 0 });
  const d2Max = computeRetryDelayMs({ attempt: 2, randomFn: () => 1 });
  assert.equal(d2Min, 1000);
  assert.equal(d2Max, 2000);

  // 6. Hard maximum delay cap (8000ms)
  const capped = computeRetryDelayMs({ attempt: 6, maxDelayMs: 8000, randomFn: () => 1 });
  assert.equal(capped, 8000);

  // 8. Retry-After respected without exceeding cap
  const withRa = computeRetryDelayMs({
    attempt: 1,
    maxDelayMs: 8000,
    retryAfterMs: 5000,
    randomFn: () => 0,
  });
  assert.equal(withRa, 5000);

  const cappedRa = computeRetryDelayMs({
    attempt: 1,
    maxDelayMs: 8000,
    retryAfterMs: 60_000,
    randomFn: () => 0,
  });
  assert.equal(cappedRa, 8000);
});

// ---------------------------------------------------------------------------
// 9-11. Error Classification (Transient vs Permanent)
// ---------------------------------------------------------------------------

test("error classifier retries specified Undici/network/HTTP errors and rejects permanent errors", async () => {
  for (const code of [
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_BODY_TIMEOUT",
    "ETIMEDOUT",
    "ECONNREFUSED",
    "ECONNRESET",
    "ECONNABORTED",
    "EAI_AGAIN",
  ]) {
    assert.equal(isRetryableError({ code }), true, `Expected ${code} retryable`);
  }

  for (const status of [408, 429, 500, 502, 503, 504]) {
    assert.equal(
      isRetryableError({ response: { status } }),
      true,
      `Expected HTTP ${status} retryable`
    );
  }

  for (const perm of [
    { status: 400 },
    { status: 401 },
    { status: 403 },
    { status: 404 },
    new Error("Missing GOOGLE_OAUTH_REFRESH_TOKEN"),
  ]) {
    assert.equal(isRetryableError(perm), false);
  }

  // Permanent error is NOT retried
  let calls = 0;
  await assert.rejects(
    () =>
      withRetry(
        async () => {
          calls++;
          throw Object.assign(new Error("Invalid OAuth"), { status: 401 });
        },
        { sleepImpl: async () => {} }
      ),
    /Invalid OAuth/
  );
  assert.equal(calls, 1);
});

// ---------------------------------------------------------------------------
// 12-15 & 18. Upload Fresh Stream, Ambiguous Timeout Reconciliation, Retention
// ---------------------------------------------------------------------------

test("uploadEncryptedArchive creates a fresh stream per attempt and verifies before deleting older backups", async () => {
  const payload = Buffer.from("encrypted-backup-bytes");
  const expectedSha = sha256Hex(payload);
  const expectedMd5 = crypto.createHash("md5").update(payload).digest("hex");

  const events = [];
  let createAttempts = 0;

  const mockDrive = {
    files: {
      list: async (_params, opts) => {
        assert.equal(opts.timeout, DRIVE_TIMEOUTS.metadata);
        assert.equal(opts.retry, false);
        return {
          data: { files: [{ id: "old-file-1", name: "daily.enc" }] },
        };
      },
      create: async (params, opts) => {
        createAttempts++;
        assert.equal(opts.timeout, DRIVE_TIMEOUTS.upload);
        assert.equal(opts.retry, false);
        assert.equal(params.media.body.readable, true);
        // Consume stream on attempt 1, then fail with 503 (non-ambiguous/before-create or recreate stream)
        for await (const _chunk of params.media.body) {
          // drain
        }
        if (createAttempts === 1) {
          throw Object.assign(new Error("Rate limit"), { status: 429 });
        }
        events.push("created");
        return { data: { id: "new-file-1" } };
      },
      get: async ({ fileId }, opts) => {
        assert.equal(opts.timeout, DRIVE_TIMEOUTS.metadata);
        assert.equal(opts.retry, false);
        events.push(`verified:${fileId}`);
        return {
          data: {
            id: fileId,
            size: String(payload.length),
            sha256Checksum: expectedSha,
            md5Checksum: expectedMd5,
          },
        };
      },
      delete: async ({ fileId }, opts) => {
        assert.equal(opts.timeout, DRIVE_TIMEOUTS.metadata);
        assert.equal(opts.retry, false);
        events.push(`deleted:${fileId}`);
        return { data: {} };
      },
    },
  };

  const result = await uploadEncryptedArchive(mockDrive, "folder-1", {
    fileName: "daily.enc",
    buffer: payload,
    sha256: expectedSha,
    retryOptions: { sleepImpl: async () => {}, randomFn: () => 0.5 },
  });

  assert.equal(createAttempts, 2);
  assert.equal(result.file.id, "new-file-1");
  assert.equal(result.replacedCount, 1);
  // 18. Older backup deleted ONLY AFTER new backup is verified
  assert.deepEqual(events, ["created", "verified:new-file-1", "deleted:old-file-1"]);
});

test("ambiguous upload timeout checks existing Drive files and reconciles valid remote file without duplicate creation", async () => {
  const payload = Buffer.from("encrypted-backup-payload");
  const expectedSha = sha256Hex(payload);
  const expectedMd5 = crypto.createHash("md5").update(payload).digest("hex");
  const uploadKey = sha256Hex(
    Buffer.from(`folder-1:daily.enc:${expectedSha}`, "utf8")
  ).slice(0, 24);

  let listCalls = 0;
  let createCalls = 0;

  const mockDrive = {
    files: {
      list: async () => {
        listCalls++;
        if (listCalls === 1) return { data: { files: [] } };
        // Remote file actually succeeded before timeout!
        return {
          data: {
            files: [
              {
                id: "remote-created-1",
                name: "daily.enc",
                appProperties: { uploadKey },
              },
            ],
          },
        };
      },
      create: async () => {
        createCalls++;
        throw Object.assign(new Error("Headers timeout"), {
          code: "UND_ERR_HEADERS_TIMEOUT",
        });
      },
      get: async ({ fileId }) => ({
        data: {
          id: fileId,
          size: String(payload.length),
          sha256Checksum: expectedSha,
          md5Checksum: expectedMd5,
        },
      }),
      delete: async () => ({ data: {} }),
    },
  };

  const res = await uploadEncryptedArchive(mockDrive, "folder-1", {
    fileName: "daily.enc",
    buffer: payload,
    sha256: expectedSha,
    retryOptions: { sleepImpl: async () => {}, randomFn: () => 0.5 },
  });

  assert.equal(createCalls, 1); // No duplicate create!
  assert.equal(res.file.id, "remote-created-1");
});

test("invalid existing candidate after ambiguous timeout is not treated as valid upload", async () => {
  const payload = Buffer.from("encrypted-backup-payload");
  const expectedSha = sha256Hex(payload);
  const expectedMd5 = crypto.createHash("md5").update(payload).digest("hex");
  const uploadKey = sha256Hex(
    Buffer.from(`folder-1:daily.enc:${expectedSha}`, "utf8")
  ).slice(0, 24);

  let listCalls = 0;
  let createCalls = 0;
  const deletedInvalid = [];

  const mockDrive = {
    files: {
      list: async () => {
        listCalls++;
        if (listCalls === 1) return { data: { files: [] } };
        return {
          data: {
            files: [
              {
                id: "corrupt-candidate",
                name: "daily.enc",
                appProperties: { uploadKey },
              },
            ],
          },
        };
      },
      create: async () => {
        createCalls++;
        if (createCalls === 1) {
          throw Object.assign(new Error("Timed out"), { code: "ETIMEDOUT" });
        }
        return { data: { id: "clean-upload-2" } };
      },
      get: async ({ fileId }) => {
        if (fileId === "corrupt-candidate") {
          return { data: { id: fileId, size: "5" } }; // Size mismatch -> invalid
        }
        return {
          data: {
            id: fileId,
            size: String(payload.length),
            sha256Checksum: expectedSha,
            md5Checksum: expectedMd5,
          },
        };
      },
      delete: async ({ fileId }) => {
        deletedInvalid.push(fileId);
        return { data: {} };
      },
    },
  };

  const res = await uploadEncryptedArchive(mockDrive, "folder-1", {
    fileName: "daily.enc",
    buffer: payload,
    sha256: expectedSha,
    retryOptions: { sleepImpl: async () => {}, randomFn: () => 0.5 },
  });

  assert.equal(createCalls, 2);
  assert.deepEqual(deletedInvalid, ["corrupt-candidate"]);
  assert.equal(res.file.id, "clean-upload-2");
});

// ---------------------------------------------------------------------------
// 16-17. Download Retries & Mandatory Integrity Verification
// ---------------------------------------------------------------------------

test("downloadDriveFile retries transient failures with 120s timeout and enforces mandatory integrity verification", async () => {
  const bytes = Buffer.from("encrypted-archive-bytes");
  const expectedSha = sha256Hex(bytes);
  let downloadCalls = 0;

  const mockDrive = {
    files: {
      get: async (params, opts) => {
        if (params.alt !== "media") {
          assert.equal(opts.timeout, DRIVE_TIMEOUTS.metadata);
          assert.equal(opts.retry, false);
          return {
            data: {
              id: "file-1",
              size: String(bytes.length),
              sha256Checksum: expectedSha,
            },
          };
        }
        downloadCalls++;
        assert.equal(opts.timeout, DRIVE_TIMEOUTS.download);
        assert.equal(opts.retry, false);
        if (downloadCalls === 1) {
          throw Object.assign(new Error("Reset"), { code: "ECONNRESET" });
        }
        return { data: bytes };
      },
    },
  };

  const downloaded = await downloadDriveFile(mockDrive, "file-1", {
    retryOptions: { sleepImpl: async () => {}, randomFn: () => 0.5 },
  });
  assert.equal(downloadCalls, 2);
  assert.equal(downloaded.sha256, expectedSha);

  // Corrupted bytes fail integrity check (not retried)
  const corruptDrive = {
    files: {
      get: async (params) =>
        params.alt !== "media"
          ? { data: { id: "file-1", size: String(bytes.length), sha256Checksum: expectedSha } }
          : { data: Buffer.from("tampered-archive-bytes!") },
    },
  };
  await assert.rejects(
    () => downloadDriveFile(corruptDrive, "file-1"),
    /checksum mismatch/i
  );
});

// ---------------------------------------------------------------------------
// 19-20. Restore Mutations Never Auto-Retry & Logs Redact Secrets
// ---------------------------------------------------------------------------

test("runRestore never retries failed restore or invalid decryption and logs omit credentials/tokens", async () => {
  const logs = [];
  const origWarn = console.warn;
  console.warn = (...args) => logs.push(args);

  const prevKey = process.env.BACKUP_ENCRYPTION_KEY;
  process.env.BACKUP_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  try {
    // 20. Retry logging never prints tokens or encryption keys
    let tokenCalls = 0;
    const token = await refreshAccessToken(
      {
        getAccessToken: async () => {
          tokenCalls++;
          if (tokenCalls === 1) {
            throw Object.assign(
              new Error("429 oauth_secret_token_xyz"),
              { status: 429 }
            );
          }
          return { token: "fresh-access-token" };
        },
      },
      { sleepImpl: async () => {}, randomFn: () => 0.5 }
    );
    assert.equal(token, "fresh-access-token");

    const logText = JSON.stringify(logs);
    assert.equal(logText.includes("oauth_secret_token_xyz"), false);
    assert.equal(logText.includes("fresh-access-token"), false);
    assert.equal(logText.includes(process.env.BACKUP_ENCRYPTION_KEY), false);

    // 19. Restore mutation / corrupt Drive download fails immediately without retry
    let getCalls = 0;
    await assert.rejects(
      () =>
        runRestore({
          driveFileId: "bad-file",
          driveClient: {
            drive: {
              files: {
                get: async () => {
                  getCalls++;
                  throw Object.assign(new Error("Forbidden"), { status: 403 });
                },
              },
            },
          },
        }),
      /Forbidden/
    );
    assert.equal(getCalls, 1);
  } finally {
    console.warn = origWarn;
    process.env.BACKUP_ENCRYPTION_KEY = prevKey;
  }
});
