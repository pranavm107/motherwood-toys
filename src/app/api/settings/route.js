import { NextResponse } from "next/server";
import { getCachedPublicSettings } from "@/lib/appwrite/cachedSettings";
import { getDefaultPublicSettings } from "@/lib/appwrite/settings";

export async function GET() {
  try {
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
  } catch {
    return NextResponse.json(
      { ok: true, settings: getDefaultPublicSettings() },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
