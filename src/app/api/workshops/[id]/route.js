import { NextResponse } from "next/server";
import { getCachedPublicWorkshopBySlug } from "@/lib/appwrite/cachedPublic";
import { logger, sanitizeError } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request, { params }) {
  const startedAt = performance.now();
  const requestId = getOrCreateRequestId(request);
  try {
    const { id } = await params;
    const workshop = await getCachedPublicWorkshopBySlug(id);

    if (!workshop) {
      logger.info("public.workshop.not_found", {
        service: "motherwood-api",
        operation: "GET /api/workshops/[id]",
        requestId,
        httpStatus: 404,
        durationMs: Math.round(performance.now() - startedAt),
        outcome: "not_found",
      });
      return withRequestIdHeader(
        NextResponse.json(
          { ok: false, error: "Workshop not found." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        ),
        requestId
      );
    }

    logger.info("public.workshop.read", {
      service: "motherwood-api",
      operation: "GET /api/workshops/[id]",
      requestId,
      httpStatus: 200,
      durationMs: Math.round(performance.now() - startedAt),
      outcome: "success",
    });

    return withRequestIdHeader(
      NextResponse.json(
        { ok: true, workshop },
        {
          status: 200,
          headers: {
            "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
          },
        }
      ),
      requestId
    );
  } catch (error) {
    logger.error("public.workshop.read_failed", {
      service: "motherwood-api",
      operation: "GET /api/workshops/[id]",
      requestId,
      durationMs: Math.round(performance.now() - startedAt),
      outcome: "failed",
      ...sanitizeError(error, { httpStatus: 503 }),
    });
    return withRequestIdHeader(
      NextResponse.json(
        { ok: false, error: "Unable to load workshop." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      ),
      requestId
    );
  }
}

