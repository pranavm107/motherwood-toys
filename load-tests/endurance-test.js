import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus, PRODUCT_SLUGS } from "./lib/config.js";

const cfg = getValidatedStagingConfig({ defaultStage: "baseline" });
const enduranceHold = String(__ENV.LOAD_TEST_ENDURANCE_DURATION || "5m");

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  stages: [
    { duration: cfg.profile.rampUp, target: cfg.profile.vus },
    { duration: enduranceHold, target: cfg.profile.vus },
    { duration: cfg.profile.rampDown, target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1500", "p(99)<3000"],
  },
};

export default function () {
  const slug = PRODUCT_SLUGS[__ITER % PRODUCT_SLUGS.length];
  const routes = [
    { path: "/", name: "home" },
    { path: `/products/${slug}`, name: "product_detail" },
    { path: "/api/settings", name: "api_settings" },
    { path: "/api/workshops", name: "api_workshops" },
    { path: "/api/health/appwrite", name: "api_health" },
  ];

  const target = routes[(__VU + __ITER) % routes.length];
  const res = http.get(`${cfg.baseUrl}${target.path}`, {
    tags: { scenario: "endurance", route: target.name },
  });
  assertStatus(res, 200, target.name);
  sleep(1.5);
}

