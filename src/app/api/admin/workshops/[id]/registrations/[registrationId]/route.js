import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { updateAdminRegistrationStatus } from "@/lib/appwrite/workshops";

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, registrationId } = await params;
    const body = await request.json().catch(() => null);
    const status = typeof body?.status === "string" ? body.status.trim() : "";

    const registration = await updateAdminRegistrationStatus(
      id,
      registrationId,
      status
    );

    revalidateTag("workshops", "max");
    return NextResponse.json({ ok: true, registration }, { status: 200 });
  } catch (error) {
    const status =
      error?.statusCode ||
      (error?.code === 404
        ? 404
        : error?.message?.includes("Invalid registration status")
          ? 400
          : 500);

    return NextResponse.json(
      { ok: false, error: error?.message || "Unable to update registration." },
      { status }
    );
  }
}

