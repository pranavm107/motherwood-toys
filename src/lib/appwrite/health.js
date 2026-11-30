import { Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";
import {
  APPWRITE_READ_TIMEOUTS,
  isAppwriteReadTimeoutError,
  logAppwriteReadEvent,
  withReadTimeout,
} from "./readTimeout.js";
import { logger, sanitizeError } from "../logger.js";

const HEALTH_CACHE_TTL_MS = 15_000;
const ERROR_CACHE_TTL_MS = 5_000;

let cachedHealth = null;

export function resetHealthCacheForTests() {
  cachedHealth = null;
}

export async function checkAppwriteHealth({
  tablesDBOverride = null,
  timeoutMs = APPWRITE_READ_TIMEOUTS.healthCheck,
} = {}) {
  const now = Date.now();
  if (cachedHealth && cachedHealth.expiresAt > now) {
    return {
      status: cachedHealth.status,
      body: cachedHealth.body,
      headers: {
        "Cache-Control":
          cachedHealth.status === 200
            ? "public, max-age=0, s-maxage=15"
            : "no-store",
      },
    };
  }

  try {
    const tablesDB = tablesDBOverride || getAppwriteServer().tablesDB;

    await withReadTimeout(
      () =>
        tablesDB.listRows({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.productsTableId,
          queries: [Query.limit(1)],
          total: false,
        }),
      { timeoutMs, operation: "health.appwrite.listRows" }
    );

    const body = { ok: true, status: "connected" };
    cachedHealth = {
      status: 200,
      body,
      expiresAt: now + HEALTH_CACHE_TTL_MS,
    };

    return {
      status: 200,
      body,
      headers: { "Cache-Control": "public, max-age=0, s-maxage=15" },
    };
  } catch (error) {
    if (isAppwriteReadTimeoutError(error)) {
      logAppwriteReadEvent({
        operation: "health.appwrite",
        outcome: "timeout",
        category: "timeout",
        error,
      });
    } else {
      logger.error("health.appwrite.failed", {
        service: "appwrite",
        operation: "health.appwrite",
        outcome: "failed",
        ...sanitizeError(error, { fallbackCategory: "upstream_unavailable", httpStatus: 503 }),
      });
    }

    const body = { ok: false, status: "error" };
    cachedHealth = {
      status: 503,
      body,
      expiresAt: now + ERROR_CACHE_TTL_MS,
    };

    return {
      status: 503,
      body,
      headers: { "Cache-Control": "no-store" },
    };
  }
}
