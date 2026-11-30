import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { listMediaFiles, uploadMediaFile } from "@/lib/appwrite/storage";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category") || undefined;
    const limit = searchParams.get("limit") || 25;
    const cursor = searchParams.get("cursor") || undefined;

    const result = await listMediaFiles({ category, limit, cursor });
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const isValidationError =
      error?.statusCode === 400 ||
      error?.message?.includes("Invalid") ||
      error?.message?.includes("category");
    return NextResponse.json(
      {
        ok: false,
        error: isValidationError
          ? error.message
          : "Unable to list media files.",
      },
      { status: isValidationError ? 400 : 500 }
    );
  }
}

export async function POST(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const category = String(formData.get("category") || "").trim();
    const customName = formData.get("name");

    const uploaded = await uploadMediaFile({
      file,
      category,
      customName: typeof customName === "string" ? customName : undefined,
    });

    return NextResponse.json({ ok: true, file: uploaded }, { status: 201 });
  } catch (error) {
    const isValidationError =
      error.message?.includes("Invalid") ||
      error.message?.includes("Unsupported") ||
      error.message?.includes("5 MB") ||
      error.message?.includes("empty") ||
      error.message?.includes("required") ||
      error.message?.includes("extension");

    return NextResponse.json(
      {
        ok: false,
        error: isValidationError ? error.message : "Upload failed.",
      },
      { status: isValidationError ? 400 : 500 }
    );
  }
}

