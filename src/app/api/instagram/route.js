import { NextResponse } from "next/server";
import { listPublicInstagramPosts } from "@/lib/appwrite/instagram";

export async function GET() {
  const posts = await listPublicInstagramPosts();
  return NextResponse.json({ ok: true, posts }, { status: 200 });
}

