import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { getDashboardOverview } from "@/lib/appwrite/products";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request) {
  const startedAt = performance.now();
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    logger.warn("admin.overview.auth_rejected", {
      service: "motherwood-api",
      operation: "GET /api/admin/overview",
      requestId,
      outcome: "rejected",
      httpStatus: auth.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const overview = await getDashboardOverview();
    return withRequestIdHeader(
      NextResponse.json({ ok: true, ...overview }, { status: 200 }),
      requestId
    );
  } catch (error) {
    logger.error("admin.overview.read_failed", {
      service: "motherwood-api",
      operation: "GET /api/admin/overview",
      requestId,
      outcome: "failed",
      durationMs: Math.round(performance.now() - startedAt),
      ...sanitizeError(error, { httpStatus: 500 }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: "Unable to load dashboard overview." },
        { status: 500 }
      ),
      requestId
    );
  }
}

