import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteWorkshopBatch,
  updateWorkshopBatch,
} from "@/lib/appwrite/workshops";

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, batchId } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const batch = await updateWorkshopBatch(id, batchId, body);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, batch }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      { ok: false, error: status >= 500 ? "Unable to update batch." : error.message },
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
    const { id, batchId } = await params;
    const result = await deleteWorkshopBatch(id, batchId);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      { ok: false, error: status >= 500 ? "Unable to delete batch." : error.message },
      { status }
    );
  }
}

