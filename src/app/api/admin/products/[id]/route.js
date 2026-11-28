import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteAdminProduct,
  getAdminProduct,
  updateAdminProduct,
} from "@/lib/appwrite/products";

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
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const product = await updateAdminProduct(id, body);
    revalidateTag("products", "max");
    if (product?.slug) {
      revalidateTag(`product-${product.slug}`, "max");
    }
    return NextResponse.json({ ok: true, product }, { status: 200 });
  } catch (error) {
    console.error("Admin product update error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    const status =
      error?.code === 404 ? 404 : !error?.code || error.code === 400 ? 400 : 500;
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500
            ? "Unable to update product."
            : error?.message || "Unable to update product.",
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
    const result = await deleteAdminProduct(id);
    revalidateTag("products", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error("Admin product delete error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      { ok: false, error: status === 404 ? "Product not found." : "Unable to delete product." },
      { status }
    );
  }
}

