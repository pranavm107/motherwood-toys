import { NextResponse } from "next/server";
import { createPublicEnquiry } from "@/lib/appwrite/enquiries";
import { getTrustedClientIp } from "@/lib/requestIp";
import { checkDuplicateSubmission, enforceRateLimit } from "@/lib/rateLimit";
import { parseJsonBody } from "@/lib/requestValidation";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function POST(request) {
  const requestId = getOrCreateRequestId(request);
  try {
    const clientIp = getTrustedClientIp(request);
    const rate = await enforceRateLimit("enquiries", clientIp);

    if (!rate.allowed) {
      if (rate.unavailable) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Enquiry service is temporarily unavailable. Please reach out via WhatsApp.",
          },
          { status: 503, headers: { "Retry-After": String(rate.retryAfterSeconds || 60) } }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error:
            "Too many enquiries submitted. Please wait a few minutes and try again.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds || 60) },
        }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let payload = {};

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const referenceFile = formData.get("referenceFile") || null;

      if (
        referenceFile &&
        typeof referenceFile.arrayBuffer === "function" &&
        referenceFile.size > 0
      ) {
        const uploadRate = await enforceRateLimit("enquiry_uploads", clientIp);
        if (!uploadRate.allowed) {
          return NextResponse.json(
            {
              ok: false,
              error: uploadRate.unavailable
                ? "Upload service is temporarily unavailable."
                : "Too many file uploads. Please wait before uploading again.",
            },
            {
              status: uploadRate.unavailable ? 503 : 429,
              headers: {
                "Retry-After": String(uploadRate.retryAfterSeconds || 60),
              },
            }
          );
        }
      }

      payload = {
        customerName: formData.get("customerName"),
        phone: formData.get("phone"),
        email: formData.get("email") || "",
        enquiryType: formData.get("enquiryType") || "GENERAL",
        productId: formData.get("productId") || "",
        budget: formData.get("budget") || "",
        message: formData.get("message"),
        referenceFile,
        source: formData.get("source") || "website",
      };
    } else {
      const parsed = await parseJsonBody(request, { maxBytes: 32 * 1024 });
      if (!parsed.ok) {
        return NextResponse.json(
          { ok: false, error: parsed.error },
          { status: parsed.status }
        );
      }
      const body = parsed.data;
      payload = {
        customerName: body.customerName,
        phone: body.phone,
        email: body.email || "",
        enquiryType: body.enquiryType || "GENERAL",
        productId: body.productId || "",
        budget: body.budget || "",
        message: body.message,
        referenceFile: null,
        source: body.source || "website",
      };
    }

    const fingerprint = `${String(payload.phone || "").replace(/\D/g, "")}:${String(
      payload.enquiryType || ""
    )}:${String(payload.message || "").trim().slice(0, 80)}`;

    const dup = await checkDuplicateSubmission(fingerprint, 60);
    if (dup.unavailable) {
      return NextResponse.json(
        {
          ok: false,
          error: "Enquiry service is temporarily unavailable. Please try again shortly.",
        },
        { status: 503 }
      );
    }
    if (dup.duplicate) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "This enquiry was already submitted just now. Please wait a moment before submitting again.",
        },
        { status: 409 }
      );
    }

    const created = await createPublicEnquiry(payload);
    return withRequestIdHeader(
      NextResponse.json({ ok: true, enquiry: created }, { status: 201 }),
      requestId
    );
  } catch (error) {
    const isValidation =
      error?.message?.includes("Please enter") ||
      error?.message?.includes("characters or fewer") ||
      error?.message?.includes("Unsupported") ||
      error?.message?.includes("5 MB") ||
      error?.message?.includes("empty") ||
      error?.message?.includes("extension") ||
      error?.message?.includes("signature");

    const status = isValidation ? 400 : 500;
    logger.error("public.enquiries.submit_failed", {
      service: "motherwood-api",
      operation: "POST /api/enquiries",
      requestId,
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: status }),
    });

    return withRequestIdHeader(
      NextResponse.json(
        {
          ok: false,
          error: isValidation
            ? error.message
            : "Unable to submit your enquiry right now. Please try again or reach us on WhatsApp.",
        },
        { status }
      ),
      requestId
    );
  }
}
