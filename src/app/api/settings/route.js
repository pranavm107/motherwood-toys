import { NextResponse } from "next/server";
import { getPublicSettings } from "@/lib/appwrite/settings";

export async function GET() {
  const settings = await getPublicSettings();
  return NextResponse.json({ ok: true, settings }, { status: 200 });
}

