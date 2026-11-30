import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/appwrite/adminAuth";
import {
  buildSafeMediaResponseHeaders,
  deleteMediaFile,
  getMediaFile,
  isValidStorageId,
} from "@/lib/appwrite/storage";

export async function GET(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { fileId } = await params;
    if (!isValidStorageId(fileId)) {
      return NextResponse.json(
        { ok: false, error: "Invalid file identifier." },
        { status: 400 }
      );
    }

    const { metadata, content } = await getMediaFile(fileId);

    return new NextResponse(content, {
      status: 200,
      headers: buildSafeMediaResponseHeaders(metadata?.mimeType),
    });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 400;
    return NextResponse.json(
      { ok: false, error: "Unable to retrieve media file." },
      { status }
    );
  }
}

export async function DELETE(request, { params }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { fileId } = await params;
    if (!isValidStorageId(fileId)) {
      return NextResponse.json(
        { ok: false, error: "Invalid file identifier." },
        { status: 400 }
      );
    }

    const result = await deleteMediaFile(fileId);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const status = error?.code === 404 ? 404 : 400;
    return NextResponse.json(
      { ok: false, error: "Unable to delete media file." },
      { status }
    );
  }
}

