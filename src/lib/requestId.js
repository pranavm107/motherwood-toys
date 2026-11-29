import crypto from "node:crypto";

const REQUEST_ID_CACHE = new WeakMap();

/**
 * Generates a server-side 12-hex-character correlation ID using crypto.randomUUID().
 * Never trusts client-supplied headers or embeds PII.
 */
export function createRequestId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

/**
 * Returns a stable server-generated requestId for the given request object,
 * creating one on first access and reusing it across logs for that request.
 */
export function getOrCreateRequestId(request) {
  if (request && typeof request === "object") {
    const existing = REQUEST_ID_CACHE.get(request);
    if (existing) return existing;
    const id = createRequestId();
    REQUEST_ID_CACHE.set(request, id);
    return id;
  }
  return createRequestId();
}

/**
 * Attaches X-Request-ID to a NextResponse/Response without altering body, status, or security headers.
 */
export function withRequestIdHeader(response, requestId) {
  if (response?.headers && requestId) {
    response.headers.set("X-Request-ID", requestId);
  }
  return response;
}
