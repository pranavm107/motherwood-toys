import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus } from "./lib/config.js";

if (__ENV.LOAD_TEST_ALLOW_WRITES !== "true") {
  throw new Error("ABORT: Set LOAD_TEST_ALLOW_WRITES=true to execute synthetic workshop registration tests.");
}

const workshopId = String(__ENV.LOAD_TEST_WORKSHOP_ID || "").trim();
if (!workshopId) {
  throw new Error("ABORT: LOAD_TEST_WORKSHOP_ID is required for workshop-registration-test.js.");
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
  const phoneDigits = String(8000000000 + ((__VU * 1000 + __ITER) % 999999999));

  const payload = JSON.stringify({
    customerName: `Synthetic Reg ${uniqueSuffix}`,
    phone: phoneDigits,
    email: `regtest-${uniqueSuffix}@example.invalid`,
    numberOfParticipants: 1,
    message: `Synthetic Phase 7 registration ${uniqueSuffix}`,
    idempotencyKey: `k6-idem-${uniqueSuffix}`,
  });

  const res = http.post(
    `${cfg.baseUrl}/api/workshops/${encodeURIComponent(workshopId)}/registrations`,
    payload,
    {
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": `k6-idem-${uniqueSuffix}`,
      },
      tags: { scenario: "workshop_registration", route: "api_workshop_reg_post" },
    }
  );

  // 201 = registered, 400/409 = full/duplicate, 429 = expected rate limit (5 / 15m per IP)
  assertStatus(res, [201, 400, 409, 429], "api_workshop_reg_post");
  sleep(2);
}

