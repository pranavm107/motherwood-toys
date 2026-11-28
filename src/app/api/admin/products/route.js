import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  createAdminProduct,
  listAdminProducts,
} from "@/lib/appwrite/products";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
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

    return NextResponse.json({ ok: true, ...data }, { status: 200 });
  } catch (error) {
    console.error("Admin products list error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    return NextResponse.json(
      { ok: false, error: "Unable to load products from Appwrite." },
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

    const product = await createAdminProduct(body);
    revalidateTag("products", "max");
    if (product?.slug) {
      revalidateTag(`product-${product.slug}`, "max");
    }
    return NextResponse.json({ ok: true, product }, { status: 201 });
  } catch (error) {
    console.error("Admin product create error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });

    const isClientError =
      typeof error?.code === "number" && error.code >= 400 && error.code < 500;
    const isValidation =
      error?.name === "Error" && !error?.code && Boolean(error?.message);
    const status = isClientError || isValidation ? 400 : 500;

    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500
            ? "Unable to create product. Check required fields and schema."
            : error.message,
      },
      { status }
    );
  }
}

