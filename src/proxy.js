import { NextResponse } from "next/server.js";

export function buildAdminCspHeader(nonce, isDev = process.env.NODE_ENV === "development") {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "object-src 'none'",
    // Allow React Fizz's static PPR shell timing script (`requestAnimationFrame(function(){$RT=performance.now()});`)
    // without weakening nonce-based CSP or adding 'unsafe-inline'.
    `script-src 'self' 'nonce-${nonce}' 'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://sgp.cloud.appwrite.io https://cloud.appwrite.io",
    "font-src 'self' data:",
    "connect-src 'self' https://sgp.cloud.appwrite.io https://cloud.appwrite.io",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function proxy(request) {
  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === "/admin/login";

  if (!isLoginPage) {
    const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
    if (projectId) {
      const hasSessionCookie = Boolean(
        request.cookies.get(`a_session_${projectId}`)?.value ||
          request.cookies.get(`a_session_${projectId}_legacy`)?.value
      );
      if (!hasSessionCookie) {
        return NextResponse.redirect(new URL("/admin/login", request.url));
      }
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const cspHeaderValue = buildAdminCspHeader(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-admin-pathname", pathname);
  requestHeaders.set("Content-Security-Policy", cspHeaderValue);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set("Content-Security-Policy", cspHeaderValue);
  response.headers.set("Cache-Control", "private, no-store");

  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
