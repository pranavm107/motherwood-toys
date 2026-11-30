import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  deleteWorkshopPricingOption,
  updateWorkshopPricingOption,
} from "@/lib/appwrite/workshops";

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, pricingId } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const pricingOption = await updateWorkshopPricingOption(id, pricingId, body);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, pricingOption }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error: status >= 500 ? "Unable to update pricing option." : error.message,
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
    const { id, pricingId } = await params;
    const result = await deleteWorkshopPricingOption(id, pricingId);
    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.statusCode || (error?.code === 404 ? 404 : 500);
    return NextResponse.json(
      {
        ok: false,
        error: status >= 500 ? "Unable to delete pricing option." : error.message,
      },
      { status }
    );
  }
}

