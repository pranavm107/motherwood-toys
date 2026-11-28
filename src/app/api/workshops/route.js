import { NextResponse } from "next/server";
import { getCachedPublicWorkshops } from "@/lib/appwrite/cachedPublic";

export async function GET() {
  try {
    const workshops = await getCachedPublicWorkshops();
    return NextResponse.json(
      { ok: true, workshops },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { ok: true, workshops: [] },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
