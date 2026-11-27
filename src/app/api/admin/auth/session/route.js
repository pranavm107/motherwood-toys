import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";

export async function GET(request) {
  const auth = await requireAdmin(request);

  if (!auth.ok) {
    return NextResponse.json(
      {
        ok: false,
        authenticated: auth.status === 403,
        isAdmin: false,
        error: auth.error,
      },
      { status: auth.status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      authenticated: true,
      isAdmin: true,
      user: auth.user,
    },
    { status: 200 }
  );
}

