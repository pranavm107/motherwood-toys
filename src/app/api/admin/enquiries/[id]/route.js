import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  getAdminEnquiry,
  updateAdminEnquiryStatus,
} from "@/lib/appwrite/enquiries";

const VALID_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    if (!VALID_ID_REGEX.test(id || "")) {
      return NextResponse.json(
        { ok: false, error: "Invalid enquiry ID." },
        { status: 400 }
      );
    }

    const enquiry = await getAdminEnquiry(id);
    return NextResponse.json({ ok: true, enquiry }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      {
        ok: false,
        error: status === 404 ? "Enquiry not found." : "Unable to load enquiry.",
      },
      { status }
    );
  }
}

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    if (!VALID_ID_REGEX.test(id || "")) {
      return NextResponse.json(
        { ok: false, error: "Invalid enquiry ID." },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const status = typeof body?.status === "string" ? body.status.trim() : "";
    if (!status) {
      return NextResponse.json(
        { ok: false, error: "Status is required." },
        { status: 400 }
      );
    }

    const enquiry = await updateAdminEnquiryStatus(id, status);
    return NextResponse.json({ ok: true, enquiry }, { status: 200 });
  } catch (error) {
    const isValidation = error?.message?.includes("Invalid status");
    const status =
      error?.code === 404 ? 404 : isValidation ? 400 : 500;
    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500
            ? "Unable to update enquiry status."
            : error?.message || "Unable to update enquiry status.",
      },
      { status }
    );
  }
}

