import { Account, Client } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "./config.js";
import { isAuthorizedAdmin } from "./adminAuth.js";
import { getTrustedClientIp } from "../requestIp.js";
import { enforceRateLimit } from "../rateLimit.js";
import { parseJsonBody } from "../requestValidation.js";
import {
  APPWRITE_READ_TIMEOUTS,
  isAppwriteReadTimeoutError,
  withReadTimeout,
} from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";

export const APPWRITE_LOGIN_TIMEOUT_MS = 8000;

function extractSessionSecret(headers, projectId, bodySecret) {
  if (typeof bodySecret === "string" && bodySecret.length > 0) {
    return bodySecret;
  }

  const cookieNames = [
    `a_session_${projectId}`,
    `a_session_${projectId}_legacy`,
  ];

  const setCookies =
    typeof headers?.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers?.get?.("set-cookie")
        ? [headers.get("set-cookie")]
        : [];

  for (const rawCookie of setCookies) {
    for (const name of cookieNames) {
      const prefix = `${name}=`;
      const parts = rawCookie.split(/,\s*(?=[^;]+=)/);
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
          const value = trimmed.slice(prefix.length).split(";")[0];
          if (value) {
            return decodeURIComponent(value);
          }
        }
      }
    }
  }

  return "";
}

function isTimeoutError(error) {
  if (!error) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") {
    return true;
  }
  const code = error.code || error.cause?.code;
  return code === "UND_ERR_CONNECT_TIMEOUT" || code === "ETIMEDOUT";
}

/**
 * Handles administrator email/password authentication against Appwrite with an 8s timeout
 * and precise HTTP error classification. Never retries automatically.
 */
export async function handleAdminLogin(
  request,
  {
    fetchImpl = fetch,
    rateLimitImpl = enforceRateLimit,
    getAccountUser = null,
    timeoutMs = APPWRITE_LOGIN_TIMEOUT_MS,
  } = {}
) {
  try {
    validateServerConfig();

    const parsed = await parseJsonBody(request, { maxBytes: 32 * 1024 });
    if (!parsed.ok) {
      return {
        status: parsed.status,
        body: { ok: false, error: parsed.error },
      };
    }

    const body = parsed.data;
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return {
        status: 400,
        body: { ok: false, error: "Email and password are required." },
      };
    }

    const clientIp = getTrustedClientIp(request);
    const normalizedEmail = email.toLowerCase();
    const rate = await rateLimitImpl(
      "admin_login",
      `${clientIp}:${normalizedEmail}`
    );

    if (!rate.allowed) {
      return {
        status: rate.unavailable ? 503 : 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds || 60) },
        body: {
          ok: false,
          error: rate.unavailable
            ? "Authentication service is temporarily unavailable."
            : "Too many login attempts. Please wait before trying again.",
        },
      };
    }

    // Authenticate directly against Appwrite Account REST endpoint so no `sessions.write`
    // scope is required on APPWRITE_API_KEY; Appwrite returns the session cookie in Set-Cookie.
    let appwriteRes;
    try {
      appwriteRes = await fetchImpl(
        `${appwriteConfig.endpoint}/account/sessions/email`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Appwrite-Project": appwriteConfig.projectId,
          },
          body: JSON.stringify({ email, password }),
          cache: "no-store",
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
    } catch (fetchError) {
      const timedOut = isTimeoutError(fetchError);
      logger.error("auth.login.upstream_failed", {
        service: "appwrite-auth",
        operation: "adminLogin",
        outcome: "failed",
        ...sanitizeError(fetchError, {
          fallbackCategory: timedOut ? "upstream_timeout" : "upstream_unavailable",
          httpStatus: timedOut ? 504 : 503,
        }),
      });

      return {
        status: timedOut ? 504 : 503,
        body: {
          ok: false,
          error: timedOut
            ? "Authentication timed out. Please try again."
            : "Authentication service is temporarily unavailable.",
        },
      };
    }

    const sessionData = await appwriteRes.json().catch(() => ({}));

    if (!appwriteRes.ok) {
      const category =
        appwriteRes.status >= 500
          ? "upstream_unavailable"
          : appwriteRes.status === 429
            ? "rate_limited"
            : "invalid_credentials";

      logger.warn("auth.login.failed", {
        service: "appwrite-auth",
        operation: "adminLogin",
        outcome: "failed",
        errorCategory: category,
        errorCode: sessionData?.code ?? appwriteRes.status,
        httpStatus: appwriteRes.status >= 500 ? 503 : appwriteRes.status === 429 ? 429 : 401,
      });

      if (appwriteRes.status >= 500) {
        return {
          status: 503,
          body: {
            ok: false,
            error: "Authentication service is temporarily unavailable.",
          },
        };
      }

      const status =
        appwriteRes.status === 429
          ? 429
          : appwriteRes.status === 401
            ? 401
            : 400;

      return {
        status,
        body: {
          ok: false,
          error:
            status === 429
              ? "Too many login attempts. Please try again shortly."
              : "Invalid email or password.",
        },
      };
    }

    const sessionSecret = extractSessionSecret(
      appwriteRes.headers,
      appwriteConfig.projectId,
      sessionData?.secret
    );

    if (!sessionSecret) {
      return {
        status: 401,
        body: { ok: false, error: "Unable to establish administrator session." },
      };
    }

    let userAccount = null;
    let user;
    try {
      if (typeof getAccountUser === "function") {
        user = await withReadTimeout(() => getAccountUser(sessionSecret), {
          timeoutMs: APPWRITE_READ_TIMEOUTS.sessionVerify,
          operation: "adminLogin.account.get",
        });
      } else {
        const userClient = new Client()
          .setEndpoint(appwriteConfig.endpoint)
          .setProject(appwriteConfig.projectId)
          .setSession(sessionSecret);

        userAccount = new Account(userClient);
        user = await withReadTimeout(() => userAccount.get(), {
          timeoutMs: APPWRITE_READ_TIMEOUTS.sessionVerify,
          operation: "adminLogin.account.get",
        });
      }
    } catch (userError) {
      if (userAccount) {
        try {
          await userAccount.deleteSession({ sessionId: "current" });
        } catch {
          // Best-effort cleanup only; session may remain orphaned if Appwrite is unreachable.
        }
      }
      const timedOut = isAppwriteReadTimeoutError(userError);
      return {
        status: timedOut ? 504 : 503,
        body: {
          ok: false,
          error: timedOut
            ? "Authentication timed out. Please try again."
            : "Authentication service is temporarily unavailable.",
        },
      };
    }

    const adminCheck = isAuthorizedAdmin(user);
    if (!adminCheck.allowed) {
      if (userAccount) {
        try {
          await userAccount.deleteSession({ sessionId: "current" });
        } catch {
          // Ignore cleanup errors.
        }
      }
      return {
        status: 403,
        body: { ok: false, error: adminCheck.reason },
      };
    }

    const expires = sessionData?.expire
      ? new Date(sessionData.expire)
      : undefined;

    return {
      status: 200,
      body: {
        ok: true,
        isAdmin: true,
        user: {
          id: user.$id,
          email: user.email,
          name: user.name,
        },
      },
      cookie: {
        name: `a_session_${appwriteConfig.projectId}`,
        value: sessionSecret,
        options: {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          ...(expires && !Number.isNaN(expires.getTime()) ? { expires } : {}),
        },
      },
    };
  } catch (error) {
    logger.error("auth.login.error", {
      service: "appwrite-auth",
      operation: "adminLogin",
      outcome: "error",
      ...sanitizeError(error, { fallbackCategory: "internal_error", httpStatus: 500 }),
    });

    return {
      status: 500,
      body: { ok: false, error: "Unable to complete sign in." },
    };
  }
}
