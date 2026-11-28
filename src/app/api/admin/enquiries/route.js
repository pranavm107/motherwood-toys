import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { listAdminEnquiries } from "@/lib/appwrite/enquiries";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const enquiryType = searchParams.get("enquiryType") || "ALL";
    const status = searchParams.get("status") || "ALL";
    const sort = searchParams.get("sort") === "oldest" ? "oldest" : "newest";
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 10);
    const includeSummary = searchParams.get("includeSummary") !== "false";

    const data = await listAdminEnquiries({
      search,
      enquiryType,
      status,
      sort,
      page,
      limit,
      includeSummary,
    });

    return NextResponse.json({ ok: true, ...data }, { status: 200 });
  } catch (error) {
    console.error("Admin enquiries list error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    return NextResponse.json(
      { ok: false, error: "Unable to load enquiries." },
      { status: 500 }
    );
  }
}

