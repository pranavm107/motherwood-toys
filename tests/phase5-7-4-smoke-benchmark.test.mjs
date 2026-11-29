import test from "node:test";
import assert from "node:assert/strict";
import {
  computeLatencyStats,
  DEFAULT_BASE_URL,
  DEFAULT_ITERATIONS,
  ENDPOINT_SPECS,
  MAX_ITERATIONS,
  parseAndValidateArgs,
  parseCacheControl,
  runSmokeBenchmark,
  validateCacheControl,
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

test("Vercel production mode accepts public, max-age=0 on dynamic endpoints, static prerender policy, and records CDN HIT/MISS observations", async () => {
  let healthCalls = 0;

  const vercelMockFetch = async (url) => {
    const pathname = new URL(url).pathname;

    if (pathname.startsWith("/api/admin/")) {
      return new Response(JSON.stringify({ ok: false, error: "Authentication required." }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          "cache-control": "private, no-store",
          "x-request-id": "123456abcdef",
        },
      });
    }

    if (pathname === "/api/health/appwrite") {
      healthCalls += 1;
      return new Response(JSON.stringify({ ok: true, status: "connected" }), {
        status: 200,
        headers: {
          "cache-control": "public, max-age=0",
          "x-vercel-cache": healthCalls === 1 ? "MISS" : "HIT",
        },
      });
    }

    if (pathname === "/api/workshops") {
      return new Response(JSON.stringify({ ok: true, workshops: [] }), {
        status: 200,
        headers: {
          "cache-control": "public, max-age=0",
          "x-vercel-cache": "STALE",
        },
      });
    }

    if (pathname === "/api/instagram" || pathname === "/api/settings") {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
          "x-vercel-cache": "PRERENDER",
        },
      });
    }

    return new Response("ok", {
      status: 200,
      headers: {
        "cache-control": "public, max-age=0",
        "x-vercel-cache": "HIT",
      },
    });
  };

  const opts = parseAndValidateArgs([
    "--base-url=https://motherwood-toys.vercel.app",
    "--allow-production",
    "--iterations=2",
  ]);
  const { report } = await runSmokeBenchmark(opts, {
    fetchImpl: vercelMockFetch,
    writeReport: false,
  });

  assert.equal(report.overallOutcome, "PASS");

  const health = report.endpoints.find((e) => e.id === "public_health_appwrite");
  assert.equal(health.checks.cacheControlCheck, "PASS");
  assert.equal(health.cacheHeaders.cacheControl, "public, max-age=0");
  assert.equal(health.applicationCachePolicy.intendedCdnTtlSeconds, 15);
  assert.equal(health.cdnObservation.headerPresent, true);
  assert.deepEqual(health.cdnObservation.observedValues, ["MISS", "HIT"]);
  assert.match(health.cdnObservation.note, /do not independently prove/i);

  const workshops = report.endpoints.find((e) => e.id === "public_workshops");
  assert.equal(workshops.checks.cacheControlCheck, "PASS");
  assert.deepEqual(workshops.cdnObservation.observedValues, ["STALE"]);

  const instagram = report.endpoints.find((e) => e.id === "public_instagram");
  assert.equal(instagram.checks.cacheControlCheck, "PASS");
  assert.deepEqual(instagram.cdnObservation.observedValues, ["PRERENDER"]);
});

test("smoke benchmark fails on missing/unexpected public cache headers and missing admin private, no-store", async () => {
  const badHeadersFetch = async (url) => {
    const pathname = new URL(url).pathname;

    if (pathname === "/api/admin/overview") {
      return new Response(JSON.stringify({ ok: false }), {
        status: 401,
        headers: {
          "cache-control": "public, max-age=0",
          "x-request-id": "abcdef123456",
        },
      });
    }

    if (pathname === "/api/admin/enquiries") {
      return new Response(JSON.stringify({ ok: false }), {
        status: 401,
        headers: {
          "cache-control": "private, no-store",
          "x-request-id": "abcdef123456",
        },
      });
    }

    if (pathname === "/api/health/appwrite") {
      return new Response("ok", { status: 200 }); // Missing Cache-Control
    }

    if (pathname === "/api/workshops") {
      return new Response("ok", {
        status: 200,
        headers: { "cache-control": "no-store" }, // Unexpected for public 200
      });
    }

    return new Response("ok", {
      status: 200,
      headers: { "cache-control": "public, max-age=0, s-maxage=60" },
    });
  };

  const opts = parseAndValidateArgs(["--iterations=1"]);
  const { report } = await runSmokeBenchmark(opts, {
    fetchImpl: badHeadersFetch,
    writeReport: false,
  });

  assert.equal(report.overallOutcome, "FAIL");
  assert.equal(
    report.endpoints.find((e) => e.id === "public_health_appwrite").checks.cacheControlCheck,
    "FAIL"
  );
  assert.equal(
    report.endpoints.find((e) => e.id === "public_workshops").checks.cacheControlCheck,
    "FAIL"
  );
  assert.equal(
    report.endpoints.find((e) => e.id === "admin_overview_unauth").checks.cacheControlCheck,
    "FAIL"
  );
  assert.equal(
    report.endpoints.find((e) => e.id === "admin_enquiries_unauth").checks.cacheControlCheck,
    "PASS"
  );
});

test("target-host detection distinguishes Vercel targets from non-Vercel remote targets and localhost", async () => {
  const clientOnlyPublicFetch = async (url, _init, extraHeaders = {}) => {
    const pathname = new URL(url).pathname;

    if (pathname.startsWith("/api/admin/")) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 401,
        headers: {
          "cache-control": "private, no-store",
          "x-request-id": "abcdef123456",
          ...extraHeaders,
        },
      });
    }

    return new Response("ok", {
      status: 200,
      headers: {
        "cache-control": "public, max-age=0",
        ...extraHeaders,
      },
    });
  };

  // 1. Verified Vercel hostname accepts Vercel-consumed "public, max-age=0"
  const vercelOpts = parseAndValidateArgs([
    "--base-url=https://motherwood-toys.vercel.app",
    "--allow-production",
    "--iterations=1",
  ]);
  const vercelRes = await runSmokeBenchmark(vercelOpts, {
    fetchImpl: (url, init) => clientOnlyPublicFetch(url, init),
    writeReport: false,
  });
  assert.equal(vercelRes.report.overallOutcome, "PASS");

  // 2. Non-Vercel remote host WITHOUT Vercel headers must enforce origin s-maxage (rejects "public, max-age=0")
  const remoteOpts = parseAndValidateArgs([
    "--base-url=https://staging.example.com",
    "--allow-production",
    "--iterations=1",
  ]);
  const remoteRes = await runSmokeBenchmark(remoteOpts, {
    fetchImpl: (url, init) => clientOnlyPublicFetch(url, init),
    writeReport: false,
  });
  assert.equal(remoteRes.report.overallOutcome, "FAIL");
  assert.equal(
    remoteRes.report.endpoints.find((e) => e.id === "public_health_appwrite").checks.cacheControlCheck,
    "FAIL"
  );
  assert.equal(
    remoteRes.report.endpoints.find((e) => e.id === "admin_overview_unauth").checks.cacheControlCheck,
    "PASS"
  );

  // 3. Custom domain WITH reliable Vercel response metadata (x-vercel-id) is recognized as Vercel target
  const customVercelRes = await runSmokeBenchmark(remoteOpts, {
    fetchImpl: (url, init) =>
      clientOnlyPublicFetch(url, init, { "x-vercel-id": "sin1::abcde-12345" }),
    writeReport: false,
  });
  assert.equal(customVercelRes.report.overallOutcome, "PASS");

  // 4. Localhost strictly requires origin s-maxage (rejects "public, max-age=0" without s-maxage)
  const localOpts = parseAndValidateArgs(["--iterations=1"]);
  const localRes = await runSmokeBenchmark(localOpts, {
    fetchImpl: clientOnlyPublicFetch,
    writeReport: false,
  });
  assert.equal(localRes.report.overallOutcome, "FAIL");
  assert.equal(
    localRes.report.endpoints.find((e) => e.id === "public_health_appwrite").checks.cacheControlCheck,
    "FAIL"
  );
});

test("parseCacheControl and validateCacheControl reject malformed, conflicting, substring-matched, and empty/unexpected Vercel metadata", async () => {
  const healthSpec = ENDPOINT_SPECS.find((e) => e.id === "public_health_appwrite");
  const adminSpec = ENDPOINT_SPECS.find((e) => e.id === "admin_overview_unauth");

  // Exact directive value comparison (s-maxage=150 must NOT match s-maxage=15)
  assert.equal(
    validateCacheControl(healthSpec, "public, max-age=0, s-maxage=150", { isVercelTarget: false }),
    "FAIL"
  );
  assert.equal(
    validateCacheControl(healthSpec, "PUBLIC, Max-Age=0, S-MaxAge=15", { isVercelTarget: false }),
    "PASS"
  );

  // Malformed and duplicate-conflicting directives
  assert.equal(parseCacheControl("public, , max-age=0").valid, false);
  assert.equal(parseCacheControl("public, max-age=abc, s-maxage=15").valid, false);
  assert.equal(parseCacheControl("public, max-age=0, s-maxage=").valid, false);
  assert.equal(parseCacheControl("public, max-age=0, s-maxage=15, s-maxage=30").valid, false);
  assert.equal(parseCacheControl("public, private, max-age=0").valid, false);
  assert.equal(
    validateCacheControl(healthSpec, "public, max-age=0, s-maxage=15, s-maxage=30", { isVercelTarget: false }),
    "FAIL"
  );

  // Admin rejects public+private conflict
  assert.equal(
    validateCacheControl(adminSpec, "public, private, no-store", { isVercelTarget: true }),
    "FAIL"
  );

  // Empty and unexpected Vercel metadata on custom domain must NOT unlock Vercel client-only bypass
  const remoteOpts = parseAndValidateArgs([
    "--base-url=https://custom.example.com",
    "--allow-production",
    "--iterations=1",
  ]);
  for (const badVercelHeaders of [
    {}, // absent
    { "x-vercel-cache": "   ", "x-vercel-id": "" }, // empty
    { "x-vercel-cache": "UNKNOWN_TOKEN", "x-vercel-id": "invalid-id" }, // unexpected
  ]) {
    const res = await runSmokeBenchmark(remoteOpts, {
      fetchImpl: async (url) => {
        const pathname = new URL(url).pathname;
        if (pathname.startsWith("/api/admin/")) {
          return new Response("{}", {
            status: 401,
            headers: {
              "cache-control": "private, no-store",
              "x-request-id": "abcdef123456",
              ...badVercelHeaders,
            },
          });
        }
        return new Response("ok", {
          status: 200,
          headers: {
            "cache-control": "public, max-age=0",
            ...badVercelHeaders,
          },
        });
      },
      writeReport: false,
    });
    assert.equal(res.report.overallOutcome, "FAIL");
    assert.equal(
      res.report.endpoints.find((e) => e.id === "public_health_appwrite").checks.cacheControlCheck,
      "FAIL"
    );
  }
});

test("validateCacheControl rejects unexpected directives/s-maxage, conflicting directives, and malformed quoted values", () => {
  const healthSpec = ENDPOINT_SPECS.find((e) => e.id === "public_health_appwrite");
  const adminSpec = ENDPOINT_SPECS.find((e) => e.id === "admin_overview_unauth");

  // Valid quoted numeric values pass
  assert.equal(
    validateCacheControl(healthSpec, 'public, max-age="0", s-maxage="15"', { isVercelTarget: false }),
    "PASS"
  );

  // Malformed quoted values fail
  for (const malformed of [
    'public, max-age="0, s-maxage=15',
    'public, max-age=0", s-maxage=15',
    'public, max-age="0"1, s-maxage=15',
    'public, max-age="", s-maxage=15',
    'public, max-age="0, s-maxage=15"',
  ]) {
    assert.equal(parseCacheControl(malformed).valid, false, `Expected invalid: ${malformed}`);
    assert.equal(
      validateCacheControl(healthSpec, malformed, { isVercelTarget: false }),
      "FAIL",
      `Expected FAIL: ${malformed}`
    );
  }

  // Unexpected s-maxage or extra directives fail
  assert.equal(
    validateCacheControl(healthSpec, "public, max-age=0, s-maxage=15, must-revalidate", {
      isVercelTarget: false,
    }),
    "FAIL"
  );
  assert.equal(
    validateCacheControl(healthSpec, "public, max-age=0, s-maxage=999", {
      isVercelTarget: true,
    }),
    "FAIL"
  );
  assert.equal(
    validateCacheControl(adminSpec, "private, no-store, s-maxage=15", {
      isVercelTarget: true,
    }),
    "FAIL"
  );

  // Conflicting directives fail
  assert.equal(
    validateCacheControl(healthSpec, "public, max-age=0, s-maxage=15, no-store", {
      isVercelTarget: false,
    }),
    "FAIL"
  );
});
