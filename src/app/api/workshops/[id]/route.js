import { NextResponse } from "next/server";
import { getPublicWorkshopBySlug } from "@/lib/appwrite/workshops";

export async function GET(_request, { params }) {
  const { id } = await params;
  const workshop = await getPublicWorkshopBySlug(id);

  if (!workshop) {
    return NextResponse.json(
      { ok: false, error: "Workshop not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, workshop }, { status: 200 });
}

