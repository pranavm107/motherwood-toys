import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteAdminInstagramPost,
  getAdminInstagramPost,
  updateAdminInstagramPost,
} from "@/lib/appwrite/instagram";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const post = await getAdminInstagramPost(id);
    return NextResponse.json({ ok: true, post }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      {
        ok: false,
        error: status === 404 ? "Instagram post not found." : "Unable to load post.",
      },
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
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const post = await updateAdminInstagramPost(id, body);
    revalidateTag("instagram", "max");
    return NextResponse.json({ ok: true, post }, { status: 200 });
  } catch (error) {
    const status =
      error?.code === 404 ? 404 : !error?.code || error.code === 400 ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Unable to update Instagram post." },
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
    const result = await deleteAdminInstagramPost(id);
    revalidateTag("instagram", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      {
        ok: false,
        error: status === 404 ? "Instagram post not found." : "Unable to delete post.",
      },
      { status }
    );
  }
}

