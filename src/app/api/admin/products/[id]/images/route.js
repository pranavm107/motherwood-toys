import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  addAdminProductImage,
  removeAdminProductImage,
} from "@/lib/appwrite/products";

export async function POST(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const formData = await request.formData();
    const file = formData.get("file");
    const isPrimary = formData.get("isPrimary") === "true";
    const altText = formData.get("altText");
    const displayOrder = formData.get("displayOrder");

    const image = await addAdminProductImage({
      productId: id,
      file,
      isPrimary,
      altText: typeof altText === "string" ? altText : "",
      displayOrder: displayOrder !== null ? Number(displayOrder) : 1,
    });

    revalidateTag("products", "max");
    return NextResponse.json({ ok: true, image }, { status: 201 });
  } catch (error) {
    console.error("Admin product image upload error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });

    const isValidation =
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("5 MB") ||
      error?.message?.includes("empty") ||
      error?.message?.includes("required") ||
      error?.message?.includes("extension") ||
      error?.message?.includes("signature");

    const status = error?.code === 404 ? 404 : isValidation ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Unable to upload product image." },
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
    const body = await request.json().catch(() => null);
    const imageRowId = String(body?.imageRowId || "").trim();

    if (!imageRowId) {
      return NextResponse.json(
        { ok: false, error: "imageRowId is required." },
        { status: 400 }
      );
    }

    const result = await removeAdminProductImage({
      productId: id,
      imageRowId,
    });
    revalidateTag("products", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status =
      error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status === 404
            ? "Product image not found."
            : "Unable to delete product image.",
      },
      { status }
    );
  }
}

