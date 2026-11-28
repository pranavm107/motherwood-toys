import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { uploadWorkshopCoverImage } from "@/lib/appwrite/workshops";

export async function POST(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const formData = await request.formData();
    const file = formData.get("file");

    const workshop = await uploadWorkshopCoverImage(id, file);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, workshop }, { status: 200 });
  } catch (error) {
    const isValidation =
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("5 MB") ||
      error?.message?.includes("empty") ||
      error?.message?.includes("required") ||
      error?.message?.includes("extension") ||
      error?.message?.includes("signature");

    const status = error?.code === 404 ? 404 : isValidation ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Unable to upload cover image." },
      { status }
    );
  }
}

