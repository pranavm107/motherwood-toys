import { NextResponse } from "next/server";
import { appwriteConfig } from "@/lib/appwrite/config";
import { getAppwriteServer } from "@/lib/appwrite/server";

const HEALTH_CACHE_TTL_MS = 15_000;
const ERROR_CACHE_TTL_MS = 5_000;

let cachedHealth = null;

export async function GET() {
  const now = Date.now();
  if (cachedHealth && cachedHealth.expiresAt > now) {
    return NextResponse.json(cachedHealth.body, {
      status: cachedHealth.status,
      headers: {
        "Cache-Control":
          cachedHealth.status === 200
            ? "public, max-age=0, s-maxage=15"
            : "no-store",
      },
    });
  }

  try {
    const { tablesDB } = getAppwriteServer();

    await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.productsTableId,
      queries: [],
      total: false,
    });

    const body = { ok: true, status: "connected" };
    cachedHealth = {
      status: 200,
      body,
      expiresAt: now + HEALTH_CACHE_TTL_MS,
    };

    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "public, max-age=0, s-maxage=15" },
    });
  } catch (error) {
    console.error("Appwrite health check failed:", {
      code: error?.code ?? null,
      type: error?.type ?? null,
    });

    const body = { ok: false, status: "error" };
    cachedHealth = {
      status: 503,
      body,
      expiresAt: now + ERROR_CACHE_TTL_MS,
    };

    return NextResponse.json(body, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
