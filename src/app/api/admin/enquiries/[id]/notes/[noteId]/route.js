import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteEnquiryNote,
  updateEnquiryNote,
} from "@/lib/appwrite/enquiryNotes";

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, noteId } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const note = await updateEnquiryNote(id, noteId, body.note);
    return NextResponse.json({ ok: true, note }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500 ? "Unable to update internal note." : error.message,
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
    const { id, noteId } = await params;
    const result = await deleteEnquiryNote(id, noteId);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500 ? "Unable to delete internal note." : error.message,
      },
      { status }
    );
  }
}

