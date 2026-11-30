import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteAdminWorkshop,
  getAdminWorkshop,
  updateAdminWorkshop,
} from "@/lib/appwrite/workshops";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const workshop = await getAdminWorkshop(id);
    return NextResponse.json({ ok: true, workshop }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      { ok: false, error: status === 404 ? "Workshop not found." : "Unable to load workshop." },
      { status }
    );
  }
}

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const workshop = await updateAdminWorkshop(id, body);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, workshop }, { status: 200 });
  } catch (error) {
    const rawMsg = String(error?.message || "");
    const isSchemaMismatch =
      rawMsg.includes("Unknown attribute") ||
      rawMsg.includes("Invalid document structure");
    const status = isSchemaMismatch
      ? 500
      : error?.statusCode ||
        (error?.code === 404 ? 404 : !error?.code || error.code === 400 ? 400 : 500);

    logger.error("admin.workshops.update_failed", {
      service: "motherwood-api",
      operation: "PATCH /api/admin/workshops/[id]",
      requestId: getOrCreateRequestId(request),
      outcome: "failed",
      schemaMismatch: isSchemaMismatch,
      ...sanitizeError(error, { httpStatus: status }),
    });

    return NextResponse.json(
      {
        ok: false,
        error: isSchemaMismatch
          ? "Workshop database schema is missing required attributes. Verify the configured Appwrite database."
          : status >= 500
            ? "Unable to update workshop."
            : rawMsg || "Unable to update workshop.",
      },
      { status }
    );
  }
}

export async function DELETE(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const result = await deleteAdminWorkshop(id);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      { ok: false, error: status === 404 ? "Workshop not found." : "Unable to delete workshop." },
      { status }
    );
  }
}

