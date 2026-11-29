import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteAdminProduct,
  getAdminProduct,
  updateAdminProduct,
} from "@/lib/appwrite/products";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const product = await getAdminProduct(id);
    return NextResponse.json({ ok: true, product }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      { ok: false, error: status === 404 ? "Product not found." : "Unable to load product." },
      { status }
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
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return withRequestIdHeader(
        NextResponse.json(
          { ok: false, error: "Invalid JSON request body." },
          { status: 400 }
        ),
        requestId
      );
    }

    const product = await updateAdminProduct(id, body);
    revalidateTag("products", "max");
    if (product?.slug) {
      revalidateTag(`product-${product.slug}`, "max");
    }
    return withRequestIdHeader(
      NextResponse.json({ ok: true, product }, { status: 200 }),
      requestId
    );
  } catch (error) {
    const status =
      error?.code === 404 ? 404 : !error?.code || error.code === 400 ? 400 : 500;
    logger.error("admin.products.update_failed", {
      service: "motherwood-api",
      operation: "PATCH /api/admin/products/[id]",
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
              ? "Unable to update product."
              : error?.message || "Unable to update product.",
        },
        { status }
      ),
      requestId
    );
  }
}

export async function DELETE(request, { params }) {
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
    const result = await deleteAdminProduct(id);
    revalidateTag("products", "max");
    return withRequestIdHeader(
      NextResponse.json({ ok: true, ...result }, { status: 200 }),
      requestId
    );
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    logger.error("admin.products.delete_failed", {
      service: "motherwood-api",
      operation: "DELETE /api/admin/products/[id]",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: status }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: status === 404 ? "Product not found." : "Unable to delete product." },
        { status }
      ),
      requestId
    );
  }
}

