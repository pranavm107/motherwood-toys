import test from "node:test";
import assert from "node:assert/strict";
import {
  computeLatencyStats,
  DEFAULT_BASE_URL,
  DEFAULT_ITERATIONS,
  MAX_ITERATIONS,
  parseAndValidateArgs,
  runSmokeBenchmark,
} from "../scripts/smoke-benchmark.mjs";

test("parseAndValidateArgs validates defaults, iteration bounds, protocols, and production guard", () => {
  const defaults = parseAndValidateArgs([]);
  assert.equal(defaults.baseUrl, DEFAULT_BASE_URL);
  assert.equal(defaults.iterations, DEFAULT_ITERATIONS);
  assert.equal(defaults.isLocalTarget, true);
  assert.equal(defaults.allowProduction, false);

  assert.throws(() => parseAndValidateArgs(["--base-url=not-a-url"]), /Invalid --base-url/);
  assert.throws(() => parseAndValidateArgs(["--base-url=ftp://localhost:3000"]), /Unsupported protocol/);
  assert.throws(
    () => parseAndValidateArgs(["--base-url=https://motherwood-toys.vercel.app"]),
    /--allow-production/
  );

  const prodAllowed = parseAndValidateArgs([
    "--base-url=https://motherwood-toys.vercel.app",
    "--allow-production",
    "--iterations=10",
  ]);
  assert.equal(prodAllowed.baseUrl, "https://motherwood-toys.vercel.app");
  assert.equal(prodAllowed.isLocalTarget, false);
  assert.equal(prodAllowed.iterations, MAX_ITERATIONS);

  assert.throws(() => parseAndValidateArgs(["--iterations=0"]), /between 1 and 10/);
  assert.throws(() => parseAndValidateArgs(["--iterations=11"]), /between 1 and 10/);
  assert.throws(() => parseAndValidateArgs(["--iterations=2.5"]), /between 1 and 10/);
});

test("computeLatencyStats computes min, max, avg, p50, and p95", () => {
  const stats = computeLatencyStats([10, 50, 20, 40, 30]);
  assert.deepEqual(stats, {
    sampleCount: 5,
    minMs: 10,
    maxMs: 50,
    avgMs: 30,
    p50Ms: 30,
    p95Ms: 50,
  });
});

test("runSmokeBenchmark executes sequential GET-only requests and validates public/admin/cache/requestId checks", async () => {
  const seenMethods = [];
  const seenRedirects = [];

  const mockFetch = async (url, init) => {
    seenMethods.push(init.method);
    seenRedirects.push(init.redirect);
    const pathname = new URL(url).pathname;

    if (pathname.startsWith("/api/admin/")) {
      return new Response(JSON.stringify({ ok: false, error: "Authentication required." }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          "cache-control": "private, no-store",
          "x-request-id": "abcdef123456",
        },
      });
    }

    const cacheMap = {
      "/api/health/appwrite": "public, max-age=0, s-maxage=15",
      "/api/workshops": "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
      "/api/instagram": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
      "/api/settings": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    };

    return new Response("ok", {
      status: 200,
      headers: {
        ...(cacheMap[pathname] ? { "cache-control": cacheMap[pathname] } : {}),
      },
    });
  };

  const opts = parseAndValidateArgs(["--iterations=2"]);
  const { report } = await runSmokeBenchmark(opts, {
    fetchImpl: mockFetch,
    writeReport: false,
  });

  assert.equal(report.overallOutcome, "PASS");
  assert.ok(seenMethods.every((m) => m === "GET"));
  assert.ok(seenRedirects.every((r) => r === "manual"));

  const home = report.endpoints.find((e) => e.id === "public_home");
  assert.equal(home.checks.requestIdCheck, "NOT APPLICABLE");
  assert.equal(home.outcome, "PASS");

  const adminOverview = report.endpoints.find((e) => e.id === "admin_overview_unauth");
  assert.equal(adminOverview.checks.statusCheck, "PASS");
  assert.equal(adminOverview.checks.cacheControlCheck, "PASS");
  assert.equal(adminOverview.checks.requestIdCheck, "PASS");
});

test("runSmokeBenchmark records timeout failures cleanly without throwing", async () => {
  const timeoutFetch = async () => {
    const err = new Error("The operation was aborted due to timeout");
    err.name = "TimeoutError";
    throw err;
  };

  const opts = parseAndValidateArgs(["--iterations=1"]);
  const { report } = await runSmokeBenchmark(opts, {
    fetchImpl: timeoutFetch,
    writeReport: false,
  });

  assert.equal(report.overallOutcome, "FAIL");
  assert.equal(report.endpoints[0].error, "REQUEST_TIMEOUT");
  assert.equal(report.endpoints[0].outcome, "FAIL");
});
