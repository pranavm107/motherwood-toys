import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { listAdminEnquiries } from "@/lib/appwrite/enquiries";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request) {
  const startedAt = performance.now();
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    logger.warn("admin.enquiries.auth_rejected", {
      service: "motherwood-api",
      operation: "GET /api/admin/enquiries",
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
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const enquiryType = searchParams.get("enquiryType") || "ALL";
    const status = searchParams.get("status") || "ALL";
    const sort = searchParams.get("sort") === "oldest" ? "oldest" : "newest";
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 10);
    const includeSummary = searchParams.get("includeSummary") !== "false";

    const data = await listAdminEnquiries({
      search,
      enquiryType,
      status,
      sort,
      page,
      limit,
      includeSummary,
    });

    return withRequestIdHeader(
      NextResponse.json({ ok: true, ...data }, { status: 200 }),
      requestId
    );
  } catch (error) {
    logger.error("admin.enquiries.list_failed", {
      service: "motherwood-api",
      operation: "GET /api/admin/enquiries",
      requestId,
      outcome: "failed",
      durationMs: Math.round(performance.now() - startedAt),
      ...sanitizeError(error, { httpStatus: 500 }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: "Unable to load enquiries." },
        { status: 500 }
      ),
      requestId
    );
  }
}

