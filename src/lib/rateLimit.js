import crypto from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { logger, sanitizeError } from "./logger.js";

/**
 * Central, configurable rate-limit policies for MotherWood Toys.
 */
export const RATE_LIMIT_POLICIES = {
  enquiries: {
    limit: 5,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mw:rl:enquiries",
  },
  enquiry_uploads: {
    limit: 5,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mw:rl:enquiry_uploads",
  },
  workshop_registrations: {
    limit: 5,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mw:rl:workshop_reg",
  },
  admin_login: {
    limit: 5,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mw:rl:admin_login",
  },
};

const devRateStore = new Map();
const devDedupeStore = new Map();
let loggedDevFallback = false;
let cachedRedisClient = null;
const cachedLimiters = new Map();

export function hashIdentifier(value) {
  return crypto
    .createHash("sha256")
    .update(String(value || ""))
    .digest("hex")
    .slice(0, 32);
}

function isProductionEnv() {
  return process.env.NODE_ENV === "production";
}

function hasUpstashConfig() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

function getRedisClient() {
  if (!hasUpstashConfig()) return null;
  if (!cachedRedisClient) {
    cachedRedisClient = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return cachedRedisClient;
}

function getRatelimiter(policyName, redisClient) {
  const policy = RATE_LIMIT_POLICIES[policyName];
  if (!policy) {
    throw new Error(`Unknown rate limit policy: ${policyName}`);
  }
  if (!cachedLimiters.has(policyName)) {
    cachedLimiters.set(
      policyName,
      new Ratelimit({
        redis: redisClient,
        limiter: Ratelimit.slidingWindow(policy.limit, policy.window),
        prefix: policy.prefix,
        analytics: false,
      })
    );
  }
  return cachedLimiters.get(policyName);
}

function devInMemoryRateLimit(policyName, hashedKey) {
  const policy = RATE_LIMIT_POLICIES[policyName];
  const now = Date.now();
  const key = `${policyName}:${hashedKey}`;

  if (devRateStore.size > 500) {
    for (const [k, v] of devRateStore.entries()) {
      if (v.expiresAt <= now) devRateStore.delete(k);
    }
  }

  const existing = devRateStore.get(key);
  if (!existing || existing.expiresAt <= now) {
    devRateStore.set(key, { count: 1, expiresAt: now + policy.windowMs });
    return { allowed: true, remaining: policy.limit - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= policy.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, policy.limit - existing.count),
    retryAfterSeconds: 0,
  };
}

/**
 * Enforces a distributed Upstash Redis sliding-window rate limit.
 * - Identifiers are SHA-256 hashed so no plaintext PII is stored in Redis.
 * - In production, missing Redis config or Redis errors fail CLOSED (unavailable: true).
 * - Outside production, missing Redis config uses an isolated local dev fallback.
 */
export async function enforceRateLimit(
  policyName,
  identifier,
  { redisOverride = null, limiterOverride = null } = {}
) {
  if (!Object.hasOwn(RATE_LIMIT_POLICIES, policyName)) {
    throw new Error(`Unknown rate limit policy: ${policyName}`);
  }

  const hashedKey = hashIdentifier(identifier);
  const redisClient = redisOverride || getRedisClient();

  if (!redisClient && !limiterOverride) {
    if (isProductionEnv()) {
      logger.error("rate_limit.unavailable", {
        service: "upstash-redis",
        operation: "enforceRateLimit",
        policy: policyName,
        outcome: "fail_closed",
        errorCategory: "missing_configuration",
        httpStatus: 503,
      });
      return {
        allowed: false,
        unavailable: true,
        retryAfterSeconds: 60,
      };
    }

    if (!loggedDevFallback) {
      loggedDevFallback = true;
      logger.warn("rate_limit.dev_fallback", {
        service: "upstash-redis",
        operation: "enforceRateLimit",
        policy: policyName,
        outcome: "dev_in_memory",
      });
    }
    return devInMemoryRateLimit(policyName, hashedKey);
  }

  try {
    const limiter = limiterOverride || getRatelimiter(policyName, redisClient);
    const result = await limiter.limit(hashedKey);

    const retryAfterSeconds = result.success
      ? 0
      : Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));

    return {
      allowed: Boolean(result.success),
      remaining: Number(result.remaining ?? 0),
      retryAfterSeconds,
      unavailable: false,
    };
  } catch (error) {
    logger.error("rate_limit.redis_error", {
      service: "upstash-redis",
      operation: "enforceRateLimit",
      policy: policyName,
      outcome: isProductionEnv() ? "fail_closed" : "dev_in_memory",
      ...sanitizeError(error, { fallbackCategory: "upstream_unavailable" }),
    });

    if (isProductionEnv()) {
      return {
        allowed: false,
        unavailable: true,
        retryAfterSeconds: 60,
      };
    }

    return devInMemoryRateLimit(policyName, hashedKey);
  }
}

/**
 * Distributed duplicate-submission guard.
 * Uses Redis `SET NX EX` in production (fails closed on Redis unavailability).
 * Uses an isolated in-memory Map only outside production when Redis is unconfigured.
 */
export async function checkDuplicateSubmission(
  rawFingerprint,
  windowSeconds = 60,
  { redisOverride = null } = {}
) {
  const hashed = hashIdentifier(rawFingerprint);
  const dedupeKey = `mw:dedupe:${hashed}`;
  const redisClient = redisOverride || getRedisClient();

  if (!redisClient) {
    if (isProductionEnv()) {
      return { duplicate: false, unavailable: true };
    }

    const now = Date.now();
    if (devDedupeStore.size > 500) {
      for (const [k, v] of devDedupeStore.entries()) {
        if (v <= now) devDedupeStore.delete(k);
      }
    }
    const existing = devDedupeStore.get(dedupeKey);
    if (existing && existing > now) {
      return { duplicate: true, unavailable: false };
    }
    devDedupeStore.set(dedupeKey, now + windowSeconds * 1000);
    return { duplicate: false, unavailable: false };
  }

  try {
    const res = await redisClient.set(dedupeKey, "1", {
      nx: true,
      ex: windowSeconds,
    });
    // Upstash returns "OK" when key was set, null when key already existed
    return { duplicate: res === null, unavailable: false };
  } catch (error) {
    logger.error("dedupe.redis_error", {
      service: "upstash-redis",
      operation: "checkDuplicateSubmission",
      outcome: isProductionEnv() ? "fail_closed" : "dev_fallback",
      ...sanitizeError(error, { fallbackCategory: "upstream_unavailable" }),
    });
    if (isProductionEnv()) {
      return { duplicate: false, unavailable: true };
    }
    return { duplicate: false, unavailable: false };
  }
}
