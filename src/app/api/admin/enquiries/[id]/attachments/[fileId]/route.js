import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import { getAdminEnquiry } from "@/lib/appwrite/enquiries";
import {
  buildSafeMediaResponseHeaders,
  getMediaFile,
  isPrivateReferenceFileId,
  isValidStorageId,
} from "@/lib/appwrite/storage";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { id, fileId } = await params;
    if (!isValidStorageId(id) || !isValidStorageId(fileId)) {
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
      headers: buildSafeMediaResponseHeaders(metadata?.mimeType),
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

