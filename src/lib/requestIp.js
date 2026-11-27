import { isIP } from "node:net";

const FALLBACK_IP_BUCKET = "fallback-untrusted-ip";

function normalizeValidIp(raw) {
  if (typeof raw !== "string") return "";
  let candidate = raw.trim();
  if (!candidate) return "";

  // Handle IPv4 with port (e.g. 1.2.3.4:1234)
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.split(":")[0];
  }
  // Handle bracketed IPv6 (e.g. [::1]:1234)
  if (candidate.startsWith("[") && candidate.includes("]")) {
    candidate = candidate.slice(1, candidate.indexOf("]"));
  }

  return isIP(candidate) ? candidate : "";
}

/**
 * Extracts the trusted client IP for rate limiting.
 *
 * Trusted-proxy assumptions:
 * - On Vercel, `x-vercel-forwarded-for` is set and overwritten by Vercel's edge
 *   network, so clients cannot spoof it.
 * - `cf-connecting-ip` / `x-real-ip` are checked only when valid IP addresses.
 * - `x-forwarded-for` is NEVER trusted from the leftmost client-supplied entry;
 *   it is only consulted (rightmost entry) when `TRUST_PROXY_FORWARDED_FOR=true`.
 * - Missing or malformed values return a shared fallback bucket rather than
 *   disabling rate limiting.
 */
export function getTrustedClientIp(request) {
  if (!request) return FALLBACK_IP_BUCKET;

  const vercelForwarded = request.headers?.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = normalizeValidIp(vercelForwarded.split(",")[0]);
    if (first) return first;
  }

  const cfIp = normalizeValidIp(request.headers?.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = normalizeValidIp(request.headers?.get("x-real-ip"));
  if (realIp) return realIp;

  const platformIp = normalizeValidIp(request.ip);
  if (platformIp) return platformIp;

  if (process.env.TRUST_PROXY_FORWARDED_FOR === "true") {
    const xff = request.headers?.get("x-forwarded-for");
    if (xff) {
      const parts = xff.split(",");
      const rightmost = normalizeValidIp(parts[parts.length - 1]);
      if (rightmost) return rightmost;
    }
  }

  return FALLBACK_IP_BUCKET;
}

