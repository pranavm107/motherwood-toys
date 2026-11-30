export const WORKSHOP_CATEGORIES = [
  "Carpentry Workshop",
  "Woodworking Workshop",
  "DIY Wooden Crafts",
  "Hands-on Learning",
  "Parent & Child Workshop",
];

export const PARENT_PARTICIPATION_OPTIONS = [
  { value: "with_parents", label: "Children with parents" },
  { value: "independent", label: "Independent participation" },
  { value: "both", label: "Both" },
];

export const PRICING_TYPE_OPTIONS = [
  { value: "per_child", label: "Per child" },
  { value: "per_session", label: "Per session" },
  { value: "child_parent_combo", label: "Child + Parent combo" },
  { value: "multi_pass", label: "Multi-pass (single batch)" },
];

export const PRICING_PACKAGE_PRESETS = [
  {
    id: "one_child",
    label: "One child",
    pricingType: "per_child",
    includedChildren: 1,
    includedAdults: 0,
    seatsPerUnit: 1,
  },
  {
    id: "one_child_seated_parent",
    label: "One child with one seated parent",
    pricingType: "child_parent_combo",
    includedChildren: 1,
    includedAdults: 1,
    seatsPerUnit: 2,
  },
  {
    id: "two_children_one_parent",
    label: "Two children with one parent",
    pricingType: "multi_pass",
    includedChildren: 2,
    includedAdults: 1,
    seatsPerUnit: 3,
  },
  {
    id: "two_children_two_parents",
    label: "Two children with two parents",
    pricingType: "multi_pass",
    includedChildren: 2,
    includedAdults: 2,
    seatsPerUnit: 4,
  },
  {
    id: "one_child_observer_adult",
    label: "One child with one observer adult",
    pricingType: "per_child",
    includedChildren: 1,
    includedAdults: 1,
    seatsPerUnit: 1,
  },
];

/**
 * Display-only breakdown helper for the admin pricing form.
 * Authoritative validation and calculations always occur on the server.
 */
export function computeDisplaySeatBreakdown({
  includedChildren = 1,
  includedAdults = 0,
  seatsPerUnit = 1,
}) {
  const c = Math.max(0, Math.round(Number(includedChildren) || 0));
  const a = Math.max(0, Math.round(Number(includedAdults) || 0));
  const s = Math.max(0, Math.round(Number(seatsPerUnit) || 0));
  const seatConsumingAdults = s - c;
  const observerAdults = a - seatConsumingAdults;
  const isValid =
    c + a >= 1 && s >= 1 && seatConsumingAdults >= 0 && observerAdults >= 0;

  return {
    includedChildren: c,
    includedAdults: a,
    seatConsumingAdults,
    observerAdults,
    seatsPerUnit: s,
    isValid,
  };
}

export function slugifyWorkshopTitle(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

export function formatInr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatWorkshopDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      dateStyle: "medium",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return String(iso);
  }
}

export function formatWorkshopDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return String(iso);
  }
}

export function toDateInputValue(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export function toDateTimeLocalValue(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

export async function adminApiRequest(
  url,
  { method = "GET", body = undefined, fetchImpl = fetch } = {}
) {
  try {
    const init = {
      method,
      credentials: "same-origin",
      headers: {},
    };
    if (body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const res = await fetchImpl(url, init);
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        unauthorized: true,
        error: data.error || "Administrator session expired. Please sign in again.",
        data,
      };
    }

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: res.status,
        conflict: res.status === 409,
        error: data.error || "Request failed. Please try again.",
        data,
      };
    }

    return { ok: true, status: res.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      networkError: true,
      error: "Network error. Please check your connection and try again.",
    };
  }
}

