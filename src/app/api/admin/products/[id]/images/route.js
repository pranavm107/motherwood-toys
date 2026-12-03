import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  addAdminProductImage,
  removeAdminProductImage,
  updateAdminProductImage,
} from "@/lib/appwrite/products";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function POST(request, { params }) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const { id } = await params;
    const formData = await request.formData();
    const file = formData.get("file");
    const isPrimary = formData.get("isPrimary") === "true";
    const altText = formData.get("altText");
    const displayOrder = formData.get("displayOrder");
    const width = formData.get("width");
    const height = formData.get("height");

    const image = await addAdminProductImage({
      productId: id,
      file,
      isPrimary,
      altText: typeof altText === "string" ? altText : "",
      displayOrder:
        displayOrder !== null && displayOrder !== "" ? Number(displayOrder) : 1,
      width: width !== null && width !== "" ? Number(width) : null,
      height: height !== null && height !== "" ? Number(height) : null,
    });

    revalidateTag("products", "max");
    return withRequestIdHeader(
      NextResponse.json({ ok: true, image }, { status: 201 }),
      requestId
    );
  } catch (error) {
    const isValidation =
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("5 MB") ||
      error?.message?.includes("empty") ||
      error?.message?.includes("required") ||
      error?.message?.includes("extension") ||
      error?.message?.includes("signature") ||
      error?.message?.includes("positive integer") ||
      error?.message?.includes("must be an integer");

    const status = error?.code === 404 ? 404 : isValidation ? 400 : 500;
    logger.error("admin.products.image_upload_failed", {
      service: "motherwood-api",
      operation: "POST /api/admin/products/[id]/images",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: status }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: error?.message || "Unable to upload product image." },
        { status }
      ),
      requestId
    );
  }
}

export async function PATCH(request, { params }) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const imageRowId = String(body?.imageRowId || "").trim();

    if (!imageRowId) {
      return withRequestIdHeader(
        NextResponse.json(
          { ok: false, error: "imageRowId is required." },
          { status: 400 }
        ),
        requestId
      );
    }

    const image = await updateAdminProductImage({
      productId: id,
      imageRowId,
      altText: body.altText,
      displayOrder: body.displayOrder,
      isPrimary: body.isPrimary,
      width: body.width,
      height: body.height,
    });

    revalidateTag("products", "max");
    return withRequestIdHeader(
      NextResponse.json({ ok: true, image }, { status: 200 }),
      requestId
    );
  } catch (error) {
    const isValidation =
      error?.message?.includes("positive integer") ||
      error?.message?.includes("must be an integer");
    const status =
      error?.statusCode || (error?.code === 404 ? 404 : isValidation ? 400 : 500);
    logger.error("admin.products.image_update_failed", {
      service: "motherwood-api",
      operation: "PATCH /api/admin/products/[id]/images",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: status }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        {
          ok: false,
          error:
            status >= 500
              ? "Unable to update product image."
              : error?.message || "Unable to update product image.",
        },
        { status }
      ),
      requestId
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
