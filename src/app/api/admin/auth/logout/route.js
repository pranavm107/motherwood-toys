import { NextResponse } from "next/server";
import { handleAdminLogout } from "@/lib/appwrite/adminLogout";

export async function POST(request) {
  const result = await handleAdminLogout(request);
  const response = NextResponse.json(result.body, { status: result.status });

  for (const cookie of result.clearCookies || []) {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }

  return response;
}
