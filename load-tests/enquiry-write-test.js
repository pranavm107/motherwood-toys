import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus } from "./lib/config.js";

if (__ENV.LOAD_TEST_ALLOW_WRITES !== "true") {
  throw new Error("ABORT: Set LOAD_TEST_ALLOW_WRITES=true to execute synthetic enquiry write tests.");
}

const cfg = getValidatedStagingConfig({ defaultStage: "smoke" });
const maxVus = Math.min(cfg.profile.vus, Number(__ENV.LOAD_TEST_MAX_WRITE_VUS || 10));

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  stages: [
    { duration: "10s", target: maxVus },
    { duration: "20s", target: maxVus },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<3000"],
  },
};

export default function () {
  const uniqueSuffix = `${Date.now()}-${__VU}-${__ITER}`;
  const phoneDigits = String(9000000000 + ((__VU * 1000 + __ITER) % 999999999));

  const payload = JSON.stringify({
    customerName: `Synthetic LoadTest ${uniqueSuffix}`,
    phone: phoneDigits,
    email: `loadtest-${uniqueSuffix}@example.invalid`,
    enquiryType: "GENERAL",
    message: `Synthetic Phase 7 enquiry test payload ${uniqueSuffix}.`,
    source: "k6-load-test",
  });

  const res = http.post(`${cfg.baseUrl}/api/enquiries`, payload, {
    headers: { "Content-Type": "application/json" },
    tags: { scenario: "enquiry_write", route: "api_enquiries_post" },
  });

  // 201 = created, 429 = expected Upstash sliding-window rate limit (5 / 15m per IP)
  assertStatus(res, [201, 429], "api_enquiries_post");
  sleep(2);
}

