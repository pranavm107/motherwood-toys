import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createWorkshopBatch,
  listWorkshopBatches,
} from "@/lib/appwrite/workshops";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";
    const batches = await listWorkshopBatches(id, { activeOnly });
    return NextResponse.json({ ok: true, batches }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      { ok: false, error: status >= 500 ? "Unable to load batches." : error.message },
      { status }
    );
  }
}

export async function POST(request, { params }) {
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

    const batch = await createWorkshopBatch(id, body);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, batch }, { status: 201 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      { ok: false, error: status >= 500 ? "Unable to create batch." : error.message },
      { status }
    );
  }
}

