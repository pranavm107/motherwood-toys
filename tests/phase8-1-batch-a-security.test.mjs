import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { verifyAdminCsrfOrigin } from "../src/lib/appwrite/adminAuth.js";
import { handleAdminLogin } from "../src/lib/appwrite/adminLogin.js";
import {
  buildSafeMediaResponseHeaders,
  isValidStorageId,
} from "../src/lib/appwrite/storage.js";

// ---------------------------------------------------------------------------
// F-03 & F-06: Storage ID validation & Safe Media Response Headers
// ---------------------------------------------------------------------------

test("isValidStorageId accepts valid Appwrite IDs and rejects traversal or malformed IDs", () => {
  assert.equal(isValidStorageId("prd-1234567890abcdef"), true);
  assert.equal(isValidStorageId("ref-a1b2c3d4e5f6"), true);
  assert.equal(isValidStorageId("file.name_1-2"), true);

  assert.equal(isValidStorageId(""), false);
  assert.equal(isValidStorageId(null), false);
  assert.equal(isValidStorageId("../secret"), false);
  assert.equal(isValidStorageId("dir/file"), false);
  assert.equal(isValidStorageId(".dotstart"), false);
  assert.equal(isValidStorageId("a".repeat(37)), false);
});

test("buildSafeMediaResponseHeaders permits inline only for JPEG, PNG, and WebP", () => {
  for (const mime of ["image/jpeg", "image/png", "image/webp", "IMAGE/PNG; charset=utf-8"]) {
    const headers = buildSafeMediaResponseHeaders(mime);
    assert.equal(headers["Content-Disposition"], "inline");
    assert.equal(headers["Cache-Control"], "private, no-store");
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
    assert.ok(["image/jpeg", "image/png", "image/webp"].includes(headers["Content-Type"]));
  }
});

test("buildSafeMediaResponseHeaders forces attachment and octet-stream for unsupported MIME types", () => {
  for (const mime of ["image/svg+xml", "text/html", "application/javascript", "application/pdf", "", null]) {
    const headers = buildSafeMediaResponseHeaders(mime);
    assert.equal(headers["Content-Type"], "application/octet-stream");
    assert.equal(headers["Content-Disposition"], "attachment");
    assert.equal(headers["Cache-Control"], "private, no-store");
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
  }
});

test("admin media and enquiry attachment routes enforce ID validation and safe media headers", () => {
  const mediaRouteSrc = fs.readFileSync(
    new URL("../src/app/api/admin/media/[fileId]/route.js", import.meta.url),
    "utf8"
  );
  assert.equal(mediaRouteSrc.includes("isValidStorageId(fileId)"), true);
  assert.equal(mediaRouteSrc.includes("buildSafeMediaResponseHeaders("), true);
  // Both GET and DELETE validate fileId
  assert.equal(mediaRouteSrc.split("isValidStorageId(fileId)").length - 1 >= 2, true);

  const attachmentRouteSrc = fs.readFileSync(
    new URL(
      "../src/app/api/admin/enquiries/[id]/attachments/[fileId]/route.js",
      import.meta.url
    ),
    "utf8"
  );
  assert.equal(attachmentRouteSrc.includes("isValidStorageId(id)"), true);
  assert.equal(attachmentRouteSrc.includes("isValidStorageId(fileId)"), true);
  assert.equal(attachmentRouteSrc.includes("buildSafeMediaResponseHeaders("), true);
});

// ---------------------------------------------------------------------------
// F-04: Admin Login CSRF Origin Verification & Bounded JSON Parsing
// ---------------------------------------------------------------------------

test("admin login route enforces verifyAdminCsrfOrigin and blocks cross-origin POST requests", () => {
  const loginRouteSrc = fs.readFileSync(
    new URL("../src/app/api/admin/auth/login/route.js", import.meta.url),
    "utf8"
  );
  assert.equal(loginRouteSrc.includes("verifyAdminCsrfOrigin(request)"), true);

  const crossOriginReq = new Request("https://motherwood.in/api/admin/auth/login", {
    method: "POST",
    headers: {
      host: "motherwood.in",
      origin: "https://evil.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: "admin@motherwood.in", password: "secret" }),
  });
  const csrfResult = verifyAdminCsrfOrigin(crossOriginReq);
  assert.equal(csrfResult.ok, false);
  assert.equal(csrfResult.status, 403);

  const missingOriginReq = new Request("https://motherwood.in/api/admin/auth/login", {
    method: "POST",
    headers: {
      host: "motherwood.in",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: "admin@motherwood.in", password: "secret" }),
  });
  const missingResult = verifyAdminCsrfOrigin(missingOriginReq);
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.status, 403);
});

test("handleAdminLogin rejects oversized (>32KB) payloads with 413 and unsupported Content-Type with 415", async () => {
  process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ||= "https://sgp.cloud.appwrite.io/v1";
  process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ||= "test-project";
  process.env.APPWRITE_DATABASE_ID ||= "test-db";
  process.env.APPWRITE_PRODUCTS_TABLE_ID ||= "products";
  process.env.APPWRITE_IMAGES_BUCKET_ID ||= "motherwood_media";

  const oversizedBody = JSON.stringify({
    email: "admin@motherwood.in",
    password: "a".repeat(33 * 1024),
  });
  const oversizedReq = new Request("http://127.0.0.1:3000/api/admin/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: oversizedBody,
  });

  const oversizedRes = await handleAdminLogin(oversizedReq);
  assert.equal(oversizedRes.status, 413);
  assert.equal(oversizedRes.body.ok, false);

  const wrongTypeReq = new Request("http://127.0.0.1:3000/api/admin/auth/login", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "email=admin@motherwood.in",
  });
  const wrongTypeRes = await handleAdminLogin(wrongTypeReq);
  assert.equal(wrongTypeRes.status, 415);
  assert.equal(wrongTypeRes.body.ok, false);

  const arrayBodyReq = new Request("http://127.0.0.1:3000/api/admin/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "[]",
  });
  const arrayRes = await handleAdminLogin(arrayBodyReq);
  assert.equal(arrayRes.status, 400);
  assert.equal(arrayRes.body.ok, false);
});

// ---------------------------------------------------------------------------
// F-07: .env.example optional tooling variable documentation
// ---------------------------------------------------------------------------

test(".env.example documents optional tooling variables with empty values", () => {
  const envExample = fs.readFileSync(
    new URL("../.env.example", import.meta.url),
    "utf8"
  );
  assert.match(envExample, /^APPWRITE_SCHEMA_INSPECTION_KEY=\s*$/m);
  assert.match(envExample, /^VERCEL_AUTOMATION_BYPASS_SECRET=\s*$/m);
});

