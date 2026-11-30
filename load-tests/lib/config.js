import { check } from "k6";

export const PRODUCT_SLUGS = [
  "koala-swing",
  "montessori-inspired-swing",
  "play-gym",
  "balance-beam",
  "motherwood-cubes-and-planks",
  "motherwood-disc-swing",
  "hot-wheels-display-case",
  "doll-house",
];

export const LOAD_PROFILES = {
  smoke: { vus: 10, rampUp: "15s", hold: "30s", rampDown: "15s" },
  baseline: { vus: 50, rampUp: "30s", hold: "2m", rampDown: "30s" },
  stage1: { vus: 100, rampUp: "1m", hold: "3m", rampDown: "30s" },
  stage2: { vus: 250, rampUp: "1m", hold: "3m", rampDown: "30s" },
  stage3: { vus: 500, rampUp: "2m", hold: "5m", rampDown: "1m" },
  stage4: { vus: 1000, rampUp: "2m", hold: "5m", rampDown: "1m" },
  stage5: { vus: 2500, rampUp: "3m", hold: "5m", rampDown: "1m" },
  stage6: { vus: 5000, rampUp: "5m", hold: "5m", rampDown: "2m" },
  stage7: { vus: 10000, rampUp: "5m", hold: "5m", rampDown: "2m" },
};

const BLOCKED_PRODUCTION_HOSTS = [
  "motherwood-toys.vercel.app",
  "www.motherwood-toys.vercel.app",
];

function parseTargetUrl(rawUrl) {
  const match = String(rawUrl || "").match(/^(https?):\/\/([^/:?#]+)(?::(\d+))?(\/.*)?$/i);
  if (!match) {
    throw new Error("ABORT: STAGING_BASE_URL must be a valid http(s):// URL.");
  }
  return {
    protocol: match[1].toLowerCase(),
    hostname: match[2].toLowerCase(),
  };
}

/**
 * Validates staging base URL and safety gates before any k6 scenario executes.
 */
export function getValidatedStagingConfig({ defaultStage = "smoke" } = {}) {
  const baseUrl = String(__ENV.STAGING_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("ABORT: STAGING_BASE_URL is required (e.g., https://your-preview.vercel.app).");
  }

  if (__ENV.LOAD_TEST_STAGING_CONFIRMED !== "true") {
    throw new Error("ABORT: Set LOAD_TEST_STAGING_CONFIRMED=true to confirm non-production target.");
  }

  const { protocol, hostname } = parseTargetUrl(baseUrl);
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
  if (!isLocal && protocol !== "https") {
    throw new Error("ABORT: Remote STAGING_BASE_URL must use https://.");
  }

  if (
    BLOCKED_PRODUCTION_HOSTS.includes(hostname) ||
    hostname.endsWith(".motherwood-toys.vercel.app")
  ) {
    throw new Error(`ABORT: Production host (${hostname}) is strictly prohibited.`);
  }

  const allowedHost = String(__ENV.LOAD_TEST_ALLOWED_HOST || "").trim().toLowerCase();
  if (!allowedHost || allowedHost !== hostname) {
    throw new Error(
      `ABORT: LOAD_TEST_ALLOWED_HOST must match STAGING_BASE_URL hostname (${hostname}).`
    );
  }

  const stageName = String(__ENV.LOAD_TEST_STAGE || defaultStage).trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(LOAD_PROFILES, stageName)) {
    throw new Error(`ABORT: Unknown LOAD_TEST_STAGE "${stageName}".`);
  }
  const profile = LOAD_PROFILES[stageName];
  const maxVus = Number(__ENV.LOAD_TEST_MAX_VUS || profile.vus);
  if (!Number.isFinite(maxVus) || maxVus < 1) {
    throw new Error("ABORT: LOAD_TEST_MAX_VUS must be a positive integer.");
  }

  if (maxVus > 50 && __ENV.LOAD_TEST_LARGE_SCALE_APPROVED !== "true") {
    throw new Error(
      `ABORT: Requested ${maxVus} VUs exceeds 50-VU safe cap. Set LOAD_TEST_LARGE_SCALE_APPROVED=true after quota verification.`
    );
  }

  const maxDuration = String(__ENV.LOAD_TEST_MAX_DURATION || "15m");
  return { baseUrl, stageName, profile: { ...profile, vus: maxVus }, maxDuration };
}

export function getStagingRequestHeaders() {
  const bypass = String(__ENV.VERCEL_AUTOMATION_BYPASS_SECRET || "").trim();
  if (!bypass) {
    return {};
  }
  return {
    "x-vercel-protection-bypass": bypass,
  };
}

export function assertStatus(res, expectedStatuses, label) {
  const allowed = Array.isArray(expectedStatuses) ? expectedStatuses : [expectedStatuses];
  return check(res, {
    [`${label}: status in [${allowed.join(",")}]`]: (r) => allowed.includes(r.status),
  });
}

