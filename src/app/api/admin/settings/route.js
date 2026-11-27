import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  getAllSettings,
  upsertAdminSettings,
} from "@/lib/appwrite/settings";

export async function GET(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const settings = await getAllSettings();
    return NextResponse.json({ ok: true, settings }, { status: 200 });
  } catch (error) {
    console.error("Admin settings read error:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });
    return NextResponse.json(
      { ok: false, error: "Unable to load website settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json().catch(() => null);
    const updates =
      body && typeof body.settings === "object" ? body.settings : body;

    const settings = await upsertAdminSettings(updates);
    revalidateTag("site-settings", "max");

    return NextResponse.json({ ok: true, settings }, { status: 200 });
  } catch (error) {
    const isValidation =
      error?.message?.includes("required") ||
      error?.message?.includes("valid") ||
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("characters") ||
      error?.message?.includes("HTTPS") ||
      error?.message?.includes("JSON") ||
      error?.message?.includes("No settings") ||
      error?.message?.includes("object");

    return NextResponse.json(
      {
        ok: false,
        error: isValidation
          ? error.message
          : "Unable to save website settings.",
      },
      { status: isValidation ? 400 : 500 }
    );
  }
}

