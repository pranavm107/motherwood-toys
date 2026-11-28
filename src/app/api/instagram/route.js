import { NextResponse } from "next/server";
import { getCachedPublicInstagramPosts } from "@/lib/appwrite/cachedPublic";

export async function GET() {
  try {
    const posts = await getCachedPublicInstagramPosts();
    return NextResponse.json(
      { ok: true, posts },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { ok: true, posts: [] },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
