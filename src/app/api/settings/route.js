import { NextResponse } from "next/server";
import { getCachedPublicSettings } from "@/lib/appwrite/cachedSettings";

export async function GET() {
  const settings = await getCachedPublicSettings();
  return NextResponse.json(
    { ok: true, settings },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
