import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus, PRODUCT_SLUGS } from "./lib/config.js";

const cfg = getValidatedStagingConfig({ defaultStage: "baseline" });

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  stages: [
    { duration: cfg.profile.rampUp, target: Math.max(1, Math.round(cfg.profile.vus * 0.25)) },
    { duration: cfg.profile.rampUp, target: Math.max(1, Math.round(cfg.profile.vus * 0.5)) },
    { duration: cfg.profile.hold, target: cfg.profile.vus },
    { duration: cfg.profile.rampDown, target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<2000", "p(99)<4000"],
  },
};

export default function () {
  const slug = PRODUCT_SLUGS[(__VU + __ITER) % PRODUCT_SLUGS.length];
  const targets = [
    { path: "/", name: "home" },
    { path: `/products/${slug}`, name: "product_detail" },
    { path: "/api/settings", name: "api_settings" },
    { path: "/api/instagram", name: "api_instagram" },
    { path: "/api/workshops", name: "api_workshops" },
  ];

  const choice = targets[(__VU + __ITER) % targets.length];
  const res = http.get(`${cfg.baseUrl}${choice.path}`, {
    tags: { scenario: "ramping_vus", stage: cfg.stageName, route: choice.name },
  });
  assertStatus(res, 200, choice.name);
  sleep(1);
}

