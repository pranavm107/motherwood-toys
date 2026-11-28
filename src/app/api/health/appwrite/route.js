import { NextResponse } from "next/server";
import { checkAppwriteHealth } from "@/lib/appwrite/health";

export async function GET() {
  const result = await checkAppwriteHealth();
  return NextResponse.json(result.body, {
    status: result.status,
    headers: result.headers,
  });
}
