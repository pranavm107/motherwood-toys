import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createAdminProduct,
  listAdminProducts,
} from "@/lib/appwrite/products";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "All";
    const status = searchParams.get("status") || "All";
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 8);

    const data = await listAdminProducts({
      search,
      category,
      status,
      page,
      limit,
    });

    return withRequestIdHeader(
      NextResponse.json({ ok: true, ...data }, { status: 200 }),
      requestId
    );
  } catch (error) {
    logger.error("admin.products.list_failed", {
      service: "motherwood-api",
      operation: "GET /api/admin/products",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: 500 }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: "Unable to load products from Appwrite." },
        { status: 500 }
      ),
      requestId
    );
  }
}

export async function POST(request) {
  const requestId = getOrCreateRequestId(request);
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return withRequestIdHeader(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      requestId
    );
  }

  try {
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

    const product = await createAdminProduct(body);
    revalidateTag("products", "max");
    if (product?.slug) {
      revalidateTag(`product-${product.slug}`, "max");
    }
    return withRequestIdHeader(
      NextResponse.json({ ok: true, product }, { status: 201 }),
      requestId
    );
  } catch (error) {
    const isClientError =
      typeof error?.code === "number" && error.code >= 400 && error.code < 500;
    const isValidation =
      error?.name === "Error" && !error?.code && Boolean(error?.message);
    const status = isClientError || isValidation ? 400 : 500;

    logger.error("admin.products.create_failed", {
      service: "motherwood-api",
      operation: "POST /api/admin/products",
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
              ? "Unable to create product. Check required fields and schema."
              : error.message,
        },
        { status }
      ),
      requestId
    );
  }
}

