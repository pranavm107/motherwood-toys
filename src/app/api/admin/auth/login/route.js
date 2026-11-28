import { NextResponse } from "next/server";
import { handleAdminLogin } from "@/lib/appwrite/adminLogin";

export async function POST(request) {
  const result = await handleAdminLogin(request);
  const response = NextResponse.json(result.body, {
    status: result.status,
    ...(result.headers ? { headers: result.headers } : {}),
  });

  if (result.cookie) {
    response.cookies.set(
      result.cookie.name,
      result.cookie.value,
      result.cookie.options
    );
  }

  return response;
}
