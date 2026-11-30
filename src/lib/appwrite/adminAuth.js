import { Account, Client } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "./config.js";
import {
  APPWRITE_READ_TIMEOUTS,
  isAppwriteReadTimeoutError,
  withReadTimeout,
} from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";

const UNSAFE_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getAllowedOrigins(request) {
  const allowed = new Set();

  const forwardedHost = request.headers?.get("x-forwarded-host");
  const host = (forwardedHost || request.headers?.get("host") || "")
    .split(",")[0]
    .trim();

  if (host) {
    const proto = (
      request.headers?.get("x-forwarded-proto") ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https")
    )
      .split(",")[0]
      .trim();
    allowed.add(`${proto}://${host}`);
  }

  if (process.env.NEXT_PUBLIC_SITE_URL) {
    try {
      allowed.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).origin);
    } catch {
      // Ignore malformed env URL
    }
  }

  return allowed;
}

/**
 * Validates same-origin CSRF headers for cookie-authenticated unsafe requests.
 */
export function verifyAdminCsrfOrigin(request) {
  const method = String(request?.method || "GET").toUpperCase();
  if (!UNSAFE_HTTP_METHODS.has(method)) {
    return { ok: true };
  }

  const originHeader = request.headers?.get("origin");
  const refererHeader = request.headers?.get("referer");
  const allowedOrigins = getAllowedOrigins(request);

  if (originHeader !== null && originHeader !== undefined) {
    if (originHeader === "null" || !allowedOrigins.has(originHeader)) {
      return {
        ok: false,
        status: 403,
        error: "Cross-origin request blocked.",
      };
    }
    return { ok: true };
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.has(refOrigin)) {
        return {
          ok: false,
          status: 403,
          error: "Cross-origin request blocked.",
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        status: 403,
        error: "Cross-origin request blocked.",
      };
    }
  }

  return {
    ok: false,
    status: 403,
    error: "Cross-origin request blocked: missing Origin or Referer.",
  };
}

export function isAuthorizedAdmin(user) {
  if (!user || user.status === false) {
    return { allowed: false, reason: "Administrator account is disabled." };
  }

  const hasAdminLabel =
    Array.isArray(user.labels) && user.labels.includes("admin");

  const allowedEmails = (process.env.APPWRITE_ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  const isAllowedEmail =
    Boolean(user.email) &&
    Boolean(user.emailVerification) &&
    allowedEmails.includes(user.email.toLowerCase());

  if (!hasAdminLabel && !isAllowedEmail) {
    return { allowed: false, reason: "Administrator privileges required." };
  }

  return { allowed: true };
}

/**
 * Shared server-side Appwrite session/JWT verification + admin allowlist check.
 * Never authorizes based on cookie presence alone; always calls account.get()
 * and enforces isAuthorizedAdmin(user).
 */
async function verifyAdminCredentials({
  jwt = "",
  sessionSecret = "",
  accountFactory = null,
  timeoutMs = APPWRITE_READ_TIMEOUTS.sessionVerify,
  operation = "requireAdmin",
} = {}) {
  try {
    validateServerConfig();

    if (!jwt && !sessionSecret) {
      return {
        ok: false,
        status: 401,
        error: "Authentication required.",
      };
    }

    let account;
    if (typeof accountFactory === "function") {
      account = accountFactory({ jwt, sessionSecret });
    } else {
      const userClient = new Client()
        .setEndpoint(appwriteConfig.endpoint)
        .setProject(appwriteConfig.projectId);

      if (jwt) {
        userClient.setJWT(jwt);
      } else {
        userClient.setSession(sessionSecret);
      }

      account = new Account(userClient);
    }

    const user = await withReadTimeout(() => account.get(), {
      timeoutMs,
      operation: `${operation}.account.get`,
    });

    const check = isAuthorizedAdmin(user);
    if (!check.allowed) {
      logger.warn("auth.session.denied", {
        service: "appwrite-auth",
        operation,
        outcome: "denied",
        errorCategory: "authorization_denied",
        httpStatus: 403,
      });
      return {
        ok: false,
        status: 403,
        error: check.reason,
      };
    }

    return {
      ok: true,
      user: {
        id: user.$id,
        email: user.email,
        name: user.name,
      },
    };
  } catch (error) {
    if (isAppwriteReadTimeoutError(error)) {
      logger.error("auth.session.timeout", {
        service: "appwrite-auth",
        operation,
        outcome: "timeout",
        ...sanitizeError(error, { fallbackCategory: "upstream_timeout", httpStatus: 503 }),
      });
      return {
        ok: false,
        status: 503,
        error: "Authentication service is temporarily unavailable.",
      };
    }

    return {
      ok: false,
      status: 401,
      error: "Invalid or expired authentication session.",
    };
  }
}

/**
 * Verifies an administrator session from a Next.js `cookies()` store for
 * Server Component / page-level `/admin/*` protection.
 */
export async function requireAdminSessionFromCookies(
  cookieStore,
  { accountFactory = null, timeoutMs = APPWRITE_READ_TIMEOUTS.sessionVerify } = {}
) {
  try {
    validateServerConfig();
    const sessionCookieName = `a_session_${appwriteConfig.projectId}`;
    const legacyCookieName = `a_session_${appwriteConfig.projectId}_legacy`;
    const sessionSecret =
      cookieStore?.get?.(sessionCookieName)?.value ||
      cookieStore?.get?.(legacyCookieName)?.value ||
      "";

    return await verifyAdminCredentials({
      sessionSecret,
      accountFactory,
      timeoutMs,
      operation: "requireAdminPage",
    });
  } catch {
    return {
      ok: false,
      status: 401,
      error: "Invalid or expired authentication session.",
    };
  }
}

/**
 * Verifies that an incoming request belongs to an authenticated Appwrite administrator.
 * Accepts either an Appwrite JWT (`Authorization: Bearer <jwt>`) or an Appwrite
 * session cookie (`a_session_<projectId>`).
 */
export async function requireAdmin(
  request,
  { accountFactory = null, timeoutMs = APPWRITE_READ_TIMEOUTS.sessionVerify } = {}
) {
  try {
    validateServerConfig();

    const authHeader = request.headers.get("authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const jwt = bearerMatch?.[1]?.trim();

    const sessionCookieName = `a_session_${appwriteConfig.projectId}`;
    const legacyCookieName = `a_session_${appwriteConfig.projectId}_legacy`;
    const sessionSecret =
      request.cookies?.get(sessionCookieName)?.value ||
      request.cookies?.get(legacyCookieName)?.value;

    if (!jwt && !sessionSecret) {
      return {
        ok: false,
        status: 401,
        error: "Authentication required.",
      };
    }

    if (!jwt) {
      const csrfCheck = verifyAdminCsrfOrigin(request);
      if (!csrfCheck.ok) {
        return csrfCheck;
      }
    }

    return await verifyAdminCredentials({
      jwt,
      sessionSecret,
      accountFactory,
      timeoutMs,
      operation: "requireAdmin",
    });
  } catch {
    return {
      ok: false,
      status: 401,
      error: "Invalid or expired authentication session.",
    };
  }
}

