import http from "k6/http";
import { sleep } from "k6";
import {
  getValidatedStagingConfig,
  getStagingRequestHeaders,
  assertStatus,
  PRODUCT_SLUGS,
} from "./lib/config.js";

// Treat HTTP 200 as the only expected status so unexpected 3xx redirects and 4xx/5xx
// responses are all counted as failures in http_req_failed.
http.setResponseCallback(http.expectedStatuses(200));

const cfg = getValidatedStagingConfig({ defaultStage: "baseline" });
const targetVus = Math.min(cfg.profile.vus, 25);
const requestHeaders = getStagingRequestHeaders();

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  maxRedirects: 0,
  stages: [
    { duration: "15s", target: targetVus },
    { duration: "20s", target: targetVus },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: [
      { threshold: "rate==0", abortOnFail: true, delayAbortEval: "5s" },
    ],
    http_req_duration: [
      { threshold: "p(95)<2000", abortOnFail: true, delayAbortEval: "10s" },
      "p(99)<4000",
    ],
    // Note: k6 evaluates http_reqs thresholds periodically after delayAbortEval,
    // not atomically per request; slight overshoot is possible before abort triggers.
    http_reqs: [
      { threshold: "count<=2200", abortOnFail: true, delayAbortEval: "5s" },
    ],
  },
};

export default function () {
  const slug = PRODUCT_SLUGS[(__VU + __ITER) % PRODUCT_SLUGS.length];
  const routes = [
    { path: "/", name: "home" },
    { path: `/products/${slug}`, name: "product_detail" },
    { path: "/api/settings", name: "api_settings" },
    { path: "/api/instagram", name: "api_instagram" },
    { path: "/api/workshops", name: "api_workshops" },
    { path: "/api/health/appwrite", name: "api_health" },
  ];

  for (const r of routes) {
    const res = http.get(`${cfg.baseUrl}${r.path}`, {
      headers: requestHeaders,
      redirects: 0,
      timeout: "10s",
      tags: { scenario: "phase_7_5_smoke", route: r.name },
    });
    assertStatus(res, 200, r.name);
  }
  sleep(2);
}

