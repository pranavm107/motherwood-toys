import { NextResponse } from "next/server";
import { Account, Client } from "node-appwrite";
import { verifyAdminCsrfOrigin } from "@/lib/appwrite/adminAuth";
import { appwriteConfig, validateServerConfig } from "@/lib/appwrite/config";

export async function POST(request) {
  try {
    const csrfCheck = verifyAdminCsrfOrigin(request);
    if (!csrfCheck.ok) {
      return NextResponse.json(
        { ok: false, error: csrfCheck.error },
        { status: csrfCheck.status }
      );
    }

    validateServerConfig();

    const cookieName = `a_session_${appwriteConfig.projectId}`;
    const legacyCookieName = `a_session_${appwriteConfig.projectId}_legacy`;
    const sessionSecret =
      request.cookies?.get(cookieName)?.value ||
      request.cookies?.get(legacyCookieName)?.value;

    if (sessionSecret) {
      const userClient = new Client()
        .setEndpoint(appwriteConfig.endpoint)
        .setProject(appwriteConfig.projectId)
        .setSession(sessionSecret);

      try {
        await new Account(userClient).deleteSession({ sessionId: "current" });
      } catch {
        // Session may already be expired or revoked; still clear cookies.
      }
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });

    for (const name of [cookieName, legacyCookieName]) {
      response.cookies.set(name, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to complete logout." },
      { status: 500 }
    );
  }
}

