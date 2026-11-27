import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { getDashboardOverview } from "@/lib/appwrite/products";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const overview = await getDashboardOverview();
    return NextResponse.json({ ok: true, ...overview }, { status: 200 });
  } catch (error) {
    console.error("Admin overview error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    return NextResponse.json(
      { ok: false, error: "Unable to load dashboard overview." },
      { status: 500 }
    );
  }
}

