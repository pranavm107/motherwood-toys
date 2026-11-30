import http from "k6/http";
import { sleep } from "k6";
import {
  getValidatedStagingConfig,
  getStagingRequestHeaders,
  assertStatus,
  PRODUCT_SLUGS,
} from "./lib/config.js";

const cfg = getValidatedStagingConfig({ defaultStage: "smoke" });
const targetVus = Math.min(cfg.profile.vus, 10);
const requestHeaders = getStagingRequestHeaders();

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  maxRedirects: 0,
  stages: [
    { duration: "10s", target: targetVus },
    { duration: "15s", target: targetVus },
    { duration: "5s", target: 0 },
  ],
  thresholds: {
    http_req_failed: [
      { threshold: "rate<0.01", abortOnFail: true, delayAbortEval: "5s" },
    ],
    http_req_duration: [
      { threshold: "p(95)<2500", abortOnFail: true, delayAbortEval: "10s" },
      "p(99)<4000",
    ],
    http_reqs: [
      { threshold: "count<=600", abortOnFail: true, delayAbortEval: "5s" },
    ],
  },
};

export default function () {
  const slug = PRODUCT_SLUGS[__VU % PRODUCT_SLUGS.length];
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
      tags: { scenario: "smoke", route: r.name },
    });
    assertStatus(res, 200, r.name);
  }
  sleep(2);
}
