#!/usr/bin/env node
/**
 * MotherWood Toys — Low-Volume Non-Destructive Smoke Benchmark Script
 *
 * Executes sequential GET-only requests against public endpoints and
 * unauthenticated admin endpoints to validate availability, latency,
 * cache-control headers, unauthenticated 401 protection, and X-Request-ID.
 *
 * Safety guarantees:
 * - GET requests only (never POST/PUT/PATCH/DELETE).
 * - Never authenticates, reads .env.local, or logs response bodies/cookies.
 * - Defaults to http://localhost:3000 and refuses non-local/production URLs
 *   unless --allow-production is explicitly provided.
 * - Sequential execution only (1 initial observation + up to 10 warm iterations).
 *
 * Usage:
 *   node scripts/smoke-benchmark.mjs
 *   node scripts/smoke-benchmark.mjs --base-url=http://localhost:3000 --iterations=5
 *   node scripts/smoke-benchmark.mjs --base-url=https://motherwood-toys.vercel.app --allow-production --iterations=5
 */

import fs from "node:fs";
import path from "node:path";

export const DEFAULT_BASE_URL = "http://localhost:3000";
export const DEFAULT_ITERATIONS = 5;
export const MAX_ITERATIONS = 10;
export const DEFAULT_TIMEOUT_MS = 10_000;

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const NUMERIC_CACHE_DIRECTIVES = new Set([
  "max-age",
  "s-maxage",
  "stale-while-revalidate",
  "stale-if-error",
  "min-fresh",
]);
const VALID_VERCEL_CACHE_REGEX = /^(HIT|MISS|STALE|PRERENDER|BYPASS|REVALIDATED)$/i;
const VALID_VERCEL_ID_REGEX = /^[a-z0-9]{3,12}::[a-z0-9._-]{4,}$/i;

export const ENDPOINT_SPECS = [
  {
    id: "public_home",
    kind: "public",
    renderingMode: "public_page",
    path: "/",
    expectedStatus: 200,
    intendedCdnTtlSeconds: null,
    expectedOriginHeader: null,
    expectOriginDirectives: null,
    expectVercelClientDirectives: null,
    expectRequestId: false,
  },
  {
    id: "public_product_detail",
    kind: "public",
    renderingMode: "public_page",
    path: "/products/koala-swing",
    expectedStatus: 200,
    intendedCdnTtlSeconds: null,
    expectedOriginHeader: null,
    expectOriginDirectives: null,
    expectVercelClientDirectives: null,
    expectRequestId: false,
  },
  {
    id: "public_health_appwrite",
    kind: "public",
    renderingMode: "dynamic_api",
    path: "/api/health/appwrite",
    expectedStatus: 200,
    intendedCdnTtlSeconds: 15,
    expectedOriginHeader: "public, max-age=0, s-maxage=15",
    expectOriginDirectives: { public: true, "max-age": "0", "s-maxage": "15" },
    expectVercelClientDirectives: { public: true, "max-age": "0" },
    expectRequestId: false,
  },
  {
    id: "public_workshops",
    kind: "public",
    renderingMode: "dynamic_api",
    path: "/api/workshops",
    expectedStatus: 200,
    intendedCdnTtlSeconds: 30,
    expectedOriginHeader: "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
    expectOriginDirectives: {
      public: true,
      "max-age": "0",
      "s-maxage": "30",
      "stale-while-revalidate": "30",
    },
    expectVercelClientDirectives: { public: true, "max-age": "0" },
    expectRequestId: false,
  },
  {
    id: "public_instagram",
    kind: "public",
    renderingMode: "static_api",
    path: "/api/instagram",
    expectedStatus: 200,
    intendedCdnTtlSeconds: 60,
    expectedOriginHeader: "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    expectOriginDirectives: {
      public: true,
      "max-age": "0",
      "s-maxage": "60",
      "stale-while-revalidate": "300",
    },
    expectVercelClientDirectives: { public: true, "max-age": "0" },
    expectRequestId: false,
  },
  {
    id: "public_settings",
    kind: "public",
    renderingMode: "static_api",
    path: "/api/settings",
    expectedStatus: 200,
    intendedCdnTtlSeconds: 60,
    expectedOriginHeader: "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    expectOriginDirectives: {
      public: true,
      "max-age": "0",
      "s-maxage": "60",
      "stale-while-revalidate": "300",
    },
    expectVercelClientDirectives: { public: true, "max-age": "0" },
    expectRequestId: false,
  },
  {
    id: "admin_overview_unauth",
    kind: "admin",
    renderingMode: "admin_api",
    path: "/api/admin/overview",
    expectedStatus: 401,
    intendedCdnTtlSeconds: 0,
    expectedOriginHeader: "private, no-store",
    expectOriginDirectives: { private: true, "no-store": true },
    expectVercelClientDirectives: { private: true, "no-store": true },
    expectRequestId: true,
  },
  {
    id: "admin_enquiries_unauth",
    kind: "admin",
    renderingMode: "admin_api",
    path: "/api/admin/enquiries",
    expectedStatus: 401,
    intendedCdnTtlSeconds: 0,
    expectedOriginHeader: "private, no-store",
    expectOriginDirectives: { private: true, "no-store": true },
    expectVercelClientDirectives: { private: true, "no-store": true },
    expectRequestId: true,
  },
];

export function printHelp() {
  console.log(`MotherWood Toys — Smoke Benchmark (GET-only, sequential)

Usage:
  node scripts/smoke-benchmark.mjs [options]

Options:
  --base-url=<url>       Target base URL (default: ${DEFAULT_BASE_URL})
  --iterations=<n>       Sequential warm iterations per endpoint, 1..${MAX_ITERATIONS} (default: ${DEFAULT_ITERATIONS})
  --timeout-ms=<ms>      Per-request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})
  --out-dir=<dir>        Directory for timestamped JSON report (default: reports)
  --allow-production     Required to target non-localhost / production URLs
  --help                 Show this help message
`);
}

export function isLocalHostname(hostname) {
  return LOCAL_HOSTNAMES.has(String(hostname || "").toLowerCase());
}

export function isVercelHostname(hostname) {
  const lower = String(hostname || "").toLowerCase();
  return lower === "vercel.app" || lower.endsWith(".vercel.app");
}

export function parseAndValidateArgs(argv) {
  const opts = {
    baseUrl: DEFAULT_BASE_URL,
    iterations: DEFAULT_ITERATIONS,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    outDir: "reports",
    allowProduction: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      return opts;
    } else if (arg === "--allow-production") {
      opts.allowProduction = true;
    } else if (arg.startsWith("--base-url=")) {
      opts.baseUrl = arg.slice("--base-url=".length);
    } else if (arg === "--base-url" && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (arg.startsWith("--iterations=")) {
      opts.iterations = Number(arg.slice("--iterations=".length));
    } else if (arg === "--iterations" && argv[i + 1]) {
      opts.iterations = Number(argv[++i]);
    } else if (arg.startsWith("--timeout-ms=")) {
      opts.timeoutMs = Number(arg.slice("--timeout-ms=".length));
    } else if (arg === "--timeout-ms" && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (arg.startsWith("--out-dir=")) {
      opts.outDir = arg.slice("--out-dir=".length);
    } else if (arg === "--out-dir" && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(opts.baseUrl);
  } catch {
    throw new Error(`Invalid --base-url: "${opts.baseUrl}"`);
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error(
      `Unsupported protocol "${parsedUrl.protocol}". Only http: and https: are allowed.`
    );
  }

  if (!isLocalHostname(parsedUrl.hostname) && !opts.allowProduction) {
    throw new Error(
      `Refusing to target non-local/production host "${parsedUrl.hostname}" without --allow-production.`
    );
  }

  if (
    !Number.isInteger(opts.iterations) ||
    opts.iterations < 1 ||
    opts.iterations > MAX_ITERATIONS
  ) {
    throw new Error(
      `Invalid --iterations value. Must be an integer between 1 and ${MAX_ITERATIONS}.`
    );
  }

  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 100 || opts.timeoutMs > 60_000) {
    throw new Error("Invalid --timeout-ms value. Must be between 100 and 60000.");
  }

  opts.baseUrl = parsedUrl.origin;
  opts.isLocalTarget = isLocalHostname(parsedUrl.hostname);
  opts.isVercelHost = isVercelHostname(parsedUrl.hostname);
  return opts;
}

export function computeLatencyStats(durationsMs) {
  if (!Array.isArray(durationsMs) || durationsMs.length === 0) {
    return null;
  }
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const round2 = (n) => Math.round(n * 100) / 100;

  const p50Index = Math.ceil(0.5 * sorted.length) - 1;
  const p95Index = Math.ceil(0.95 * sorted.length) - 1;

  return {
    sampleCount: sorted.length,
    minMs: round2(sorted[0]),
    maxMs: round2(sorted[sorted.length - 1]),
    avgMs: round2(sum / sorted.length),
    p50Ms: round2(sorted[Math.max(0, p50Index)]),
    p95Ms: sorted.length >= 2 ? round2(sorted[Math.max(0, p95Index)]) : null,
  };
}

export async function performGetRequest(
  url,
  { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const startedAt = performance.now();
  const res = await fetchImpl(url, {
    method: "GET",
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const buf = await res.arrayBuffer();
  const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;

  const rawVercelCache = res.headers.get("x-vercel-cache");
  const trimmedVercelCache =
    typeof rawVercelCache === "string" && rawVercelCache.trim()
      ? rawVercelCache.trim()
      : null;
  const rawVercelId = res.headers.get("x-vercel-id");
  const trimmedVercelId =
    typeof rawVercelId === "string" && rawVercelId.trim()
      ? rawVercelId.trim()
      : null;

  return {
    status: res.status,
    durationMs,
    payloadBytes: buf.byteLength,
    cacheControl: res.headers.get("cache-control") || null,
    age: res.headers.get("age") || null,
    vercelCache: trimmedVercelCache,
    hasValidVercelCache: Boolean(
      trimmedVercelCache && VALID_VERCEL_CACHE_REGEX.test(trimmedVercelCache)
    ),
    hasValidVercelId: Boolean(
      trimmedVercelId && VALID_VERCEL_ID_REGEX.test(trimmedVercelId)
    ),
    requestId: res.headers.get("x-request-id") || null,
  };
}

export function parseCacheControl(headerValue) {
  if (typeof headerValue !== "string" || !headerValue.trim()) {
    return { valid: false, reason: "missing" };
  }

  const directives = new Map();
  const parts = headerValue.split(",");

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) {
      return { valid: false, reason: "malformed_empty_directive" };
    }

    const eqIdx = trimmed.indexOf("=");
    let name;
    let value;

    if (eqIdx === -1) {
      name = trimmed.toLowerCase();
      if (!/^[a-z0-9-]+$/.test(name)) {
        return { valid: false, reason: "malformed_directive_name" };
      }
      if (NUMERIC_CACHE_DIRECTIVES.has(name)) {
        return { valid: false, reason: "missing_numeric_value" };
      }
      value = true;
    } else {
      name = trimmed.slice(0, eqIdx).trim().toLowerCase();
      if (!/^[a-z0-9-]+$/.test(name)) {
        return { valid: false, reason: "malformed_directive_name" };
      }
      let rawVal = trimmed.slice(eqIdx + 1).trim();
      if (rawVal.includes('"')) {
        if (!rawVal.startsWith('"') || !rawVal.endsWith('"') || rawVal.length < 2) {
          return { valid: false, reason: "malformed_quotes" };
        }
        const inner = rawVal.slice(1, -1);
        if (inner.includes('"')) {
          return { valid: false, reason: "malformed_quotes" };
        }
        rawVal = inner;
      }
      if (!rawVal) {
        return { valid: false, reason: "empty_directive_value" };
      }
      if (NUMERIC_CACHE_DIRECTIVES.has(name) && !/^\d+$/.test(rawVal)) {
        return { valid: false, reason: "non_numeric_value" };
      }
      value = rawVal;
    }

    if (directives.has(name) && directives.get(name) !== value) {
      return { valid: false, reason: "conflicting_duplicate" };
    }
    directives.set(name, value);
  }

  if (directives.has("public") && directives.has("private")) {
    return { valid: false, reason: "conflicting_visibility" };
  }

  return { valid: true, directives };
}

function matchesDirectives(directives, expectedDirectives) {
  if (!expectedDirectives) return true;
  const expectedEntries = Object.entries(expectedDirectives);
  for (const key of directives.keys()) {
    if (!Object.hasOwn(expectedDirectives, key)) {
      return false;
    }
  }
  return expectedEntries.every(
    ([name, expectedValue]) => directives.get(name) === expectedValue
  );
}

export function validateCacheControl(
  spec,
  actual,
  { isVercelTarget = false } = {}
) {
  if (!spec.expectOriginDirectives) {
    return "NOT APPLICABLE";
  }

  const parsed = parseCacheControl(actual);
  if (!parsed.valid) {
    return "FAIL";
  }

  const { directives } = parsed;

  if (spec.kind === "admin") {
    if (directives.has("public")) {
      return "FAIL";
    }
    return matchesDirectives(directives, spec.expectOriginDirectives)
      ? "PASS"
      : "FAIL";
  }

  if (
    directives.has("private") ||
    directives.has("no-store") ||
    directives.has("no-cache")
  ) {
    return "FAIL";
  }

  if (matchesDirectives(directives, spec.expectOriginDirectives)) {
    return "PASS";
  }

  // On verified Vercel targets, s-maxage and stale-while-revalidate are consumed
  // by the CDN, leaving a client-facing header such as "public, max-age=0".
  if (
    isVercelTarget &&
    spec.expectVercelClientDirectives &&
    matchesDirectives(directives, spec.expectVercelClientDirectives)
  ) {
    return "PASS";
  }

  return "FAIL";
}

function validateRequestId(requestId, required) {
  if (!required) return "NOT APPLICABLE";
  return typeof requestId === "string" && /^[0-9a-f]{12}$/i.test(requestId.trim())
    ? "PASS"
    : "FAIL";
}

export async function runSmokeBenchmark(
  options,
  { fetchImpl = fetch, writeReport = true } = {}
) {
  const results = [];
  let overallPassed = true;

  for (const spec of ENDPOINT_SPECS) {
    const targetUrl = `${options.baseUrl}${spec.path}`;
    const entry = {
      id: spec.id,
      kind: spec.kind,
      path: spec.path,
      expectedStatus: spec.expectedStatus,
      applicationCachePolicy: {
        renderingMode: spec.renderingMode,
        intendedCdnTtlSeconds: spec.intendedCdnTtlSeconds,
        expectedOriginHeader: spec.expectedOriginHeader,
      },
      initialObservation: null,
      warmRuns: [],
      latencyStats: null,
      cacheHeaders: {
        cacheControl: null,
        age: null,
      },
      cdnObservation: {
        headerPresent: false,
        observedValues: [],
        initialValue: null,
        warmValues: [],
        note: "Not yet evaluated.",
      },
      checks: {
        statusCheck: "FAIL",
        cacheControlCheck: "NOT APPLICABLE",
        requestIdCheck: "NOT APPLICABLE",
        consistencyCheck: "FAIL",
      },
      outcome: "FAIL",
      error: null,
    };

    try {
      // 1. Initial observation (not a guaranteed cold-cache measurement)
      const initial = await performGetRequest(targetUrl, {
        fetchImpl,
        timeoutMs: options.timeoutMs,
      });
      entry.initialObservation = {
        label: "initial_observation_not_guaranteed_cold_cache",
        status: initial.status,
        durationMs: initial.durationMs,
        payloadBytes: initial.payloadBytes,
        cacheControl: initial.cacheControl,
        age: initial.age,
        xVercelCache: initial.vercelCache,
      };

      // 2. Sequential warm requests
      const warmDurations = [];
      let sawValidVercelCache = initial.hasValidVercelCache;
      let sawValidVercelId = initial.hasValidVercelId;
      for (let i = 0; i < options.iterations; i++) {
        const sample = await performGetRequest(targetUrl, {
          fetchImpl,
          timeoutMs: options.timeoutMs,
        });
        if (sample.hasValidVercelCache) sawValidVercelCache = true;
        if (sample.hasValidVercelId) sawValidVercelId = true;
        warmDurations.push(sample.durationMs);
        entry.warmRuns.push({
          iteration: i + 1,
          status: sample.status,
          durationMs: sample.durationMs,
          payloadBytes: sample.payloadBytes,
          cacheControl: sample.cacheControl,
          age: sample.age,
          xVercelCache: sample.vercelCache,
          requestIdPresent: Boolean(sample.requestId),
        });
      }

      const lastRun = entry.warmRuns[entry.warmRuns.length - 1];
      entry.latencyStats = computeLatencyStats(warmDurations);
      entry.cacheHeaders = {
        cacheControl: lastRun.cacheControl,
        age: lastRun.age,
      };

      const warmVercelValues = entry.warmRuns.map((r) => r.xVercelCache);
      const allVercelValues = [initial.vercelCache, ...warmVercelValues].filter(Boolean);
      const uniqueVercelValues = [...new Set(allVercelValues)];
      const hasVercelCacheHeader = uniqueVercelValues.length > 0;
      // On custom domains, valid Vercel response headers act as practical indicators
      // (not cryptographic proof) that traffic is fronted by Vercel Edge.
      const isVercelTarget = Boolean(
        options.isVercelHost || sawValidVercelCache || sawValidVercelId
      );

      entry.cdnObservation = {
        headerPresent: hasVercelCacheHeader,
        observedValues: uniqueVercelValues,
        initialValue: initial.vercelCache,
        warmValues: warmVercelValues,
        note: hasVercelCacheHeader
          ? "Observed x-vercel-cache values reflect CDN edge status for individual probes and do not independently prove exact origin TTL duration."
          : "No x-vercel-cache header observed (expected on local Next.js server; CDN caching cannot be verified locally).",
      };

      const allStatusesMatch =
        initial.status === spec.expectedStatus &&
        entry.warmRuns.every((r) => r.status === spec.expectedStatus);

      entry.checks.statusCheck = allStatusesMatch ? "PASS" : "FAIL";
      entry.checks.consistencyCheck = allStatusesMatch ? "PASS" : "FAIL";
      entry.checks.cacheControlCheck = validateCacheControl(
        spec,
        lastRun.cacheControl,
        { isVercelTarget }
      );
      entry.checks.requestIdCheck = validateRequestId(
        initial.requestId,
        spec.expectRequestId
      );

      const failedChecks = Object.values(entry.checks).some((v) => v === "FAIL");
      entry.outcome = failedChecks ? "FAIL" : "PASS";
      if (failedChecks) overallPassed = false;
    } catch (err) {
      overallPassed = false;
      entry.outcome = "FAIL";
      entry.error = err?.name === "TimeoutError" ? "REQUEST_TIMEOUT" : (err?.code || err?.name || "REQUEST_FAILED");
    }

    results.push(entry);
  }

  const timestamp = new Date().toISOString();
  const report = {
    schemaVersion: 1,
    generatedAt: timestamp,
    targetBaseUrl: options.baseUrl,
    isLocalTarget: options.isLocalTarget,
    iterationsPerEndpoint: options.iterations,
    timeoutMs: options.timeoutMs,
    method: "GET",
    executionMode: "sequential",
    note: "Initial requests are labeled as initial observations, not guaranteed cold-cache measurements. Warm Edge/cache responses do not measure direct Appwrite database latency.",
    overallOutcome: overallPassed ? "PASS" : "FAIL",
    endpoints: results,
  };

  let reportPath = null;
  if (writeReport && options.outDir) {
    fs.mkdirSync(options.outDir, { recursive: true });
    const safeTs = timestamp.replace(/[:.]/g, "-");
    reportPath = path.join(options.outDir, `smoke-benchmark-${safeTs}.json`);
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  return { report, reportPath };
}

function printReadableSummary(report, reportPath) {
  console.log(`\nMotherWood Toys — Smoke Benchmark (${report.targetBaseUrl})`);
  console.log(
    `Mode: ${report.method} sequential | Warm iterations: ${report.iterationsPerEndpoint} | Overall: ${report.overallOutcome}\n`
  );

  for (const ep of report.endpoints) {
    const stats = ep.latencyStats
      ? `avg=${ep.latencyStats.avgMs}ms min=${ep.latencyStats.minMs}ms p50=${ep.latencyStats.p50Ms}ms p95=${ep.latencyStats.p95Ms ?? "n/a"}ms max=${ep.latencyStats.maxMs}ms`
      : "no-latency-stats";
    const bytes = ep.initialObservation ? `${ep.initialObservation.payloadBytes}B` : "0B";
    const cdn = ep.cdnObservation?.observedValues?.length
      ? ep.cdnObservation.observedValues.join(",")
      : "none";
    console.log(
      `[${ep.outcome}] ${ep.path} (expected ${ep.expectedStatus}) | ${stats} | size=${bytes} | status=${ep.checks.statusCheck} cache=${ep.checks.cacheControlCheck} cdn=${cdn} reqId=${ep.checks.requestIdCheck}`
    );
  }

  if (reportPath) {
    console.log(`\nJSON report written to: ${reportPath}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const opts = parseAndValidateArgs(process.argv.slice(2));
    if (opts.help) {
      printHelp();
      process.exit(0);
    }
    const { report, reportPath } = await runSmokeBenchmark(opts);
    printReadableSummary(report, reportPath);
    process.exit(report.overallOutcome === "PASS" ? 0 : 1);
  } catch (err) {
    console.error(`Smoke benchmark error: ${err.message}`);
    process.exit(1);
  }
}
