/**
 * Shared server-side request validation helpers for MotherWood Toys APIs.
 */

export const DEFAULT_MAX_JSON_BYTES = 32 * 1024; // 32 KB

/**
 * Reads a request stream up to `maxBytes` without buffering unbounded payloads
 * into memory, and decodes UTF-8 safely across chunk boundaries.
 */
async function readBoundedText(request, maxBytes) {
  if (request.body && typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 413, error: "Request payload is too large." };
          }
          chunks.push(Buffer.from(value));
        }
      }
      return { ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") };
    } catch {
      return { ok: false, status: 400, error: "Invalid request payload." };
    }
  }

  let rawText;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: "Invalid request payload." };
  }

  if (Buffer.byteLength(rawText || "", "utf8") > maxBytes) {
    return { ok: false, status: 413, error: "Request payload is too large." };
  }

  return { ok: true, text: rawText };
}

/**
 * Safely reads and parses a JSON object body with a strict byte-size limit.
 * Rejects unsupported Content-Types, oversized payloads, arrays, and malformed JSON.
 */
export async function parseJsonBody(
  request,
  { maxBytes = DEFAULT_MAX_JSON_BYTES } = {}
) {
  const contentType = (request.headers?.get("content-type") || "").toLowerCase();
  if (
    contentType &&
    !contentType.includes("application/json") &&
    !contentType.includes("+json")
  ) {
    return {
      ok: false,
      status: 415,
      error: "Unsupported Content-Type. Expected application/json.",
    };
  }

  const contentLength = Number(request.headers?.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: "Request payload is too large.",
    };
  }

  const readResult = await readBoundedText(request, maxBytes);
  if (!readResult.ok) {
    return readResult;
  }

  let parsed;
  try {
    parsed = JSON.parse(readResult.text);
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Invalid JSON request body.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      status: 400,
      error: "Request body must be a JSON object.",
    };
  }

  return { ok: true, data: parsed };
}

export function normalizeSearchTerm(raw, maxLength = 120) {
  return String(raw || "").trim().slice(0, maxLength).toLowerCase();
}

export function clampPage(rawPage, fallback = 1) {
  const num = Number(rawPage);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.floor(num);
}
