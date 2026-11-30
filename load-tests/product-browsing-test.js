import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus, PRODUCT_SLUGS } from "./lib/config.js";

const cfg = getValidatedStagingConfig({ defaultStage: "baseline" });

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  stages: [
    { duration: cfg.profile.rampUp, target: cfg.profile.vus },
    { duration: cfg.profile.hold, target: cfg.profile.vus },
    { duration: cfg.profile.rampDown, target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1500", "p(99)<3000"],
  },
};

export default function () {
  const home = http.get(`${cfg.baseUrl}/`, {
    tags: { scenario: "product_browsing", route: "home" },
  });
  assertStatus(home, 200, "home");
  sleep(1.5);

  const slug = PRODUCT_SLUGS[(__VU + __ITER) % PRODUCT_SLUGS.length];
  const detail = http.get(`${cfg.baseUrl}/products/${slug}`, {
    tags: { scenario: "product_browsing", route: "product_detail" },
  });
  assertStatus(detail, 200, "product_detail");
  sleep(2);

  const privacy = http.get(`${cfg.baseUrl}/privacy-policy`, {
    tags: { scenario: "product_browsing", route: "privacy_policy" },
  });
  assertStatus(privacy, 200, "privacy_policy");
  sleep(1);
}

