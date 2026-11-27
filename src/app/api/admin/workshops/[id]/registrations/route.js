import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  exportRegistrationsCsv,
  getAdminWorkshop,
  listAdminWorkshopRegistrations,
} from "@/lib/appwrite/workshops";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "ALL";
    const format = searchParams.get("format") || "json";

    const [workshop, data] = await Promise.all([
      getAdminWorkshop(id),
      listAdminWorkshopRegistrations(id, { search, status }),
    ]);

    if (format === "csv") {
      const csv = exportRegistrationsCsv(data.registrations, workshop.title);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="workshop-${workshop.slug || id}-registrations.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      { ok: true, workshop, ...data },
      { status: 200 }
    );
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      { ok: false, error: status === 404 ? "Workshop not found." : "Unable to load registrations." },
      { status }
    );
  }
}

