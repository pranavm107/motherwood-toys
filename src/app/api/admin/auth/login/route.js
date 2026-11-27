import { NextResponse } from "next/server";
import { Account, Client } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "@/lib/appwrite/config";
import { isAuthorizedAdmin } from "@/lib/appwrite/adminAuth";
import { getTrustedClientIp } from "@/lib/requestIp";
import { enforceRateLimit } from "@/lib/rateLimit";

function extractSessionSecret(headers, projectId, bodySecret) {
  if (typeof bodySecret === "string" && bodySecret.length > 0) {
    return bodySecret;
  }

  const cookieNames = [
    `a_session_${projectId}`,
    `a_session_${projectId}_legacy`,
  ];

  const setCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers.get("set-cookie")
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

export async function POST(request) {
  try {
    validateServerConfig();

    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    const clientIp = getTrustedClientIp(request);
    const normalizedEmail = email.toLowerCase();
    const rate = await enforceRateLimit(
      "admin_login",
      `${clientIp}:${normalizedEmail}`
    );

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: rate.unavailable
            ? "Authentication service is temporarily unavailable."
            : "Too many login attempts. Please wait before trying again.",
        },
        {
          status: rate.unavailable ? 503 : 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds || 60) },
        }
      );
    }

    // Authenticate directly against Appwrite Account REST endpoint so no `sessions.write`
    // scope is required on APPWRITE_API_KEY; Appwrite returns the session cookie in Set-Cookie.
    const appwriteRes = await fetch(
      `${appwriteConfig.endpoint}/account/sessions/email`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Appwrite-Project": appwriteConfig.projectId,
        },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
      }
    );

    const sessionData = await appwriteRes.json().catch(() => ({}));

    if (!appwriteRes.ok) {
      console.error("Admin login failed:", {
        code: sessionData?.code ?? appwriteRes.status,
        type: sessionData?.type ?? null,
      });

      const status =
        appwriteRes.status === 429
          ? 429
          : appwriteRes.status === 401
            ? 401
            : 400;

      return NextResponse.json(
        {
          ok: false,
          error:
            status === 429
              ? "Too many login attempts. Please try again shortly."
              : "Invalid email or password.",
        },
        { status }
      );
    }

    const sessionSecret = extractSessionSecret(
      appwriteRes.headers,
      appwriteConfig.projectId,
      sessionData?.secret
    );

    if (!sessionSecret) {
      return NextResponse.json(
        { ok: false, error: "Unable to establish administrator session." },
        { status: 401 }
      );
    }

    const userClient = new Client()
      .setEndpoint(appwriteConfig.endpoint)
      .setProject(appwriteConfig.projectId)
      .setSession(sessionSecret);

    const userAccount = new Account(userClient);
    const user = await userAccount.get();

    const adminCheck = isAuthorizedAdmin(user);
    if (!adminCheck.allowed) {
      try {
        await userAccount.deleteSession({ sessionId: "current" });
      } catch {
        // Ignore cleanup errors.
      }
      return NextResponse.json(
        { ok: false, error: adminCheck.reason },
        { status: 403 }
      );
    }

    const response = NextResponse.json(
      {
        ok: true,
        isAdmin: true,
        user: {
          id: user.$id,
          email: user.email,
          name: user.name,
        },
      },
      { status: 200 }
    );

    const cookieName = `a_session_${appwriteConfig.projectId}`;
    const expires = sessionData?.expire
      ? new Date(sessionData.expire)
      : undefined;

    response.cookies.set(cookieName, sessionSecret, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(expires && !Number.isNaN(expires.getTime()) ? { expires } : {}),
    });

    return response;
  } catch (error) {
    console.error("Admin login error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });

    return NextResponse.json(
      { ok: false, error: "Unable to complete sign in." },
      { status: 500 }
    );
  }
}
