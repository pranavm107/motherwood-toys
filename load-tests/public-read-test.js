import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus } from "./lib/config.js";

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
    http_req_duration: ["p(95)<1000", "p(99)<2500"],
  },
};

export default function () {
  const endpoints = [
    { path: "/api/settings", name: "api_settings" },
    { path: "/api/instagram", name: "api_instagram" },
    { path: "/api/workshops", name: "api_workshops" },
    { path: "/api/health/appwrite", name: "api_health" },
  ];

  for (const ep of endpoints) {
    const res = http.get(`${cfg.baseUrl}${ep.path}`, {
      tags: { scenario: "public_read", route: ep.name },
    });
    assertStatus(res, 200, ep.name);
    sleep(0.3);
  }

  if (__ENV.LOAD_TEST_WORKSHOP_SLUG) {
    const wsRes = http.get(
      `${cfg.baseUrl}/api/workshops/${encodeURIComponent(__ENV.LOAD_TEST_WORKSHOP_SLUG)}`,
      { tags: { scenario: "public_read", route: "api_workshop_detail" } }
    );
    assertStatus(wsRes, [200, 404], "api_workshop_detail");
  }

  sleep(1);
}

