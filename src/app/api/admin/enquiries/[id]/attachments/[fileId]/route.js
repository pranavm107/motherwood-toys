import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { getAdminEnquiry } from "@/lib/appwrite/enquiries";
import { getMediaFile, isPrivateReferenceFileId } from "@/lib/appwrite/storage";

const VALID_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, fileId } = await params;
    if (!VALID_ID_REGEX.test(id || "") || !VALID_ID_REGEX.test(fileId || "")) {
      return NextResponse.json(
        { ok: false, error: "Invalid identifier." },
        { status: 400 }
      );
    }

    if (!isPrivateReferenceFileId(fileId)) {
      return NextResponse.json(
        { ok: false, error: "Invalid reference attachment." },
        { status: 400 }
      );
    }

    // Verify this file actually belongs to the requested enquiry record
    const enquiry = await getAdminEnquiry(id);
    if (!enquiry || enquiry.referenceFileId !== fileId) {
      return NextResponse.json(
        { ok: false, error: "Attachment not found for this enquiry." },
        { status: 404 }
      );
    }

    const { metadata, content } = await getMediaFile(fileId);
    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": metadata.mimeType || "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 500;
    return NextResponse.json(
      {
        ok: false,
        error:
          status === 404
            ? "Reference attachment not found or has been deleted."
            : "Unable to load attachment.",
      },
      { status }
    );
  }
}

