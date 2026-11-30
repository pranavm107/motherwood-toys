import http from "k6/http";
import { sleep } from "k6";
import { getValidatedStagingConfig, assertStatus } from "./lib/config.js";

if (__ENV.LOAD_TEST_ALLOW_ADMIN !== "true") {
  throw new Error("ABORT: Set LOAD_TEST_ALLOW_ADMIN=true to execute admin login load tests.");
}

const adminEmail = String(__ENV.LOAD_TEST_ADMIN_EMAIL || "").trim();
const adminPassword = String(__ENV.LOAD_TEST_ADMIN_PASSWORD || "");
if (!adminEmail || !adminPassword) {
  throw new Error("ABORT: LOAD_TEST_ADMIN_EMAIL and LOAD_TEST_ADMIN_PASSWORD are required.");
}

const cfg = getValidatedStagingConfig({ defaultStage: "smoke" });
const maxVus = Math.min(cfg.profile.vus, Number(__ENV.LOAD_TEST_MAX_ADMIN_VUS || 5));

export const options = {
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  vus: maxVus,
  iterations: maxVus * 3,
  thresholds: {
    http_req_duration: ["p(95)<3000"],
  },
};

export default function () {
  const loginRes = http.post(
    `${cfg.baseUrl}/api/admin/auth/login`,
    JSON.stringify({ email: adminEmail, password: adminPassword }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { scenario: "admin_auth", route: "api_admin_login" },
    }
  );

  if (loginRes.status === 429) {
    assertStatus(loginRes, 429, "api_admin_login_ratelimited");
    sleep(2);
    return;
  }

  assertStatus(loginRes, 200, "api_admin_login");

  const adminRoutes = [
    { path: "/api/admin/overview", name: "api_admin_overview" },
    { path: "/api/admin/products?page=1&limit=8", name: "api_admin_products" },
    { path: "/api/admin/enquiries?page=1&limit=10", name: "api_admin_enquiries" },
    { path: "/api/admin/workshops?page=1&limit=10", name: "api_admin_workshops" },
  ];

  for (const r of adminRoutes) {
    const res = http.get(`${cfg.baseUrl}${r.path}`, {
      tags: { scenario: "admin_read", route: r.name },
    });
    assertStatus(res, 200, r.name);
    sleep(0.5);
  }

  sleep(1);
}

