/**
 * Debounced, cancellable enquiry fetch controller with stale-response protection.
 */
export function createEnquiryFetchController({
  fetchImpl = fetch,
  debounceMs = 300,
  onSuccess,
  onError,
  onFinally,
} = {}) {
  let seq = 0;
  let activeController = null;
  let debounceTimer = null;

  function cancelPending() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  async function execute({
    page = 1,
    limit = 10,
    enquiryType = "ALL",
    status = "ALL",
    sort = "newest",
    search = "",
    includeSummary = true,
  } = {}) {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (activeController) {
      activeController.abort();
    }

    const currentSeq = ++seq;
    const controller = new AbortController();
    activeController = controller;

    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      enquiryType,
      status,
      sort,
      includeSummary: includeSummary ? "true" : "false",
    });
    const trimmed = String(search || "").trim();
    if (trimmed) {
      params.set("search", trimmed);
    }

    try {
      const res = await fetchImpl(`/api/admin/enquiries?${params.toString()}`, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (currentSeq !== seq) return null;

      if (!res.ok || !data.ok) {
        onError?.(data.error || "Unable to load enquiries.");
        return null;
      }

      onSuccess?.(data);
      return data;
    } catch (err) {
      if (err?.name === "AbortError" || currentSeq !== seq) {
        return null;
      }
      onError?.("Network error while loading enquiries.");
      return null;
    } finally {
      if (currentSeq === seq) {
        activeController = null;
        onFinally?.();
      }
    }
  }

  function scheduleSearch(options) {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    return new Promise((resolve) => {
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        execute(options).then(resolve);
      }, debounceMs);
    });
  }

  return {
    execute,
    scheduleSearch,
    cancelPending,
  };
}

