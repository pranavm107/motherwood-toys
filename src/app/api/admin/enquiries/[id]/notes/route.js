import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createEnquiryNote,
  listEnquiryNotes,
} from "@/lib/appwrite/enquiryNotes";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const result = await listEnquiryNotes(id);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500 ? "Unable to load internal notes." : error.message,
      },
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
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    // Never trust client-supplied authorId or authorName; always use auth.user
    const note = await createEnquiryNote(id, auth.user, body.note);
    return NextResponse.json({ ok: true, note }, { status: 201 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500 ? "Unable to save internal note." : error.message,
      },
      { status }
    );
  }
}

