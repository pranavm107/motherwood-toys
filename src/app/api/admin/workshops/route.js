import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createAdminWorkshop,
  listAdminWorkshops,
} from "@/lib/appwrite/workshops";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "ALL";
    const category = searchParams.get("category") || "ALL";
    const timeframe = searchParams.get("timeframe") || "ALL";
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 10);

    const data = await listAdminWorkshops({
      search,
      status,
      category,
      timeframe,
      page,
      limit,
    });

    return withRequestIdHeader(
      NextResponse.json({ ok: true, ...data }, { status: 200 }),
      requestId
    );
  } catch (error) {
    logger.error("admin.workshops.list_failed", {
      service: "motherwood-api",
      operation: "GET /api/admin/workshops",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: 500 }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: "Unable to load workshops." },
        { status: 500 }
      ),
      requestId
    );
  }
}

export async function POST(request) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return withRequestIdHeader(
        NextResponse.json(
          { ok: false, error: "Invalid JSON request body." },
          { status: 400 }
        ),
        requestId
      );
    }

    const workshop = await createAdminWorkshop(body);
    revalidateTag("workshops", "max");
    return withRequestIdHeader(
      NextResponse.json({ ok: true, workshop }, { status: 201 }),
      requestId
    );
  } catch (error) {
    const rawMsg = String(error?.message || "");
    const isSchemaMismatch =
      rawMsg.includes("Unknown attribute") ||
      rawMsg.includes("Invalid document structure");
    const status = isSchemaMismatch
      ? 500
      : error?.statusCode ||
        (!error?.code || (error.code >= 400 && error.code < 500) ? 400 : 500);

    logger.error("admin.workshops.create_failed", {
      service: "motherwood-api",
      operation: "POST /api/admin/workshops",
      requestId,
      outcome: "failed",
      schemaMismatch: isSchemaMismatch,
      ...sanitizeError(error, { httpStatus: status }),
    });

    return withRequestIdHeader(
      NextResponse.json(
        {
          ok: false,
          error: isSchemaMismatch
            ? "Workshop database schema is missing required attributes. Verify the configured Appwrite database."
            : status >= 500
              ? "Unable to create workshop."
              : rawMsg || "Unable to create workshop.",
        },
        { status }
      ),
      requestId
    );
  }
}

