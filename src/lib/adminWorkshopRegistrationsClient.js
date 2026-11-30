/**
 * Fetches workshop registrations for the admin modal with safe error classification.
 * Retains `currentRegistrations` if a refresh/search/filter request fails, and never
 * surfaces raw provider errors or internal stack traces.
 */
export async function fetchWorkshopRegistrations({
  workshopId,
  batchId = "",
  search = "",
  status = "ALL",
  cursor = "",
  limit = null,
  currentRegistrations = [],
  fetchImpl = fetch,
} = {}) {
  if (!workshopId) {
    return {
      ok: false,
      registrations: currentRegistrations,
      error: "Unable to load registrations right now.",
    };
  }

  const params = new URLSearchParams({ status: String(status || "ALL") });
  if (String(batchId || "").trim()) {
    params.set("batchId", String(batchId).trim());
  }
  if (String(search || "").trim()) {
    params.set("search", String(search).trim());
  }
  if (String(cursor || "").trim()) {
    params.set("cursor", String(cursor).trim());
  }
  if (limit !== null && limit !== undefined) {
    params.set("limit", String(limit));
  }

  try {
    const res = await fetchImpl(
      `/api/admin/workshops/${encodeURIComponent(workshopId)}/registrations?${params.toString()}`,
      { credentials: "same-origin" }
    );
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.ok || !Array.isArray(data.registrations)) {
      return {
        ok: false,
        registrations: currentRegistrations,
        error:
          res.status === 404
            ? "Workshop not found."
            : "Unable to load registrations. Please try again.",
      };
    }

    return {
      ok: true,
      registrations: data.registrations,
      summary: data.summary || null,
      nextCursor: data.nextCursor || null,
      hasMore: Boolean(data.hasMore),
      error: "",
    };
  } catch {
    return {
      ok: false,
      registrations: currentRegistrations,
      error: "Network error while loading registrations. Please try again.",
    };
  }
}

