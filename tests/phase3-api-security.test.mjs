import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import {
  clampPage,
  normalizeSearchTerm,
  parseJsonBody,
} from "../src/lib/requestValidation.js";
import { createPublicEnquiry } from "../src/lib/appwrite/enquiries.js";
import { validateInstagramUrl } from "../src/lib/appwrite/instagram.js";
import {
  isValidCtaUrl,
  isValidSafeExternalUrl,
} from "../src/lib/appwrite/settings.js";
import {
  getPermissionsForCategory,
  getPublicMediaUrl,
  uploadMediaFile,
  validateMediaFile,
} from "../src/lib/appwrite/storage.js";
import { enforceRateLimit } from "../src/lib/rateLimit.js";

test("parseJsonBody rejects oversized payloads, arrays, primitives, and malformed JSON", async () => {
  const makeReq = (bodyStr, contentLength = null) => ({
    headers: new Headers(
      contentLength !== null ? { "content-length": String(contentLength) } : {}
    ),
    text: async () => bodyStr,
  });

  // Oversized Content-Length -> 413
  const tooBigHeader = await parseJsonBody(makeReq("{}", 50_000), {
    maxBytes: 1024,
  });
  assert.equal(tooBigHeader.ok, false);
  assert.equal(tooBigHeader.status, 413);

  // Oversized actual body -> 413
  const tooBigBody = await parseJsonBody(
    makeReq(JSON.stringify({ msg: "a".repeat(2000) })),
    { maxBytes: 1024 }
  );
  assert.equal(tooBigBody.ok, false);
  assert.equal(tooBigBody.status, 413);

  // Array body -> 400
  const arrBody = await parseJsonBody(makeReq("[1,2,3]"));
  assert.equal(arrBody.ok, false);
  assert.equal(arrBody.status, 400);

  // Malformed JSON -> 400
  const badJson = await parseJsonBody(makeReq("{bad json"));
  assert.equal(badJson.ok, false);
  assert.equal(badJson.status, 400);

  // Valid object -> ok
  const valid = await parseJsonBody(makeReq('{"hello":"world"}'));
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.data, { hello: "world" });

  // Unsupported Content-Type -> 415
  const badCt = await parseJsonBody({
    headers: new Headers({ "content-type": "text/plain" }),
    text: async () => '{"hello":"world"}',
  });
  assert.equal(badCt.ok, false);
  assert.equal(badCt.status, 415);

  // Streaming chunked request without Content-Length: multibyte UTF-8 split across chunks
  const utf8Payload = Buffer.from(JSON.stringify({ msg: "नमस्ते 🪵" }), "utf8");
  const splitStream = new ReadableStream({
    start(controller) {
      controller.enqueue(utf8Payload.subarray(0, 10));
      controller.enqueue(utf8Payload.subarray(10));
      controller.close();
    },
  });
  const streamedOk = await parseJsonBody(
    { headers: new Headers({ "content-type": "application/json" }), body: splitStream },
    { maxBytes: 1024 }
  );
  assert.equal(streamedOk.ok, true);
  assert.equal(streamedOk.data.msg, "नमस्ते 🪵");

  // Streaming chunked request exceeding maxBytes aborts early -> 413
  let readCount = 0;
  const oversizedStream = new ReadableStream({
    pull(controller) {
      readCount++;
      if (readCount > 10) {
        controller.close();
        return;
      }
      controller.enqueue(Buffer.alloc(300, 0x61));
    },
  });
  const streamedTooBig = await parseJsonBody(
    { headers: new Headers({ "content-type": "application/json" }), body: oversizedStream },
    { maxBytes: 500 }
  );
  assert.equal(streamedTooBig.ok, false);
  assert.equal(streamedTooBig.status, 413);
  assert.ok(readCount <= 3, "Stream should abort immediately once limit is exceeded");
});

test("createPublicEnquiry validates missing, oversized, and invalid fields", async () => {
  // Missing name
  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "",
        phone: "9876543210",
        message: "Hello world",
      }),
    /valid name/i
  );

  // Invalid phone
  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "Test Parent",
        phone: "123",
        message: "Hello world",
      }),
    /phone/i
  );

  // Invalid or oversized email
  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "Test Parent",
        phone: "9876543210",
        email: "not-an-email",
        message: "Hello world",
      }),
    /email/i
  );
  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "Test Parent",
        phone: "9876543210",
        email: `${"a".repeat(250)}@example.com`,
        message: "Hello world",
      }),
    /email/i
  );

  // Oversized message (> 2000 chars)
  await assert.rejects(
    () =>
      createPublicEnquiry({
        customerName: "Test Parent",
        phone: "9876543210",
        message: "x".repeat(2001),
      }),
    /2000 characters/i
  );
});

test("URL validators reject javascript:, data:, http: and protocol-relative XSS URLs", () => {
  for (const unsafe of [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "http://evil.example/phish",
    "//evil.example/open-redirect",
  ]) {
    assert.equal(isValidSafeExternalUrl(unsafe), false, `Expected unsafe: ${unsafe}`);
    assert.equal(isValidCtaUrl(unsafe), false, `Expected unsafe CTA: ${unsafe}`);
    assert.throws(() => validateInstagramUrl(unsafe));
  }

  assert.equal(isValidSafeExternalUrl("https://motherwood-toys.vercel.app"), true);
  assert.equal(isValidCtaUrl("/products/koala-swing"), true);
  assert.equal(isValidCtaUrl("#catalogue"), true);
  assert.equal(
    validateInstagramUrl("https://instagram.com/p/ABC123_xyz"),
    "https://www.instagram.com/p/ABC123_xyz/"
  );
});

test("Upload validation rejects SVG/HTML, MIME-extension mismatch, oversized, and fake magic bytes", async () => {
  const makeFile = ({ name, type, bytes }) => ({
    name,
    type,
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });

  // SVG / HTML rejected
  assert.throws(
    () =>
      validateMediaFile({
        category: "reference",
        file: makeFile({
          name: "xss.svg",
          type: "image/svg+xml",
          bytes: Buffer.from("<svg onload=alert(1)>"),
        }),
      }),
    /Unsupported image type/
  );

  // Extension and MIME mismatch rejected
  assert.throws(
    () =>
      validateMediaFile({
        category: "reference",
        file: makeFile({
          name: "payload.html",
          type: "image/png",
          bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
        }),
      }),
    /extension does not match/i
  );

  // Oversized (> 5 MB) rejected
  assert.throws(
    () =>
      validateMediaFile({
        category: "product",
        file: {
          name: "huge.jpg",
          type: "image/jpeg",
          size: 5 * 1024 * 1024 + 1,
          arrayBuffer: async () => new ArrayBuffer(0),
        },
      }),
    /5 MB/
  );

  // Fake PNG magic bytes rejected during uploadMediaFile
  await assert.rejects(
    () =>
      uploadMediaFile({
        category: "reference",
        file: makeFile({
          name: "fake.png",
          type: "image/png",
          bytes: Buffer.from("<script>alert(1)</script>"),
        }),
      }),
    /Invalid image file signature/
  );

  // Private reference files have empty permissions and null public URL
  assert.deepEqual(getPermissionsForCategory("reference"), []);
  assert.equal(getPublicMediaUrl("ref-1234567890abcdef12345678"), null);
});

test("Query pagination and search normalization clamp unbounded inputs", () => {
  assert.equal(clampPage("Infinity"), 1);
  assert.equal(clampPage(-5), 1);
  assert.equal(clampPage("3.8"), 3);
  assert.equal(normalizeSearchTerm("  <script>alert(1)</script>  ").length <= 120, true);
  assert.equal(normalizeSearchTerm("a".repeat(500)).length, 120);
});

test("Public API rate limiter blocks abuse on enquiries policy", async () => {
  const id = `phase3-rl-${Date.now()}`;
  for (let i = 0; i < 5; i++) {
    const r = await enforceRateLimit("enquiries", id);
    assert.equal(r.allowed, true);
  }
  const blocked = await enforceRateLimit("enquiries", id);
  assert.equal(blocked.allowed, false);
});

test("Local production server enforces Phase 3 API contracts, CORS, private data, and headers", async () => {
  const srv = spawn("npx", ["next", "start", "-p", "3098"], {
    stdio: "ignore",
    env: { ...process.env, TRUST_PROXY_FORWARDED_FOR: "true" },
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = "http://127.0.0.1:3098";
  const rByte = () => Math.floor(Math.random() * 250) + 1;
  const testIp = `10.${rByte()}.${rByte()}.${rByte()}`;

  try {
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(base + "/");
        if (r.status === 200) {
          ready = true;
          break;
        }
      } catch {
        // wait
      }
      await sleep(300);
    }
    assert.equal(ready, true, "Local production server did not become ready");

    // 1. Public APIs do not emit wildcard CORS and do not expose private attachments/notes
    for (const p of ["/api/workshops", "/api/instagram", "/api/settings", "/api/health/appwrite"]) {
      const res = await fetch(base + p, {
        headers: { Origin: "https://evil.example" },
      });
      if (p === "/api/health/appwrite") {
        assert.ok(res.status === 200 || res.status === 503, `Expected 200 or 503 for ${p}, got ${res.status}`);
      } else {
        assert.equal(res.status, 200, `Expected 200 for ${p}`);
      }
      assert.equal(res.headers.get("access-control-allow-origin"), null);
      const text = await res.text();
      assert.equal(text.includes("ref-"), false, `Private ref- leaked in ${p}`);
      assert.equal(text.includes("APPWRITE_API_KEY"), false);
    }

    // 2. Invalid workshop ID on registration -> 400
    const badReg = await fetch(base + "/api/workshops/bad$id!/registrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerName: "Test", phone: "9876543210" }),
    });
    assert.equal(badReg.status, 400);

    // 3. Oversized JSON payload on /api/enquiries -> 413
    const oversizedEnq = await fetch(base + "/api/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": testIp,
      },
      body: JSON.stringify({
        customerName: "Test",
        phone: "9876543210",
        message: "x".repeat(40_000),
      }),
    });
    assert.equal(oversizedEnq.status, 413);

    // 4. Array JSON body on /api/enquiries -> 400
    const arrayEnq = await fetch(base + "/api/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": testIp,
      },
      body: JSON.stringify(["unexpected"]),
    });
    assert.equal(arrayEnq.status, 400);

    // 4b. Exhaust remaining 3 of 5 enquiries rate-limit slots on testIp, then verify 6th -> 429
    for (let i = 0; i < 3; i++) {
      const r = await fetch(base + "/api/enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": testIp,
        },
        body: JSON.stringify(["unexpected"]),
      });
      assert.equal(r.status, 400);
    }
    const rateLimitedEnq = await fetch(base + "/api/enquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": testIp,
      },
      body: JSON.stringify(["unexpected"]),
    });
    assert.equal(rateLimitedEnq.status, 429);
    assert.ok(rateLimitedEnq.headers.get("retry-after"));

    // 5. Private attachment & admin routes remain protected (401) with private, no-store
    for (const p of [
      "/api/admin/enquiries/nonexistent/attachments/ref-000000000000000000000000",
      "/api/admin/media/ref-000000000000000000000000",
      "/api/admin/enquiries",
    ]) {
      const res = await fetch(base + p);
      assert.equal(res.status, 401);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    }
  } finally {
    srv.kill("SIGTERM");
  }
});
