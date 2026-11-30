import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createPublicWorkshopRegistration } from "@/lib/appwrite/workshops";
import { getTrustedClientIp } from "@/lib/requestIp";
import { checkDuplicateSubmission, enforceRateLimit } from "@/lib/rateLimit";
import { parseJsonBody } from "@/lib/requestValidation";

const VALID_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    if (!VALID_ID_REGEX.test(id || "")) {
      return NextResponse.json(
        { ok: false, error: "Invalid workshop ID." },
        { status: 400 }
      );
    }

    const clientIp = getTrustedClientIp(request);
    const rate = await enforceRateLimit("workshop_registrations", clientIp);

    if (!rate.allowed) {
      if (rate.unavailable) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Registration service is temporarily unavailable. Please try again shortly.",
          },
          {
            status: 503,
            headers: { "Retry-After": String(rate.retryAfterSeconds || 60) },
          }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error: "Too many registration attempts. Please wait a few minutes.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds || 60) },
        }
      );
    }

    const parsed = await parseJsonBody(request, { maxBytes: 16 * 1024 });
    if (!parsed.ok) {
      return NextResponse.json(
        { ok: false, error: parsed.error },
        { status: parsed.status }
      );
    }
    const body = parsed.data;

    const idempotencyKey =
      request.headers.get("idempotency-key") || body.idempotencyKey || "";

    const batchScope = body.batchId ? `:${String(body.batchId).trim()}` : "";
    const fingerprint = idempotencyKey
      ? `${id}${batchScope}:idem:${idempotencyKey}`
      : `${id}${batchScope}:${String(body.phone || "").replace(/\D/g, "")}:${String(
          body.customerName || ""
        )
          .trim()
          .toLowerCase()}`;
    const dup = await checkDuplicateSubmission(fingerprint, 60);
    if (dup.unavailable) {
      return NextResponse.json(
        {
          ok: false,
          error: "Registration service is temporarily unavailable.",
        },
        { status: 503 }
      );
    }
    if (dup.duplicate && !idempotencyKey) {
      return NextResponse.json(
        {
          ok: false,
          error: "A registration for this phone number was just submitted.",
        },
        { status: 409 }
      );
    }

    const registration = await createPublicWorkshopRegistration({
      workshopId: id,
      batchId: body.batchId || null,
      pricingOptionId: body.pricingOptionId || null,
      quantity: body.quantity ?? 1,
      children: body.children ?? null,
      childName: body.childName || "",
      childAge: body.childAge ?? null,
      customerName: body.customerName,
      phone: body.phone,
      email: body.email || "",
      numberOfParticipants: body.numberOfParticipants ?? 1,
      message: body.message || "",
      idempotencyKey,
    });

    revalidateTag("workshops", "max");
    return NextResponse.json(
      { ok: true, registration },
      { status: registration?.idempotentReplay ? 200 : 201 }
    );
  } catch (error) {
    const status =
      error?.statusCode ||
      (error?.code === 404
        ? 404
        : error?.message?.includes("Please enter") ||
            error?.message?.includes("participants")
          ? 400
          : 500);

    return NextResponse.json(
      {
        ok: false,
        error:
          status >= 500
            ? "Unable to complete workshop registration right now."
            : error.message,
      },
      { status }
    );
  }
}
