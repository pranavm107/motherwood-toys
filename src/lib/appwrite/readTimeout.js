import { logger, sanitizeError } from "../logger.js";

/**
 * Bounded caller-wait timeout helper for safe Appwrite read operations.
 *
 * IMPORTANT SDK LIMITATION:
 * `node-appwrite@32.3.0` uses internal `undici.fetch()` without exposing a
 * timeout option or `AbortSignal` parameter. `withReadTimeout()` bounds the
 * caller's wait time and rejects with `AppwriteReadTimeoutError` after
 * `timeoutMs`, but cannot cancel the underlying in-flight socket request.
 *
 * Never wrap non-idempotent writes, storage mutations, or transactions in
 * automatic retries or timeout-and-retry loops.
 */

export const APPWRITE_READ_TIMEOUTS = {
  sessionVerify: 5000,
  healthCheck: 5000,
  cachedPublicRead: 8000,
  adminRead: 8000,
};

export class AppwriteReadTimeoutError extends Error {
  constructor(operation = "appwrite_read", timeoutMs = 8000) {
    super(`Appwrite read timed out after ${timeoutMs}ms (${operation}).`);
    this.name = "AppwriteReadTimeoutError";
    this.code = "APPWRITE_READ_TIMEOUT";
    this.isTimeout = true;
    this.operation = operation;
    this.timeoutMs = timeoutMs;
  }
}

export function isAppwriteReadTimeoutError(error) {
  return Boolean(
    error &&
      (error.name === "AppwriteReadTimeoutError" ||
        error.code === "APPWRITE_READ_TIMEOUT" ||
        error.isTimeout === true)
  );
}

/**
 * Bounds the caller wait for a safe Appwrite read operation.
 * Preserves non-timeout errors verbatim and never retries automatically.
 */
export async function withReadTimeout(
  fnOrPromise,
  { timeoutMs = APPWRITE_READ_TIMEOUTS.adminRead, operation = "appwrite_read" } = {}
) {
  const promise =
    typeof fnOrPromise === "function" ? fnOrPromise() : fnOrPromise;

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timerId = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timerId = setTimeout(() => {
          reject(new AppwriteReadTimeoutError(operation, timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

/**
 * Emits sanitized operational metadata for degraded Appwrite read helpers (P5-07b).
 * Never logs customer PII, tokens, keys, or raw payloads.
 */
export function logAppwriteReadEvent({
  operation,
  outcome = "degraded",
  error = null,
  category = null,
} = {}) {
  const sanitized = sanitizeError(error, {
    fallbackCategory: category || "upstream_error",
  });

  logger.warn("appwrite.read.degraded", {
    service: "appwrite",
    operation: String(operation || "unknown"),
    outcome,
    ...sanitized,
  });
}
