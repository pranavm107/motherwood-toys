import { NextResponse } from "next/server";
import { listPublicWorkshops } from "@/lib/appwrite/workshops";

export async function GET() {
  const workshops = await listPublicWorkshops();
  return NextResponse.json({ ok: true, workshops }, { status: 200 });
}

