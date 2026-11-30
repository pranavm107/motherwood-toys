import { Account, Client } from "node-appwrite";
import { verifyAdminCsrfOrigin } from "./adminAuth.js";
import { appwriteConfig, validateServerConfig } from "./config.js";
import { withReadTimeout } from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";

export const APPWRITE_LOGOUT_TIMEOUT_MS = 3000;

/**
 * Terminates the current Appwrite session (bounded by `timeoutMs`) and always
 * returns cookie-clearing directives on valid same-origin requests, even when
 * Appwrite times out or returns an error.
 */
export async function handleAdminLogout(
  request,
  { deleteSessionImpl = null, timeoutMs = APPWRITE_LOGOUT_TIMEOUT_MS } = {}
) {
  try {
    const csrfCheck = verifyAdminCsrfOrigin(request);
    if (!csrfCheck.ok) {
      return {
        status: csrfCheck.status,
        body: { ok: false, error: csrfCheck.error },
        clearCookies: [],
      };
    }

    validateServerConfig();

    const cookieName = `a_session_${appwriteConfig.projectId}`;
    const legacyCookieName = `a_session_${appwriteConfig.projectId}_legacy`;
    const sessionSecret =
      request.cookies?.get(cookieName)?.value ||
      request.cookies?.get(legacyCookieName)?.value;

    if (sessionSecret) {
      try {
        await withReadTimeout(
          () => {
            if (typeof deleteSessionImpl === "function") {
              return deleteSessionImpl(sessionSecret);
            }
            const userClient = new Client()
              .setEndpoint(appwriteConfig.endpoint)
              .setProject(appwriteConfig.projectId)
              .setSession(sessionSecret);
            return new Account(userClient).deleteSession({ sessionId: "current" });
          },
          { timeoutMs, operation: "adminLogout.deleteSession" }
        );
      } catch (error) {
        logger.warn("auth.logout.upstream_failed", {
          service: "appwrite-auth",
          operation: "adminLogout",
          outcome: "degraded",
          ...sanitizeError(error, { fallbackCategory: "upstream_error" }),
        });
      }
    }

    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    };

    return {
      status: 200,
      body: { ok: true },
      clearCookies: [
        { name: cookieName, value: "", options: cookieOptions },
        { name: legacyCookieName, value: "", options: cookieOptions },
      ],
    };
  } catch {
    return {
      status: 500,
      body: { ok: false, error: "Unable to complete logout." },
      clearCookies: [],
    };
  }
}

