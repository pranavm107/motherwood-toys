import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  addAdminWorkshopImage,
  listWorkshopImages,
  removeAdminWorkshopImage,
  updateAdminWorkshopImage,
} from "@/lib/appwrite/workshops";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const images = await listWorkshopImages(id);
    return NextResponse.json({ ok: true, images }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      { ok: false, error: status >= 500 ? "Unable to load workshop images." : error.message },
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
    const formData = await request.formData();
    const file = formData.get("file");
    const imageType = String(formData.get("imageType") || "gallery");
    const isPrimary = formData.get("isPrimary") === "true";
    const altText = formData.get("altText");
    const displayOrder = formData.get("displayOrder");

    const image = await addAdminWorkshopImage({
      workshopId: id,
      file,
      imageType,
      isPrimary,
      altText: typeof altText === "string" ? altText : "",
      displayOrder: displayOrder !== null ? Number(displayOrder) : 0,
    });

    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, image }, { status: 201 });
  } catch (error) {
    const isValidation =
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("5 MB") ||
      error?.message?.includes("empty") ||
      error?.message?.includes("required") ||
      error?.message?.includes("extension") ||
      error?.message?.includes("signature");

    const status =
      error?.statusCode || (error?.code === 404 ? 404 : isValidation ? 400 : 500);
    return NextResponse.json(
      {
        ok: false,
        error: status >= 500 ? "Unable to upload workshop image." : error.message,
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
    const imageRowId = String(body?.imageRowId || "").trim();
    if (!imageRowId) {
      return NextResponse.json(
        { ok: false, error: "imageRowId is required." },
        { status: 400 }
      );
    }

    const image = await updateAdminWorkshopImage({
      workshopId: id,
      imageRowId,
      altText: body.altText,
      displayOrder: body.displayOrder,
      isPrimary: body.isPrimary,
    });
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, image }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error: status >= 500 ? "Unable to update workshop image." : error.message,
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
    const body = await request.json().catch(() => null);
    const imageRowId = String(body?.imageRowId || "").trim();
    if (!imageRowId) {
      return NextResponse.json(
        { ok: false, error: "imageRowId is required." },
        { status: 400 }
      );
    }

    const result = await removeAdminWorkshopImage({
      workshopId: id,
      imageRowId,
    });
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error:
          status === 404
            ? "Workshop image not found."
            : status >= 500
              ? "Unable to remove workshop image."
              : error.message,
      },
      { status }
    );
  }
}

