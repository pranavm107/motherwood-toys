import { Account, Client } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "./config";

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
 * Verifies that an incoming request belongs to an authenticated Appwrite administrator.
 * Accepts either an Appwrite JWT (`Authorization: Bearer <jwt>`) or an Appwrite
 * session cookie (`a_session_<projectId>`).
 */
export async function requireAdmin(request) {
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

    const userClient = new Client()
      .setEndpoint(appwriteConfig.endpoint)
      .setProject(appwriteConfig.projectId);

    if (jwt) {
      userClient.setJWT(jwt);
    } else {
      userClient.setSession(sessionSecret);
    }

    const account = new Account(userClient);
    const user = await account.get();

    const check = isAuthorizedAdmin(user);
    if (!check.allowed) {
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
  } catch {
    return {
      ok: false,
      status: 401,
      error: "Invalid or expired authentication session.",
    };
  }
}

