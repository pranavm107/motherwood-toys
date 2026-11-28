import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createAdminInstagramPost,
  listAdminInstagramPosts,
} from "@/lib/appwrite/instagram";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const contentType = searchParams.get("contentType") || "ALL";
    const status = searchParams.get("status") || "ALL";
    const sort = searchParams.get("sort") === "newest" ? "newest" : "displayOrder";
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 12);

    const data = await listAdminInstagramPosts({
      search,
      contentType,
      status,
      sort,
      page,
      limit,
    });

    return NextResponse.json({ ok: true, ...data }, { status: 200 });
  } catch (error) {
    console.error("Admin Instagram list error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    return NextResponse.json(
      { ok: false, error: "Unable to load Instagram posts." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const post = await createAdminInstagramPost(body);
    revalidateTag("instagram", "max");
    return NextResponse.json({ ok: true, post }, { status: 201 });
  } catch (error) {
    const isClient = !error?.code || (error.code >= 400 && error.code < 500);
    const status = isClient ? 400 : 500;
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500
            ? "Unable to create Instagram post."
            : error?.message || "Unable to create Instagram post.",
      },
      { status }
    );
  }
}

