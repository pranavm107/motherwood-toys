/**
 * Centralized, dependency-free structured JSON logger with strict field allowlisting
 * and sensitive-data protection. Server-only (never import into client components).
 */

export const ALLOWED_LOG_FIELDS = new Set([
  "service",
  "operation",
  "durationMs",
  "attempt",
  "maxAttempts",
  "status",
  "outcome",
  "errorCategory",
  "errorCode",
  "httpStatus",
  "recordCount",
  "fileCount",
  "environment",
  "requestId",
  "cacheStatus",
  "policy",
  "category",
]);

const SAFE_CODE_REGEX = /^[A-Za-z0-9_.-]{1,40}$/;
const SAFE_IDENTIFIER_REGEX = /^[A-Za-z0-9_.:/-]{1,64}$/;
const SENSITIVE_PATTERN =
  /(@|bearer\s|a_session_|ref-[0-9a-f]|eyJ[A-Za-z0-9_-]+\.|ya29\.|1\/\/|standard_[0-9a-f]{10,}|[0-9a-f]{32,}|\+?\d[\d\s-]{8,}\d|[?&](?:token|key|secret|code)=|APPWRITE_API_KEY|BACKUP_ENCRYPTION_KEY|GOOGLE_OAUTH)/i;

function sanitizeScalarField(key, value) {
  if (value === null || value === undefined) return undefined;

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value !== "string") {
    // Discard arbitrary objects, arrays, functions, symbols, and circular references
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  // Generated 12-char hex correlation IDs can occasionally contain 10+ digits;
  // do not misclassify them as phone numbers while still checking all other secrets.
  if (key === "requestId" && /^[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed;
  }

  if (SENSITIVE_PATTERN.test(trimmed)) {
    return "[REDACTED]";
  }

  if (key === "errorCode") {
    return SAFE_CODE_REGEX.test(trimmed) ? trimmed : "UNKNOWN";
  }

  if (!SAFE_IDENTIFIER_REGEX.test(trimmed)) {
    return "[REDACTED]";
  }

  return trimmed.slice(0, 64);
}

/**
 * Classifies an error into safe operational metadata without ever emitting
 * raw error.message, error.stack, cause, config, request, or response objects.
 */
export function sanitizeError(
  error,
  { fallbackCategory = "upstream_error", httpStatus = null } = {}
) {
  if (!error || typeof error !== "object") {
    return {
      errorCategory: fallbackCategory,
      ...(typeof httpStatus === "number" ? { httpStatus } : {}),
    };
  }

  const rawStatus =
    httpStatus ?? error.statusCode ?? error.status ?? error.response?.status;
  const parsedStatus =
    typeof rawStatus === "number" &&
    Number.isInteger(rawStatus) &&
    rawStatus >= 100 &&
    rawStatus <= 599
      ? rawStatus
      : undefined;

  const rawCode = error.code ?? error.cause?.code ?? error.type;
  const safeCode =
    typeof rawCode === "number" && Number.isFinite(rawCode)
      ? String(rawCode)
      : typeof rawCode === "string" && SAFE_CODE_REGEX.test(rawCode.trim())
        ? rawCode.trim()
        : undefined;

  let errorCategory = fallbackCategory;
  if (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    error.name === "AppwriteReadTimeoutError" ||
    error.isTimeout === true ||
    safeCode === "APPWRITE_READ_TIMEOUT" ||
    safeCode === "ETIMEDOUT" ||
    safeCode === "UND_ERR_CONNECT_TIMEOUT" ||
    safeCode === "UND_ERR_HEADERS_TIMEOUT" ||
    safeCode === "UND_ERR_BODY_TIMEOUT"
  ) {
    errorCategory = "upstream_timeout";
  } else if (parsedStatus === 429) {
    errorCategory = "rate_limited";
  } else if (parsedStatus === 401 || parsedStatus === 403) {
    errorCategory = "auth_error";
  } else if (parsedStatus && parsedStatus >= 500) {
    errorCategory = "upstream_unavailable";
  } else if (
    safeCode === "ECONNREFUSED" ||
    safeCode === "ECONNRESET" ||
    safeCode === "ECONNABORTED" ||
    safeCode === "ENOTFOUND" ||
    safeCode === "EAI_AGAIN" ||
    safeCode === "EPIPE"
  ) {
    errorCategory = "network_error";
  }

  return {
    errorCategory,
    ...(safeCode ? { errorCode: safeCode } : {}),
    ...(parsedStatus ? { httpStatus: parsedStatus } : {}),
  };
}

export function createLogger({
  service = "motherwood-toys",
  env = process.env,
  writeOut = (line) => process.stdout.write(`${line}\n`),
  writeErr = (line) => process.stderr.write(`${line}\n`),
} = {}) {
  function isDebugEnabled() {
    if (env.NODE_ENV === "production") return false;
    return env.LOG_LEVEL === "debug" || env.DEBUG_LOGS === "true";
  }

  function emit(level, event, fields = {}) {
    try {
      if (level === "debug" && !isDebugEnabled()) {
        return;
      }

      const payload = {
        timestamp: new Date().toISOString(),
        level,
        event:
          typeof event === "string" && event.trim()
            ? event.trim().slice(0, 80)
            : "app.event",
        service,
        environment: env.NODE_ENV || "development",
      };

      if (fields && typeof fields === "object") {
        for (const key of ALLOWED_LOG_FIELDS) {
          if (!Object.hasOwn(fields, key)) continue;
          const sanitized = sanitizeScalarField(key, fields[key]);
          if (sanitized !== undefined) {
            payload[key] = sanitized;
          }
        }
      }

      const line = JSON.stringify(payload);
      if (level === "warn" || level === "error") {
        writeErr(line);
      } else {
        writeOut(line);
      }
    } catch {
      try {
        const fallback = JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          event: "logger.serialization_failed",
          service,
        });
        writeErr(fallback);
      } catch {
        // Never crash the application if logging fails
      }
    }
  }

  return {
    info: (event, fields) => emit("info", event, fields),
    warn: (event, fields) => emit("warn", event, fields),
    error: (event, fields) => emit("error", event, fields),
    debug: (event, fields) => emit("debug", event, fields),
  };
}

export const logger = createLogger();
