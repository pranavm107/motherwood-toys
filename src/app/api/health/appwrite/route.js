import { NextResponse } from "next/server";
import { checkAppwriteHealth } from "@/lib/appwrite/health";
import { logger } from "@/lib/logger";
import { getOrCreateRequestId, withRequestIdHeader } from "@/lib/requestId";

export async function GET(request) {
  const startedAt = performance.now();
  const requestId = getOrCreateRequestId(request);
  const result = await checkAppwriteHealth();

  logger.info("health.appwrite.checked", {
    service: "motherwood-api",
    operation: "GET /api/health/appwrite",
    requestId,
    httpStatus: result.status,
    durationMs: Math.round(performance.now() - startedAt),
    outcome: result.status === 200 ? "success" : "degraded",
  });

  return withRequestIdHeader(
    NextResponse.json(result.body, {
      status: result.status,
      headers: result.headers,
    }),
    requestId
  );
}
