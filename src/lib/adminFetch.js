export const DEFAULT_ADMIN_FETCH_TIMEOUT_MS = 10000;

/**
 * Shared client-side fetch helper for authenticated admin API calls.
 * Enforces a bounded wait period via AbortController, respects external
 * cancellation signals, and normalizes 401/403, 409, timeout, and network errors.
 */
export async function adminFetchJson(
  url,
  {
    method = "GET",
    body = undefined,
    signal = undefined,
    timeoutMs = DEFAULT_ADMIN_FETCH_TIMEOUT_MS,
    fetchImpl = fetch,
  } = {}
) {
  if (signal?.aborted) {
    return {
      ok: false,
      status: 0,
      aborted: true,
      error: "Request cancelled.",
    };
  }

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };

  if (signal) {
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timerId =
    Number.isFinite(timeoutMs) && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const init = {
      method,
      credentials: "same-origin",
      headers: {},
      signal: controller.signal,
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
        error:
          data.error ||
          "Administrator session expired. Please sign in again.",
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
  } catch (err) {
    if (externallyAborted || (err?.name === "AbortError" && !timedOut)) {
      return {
        ok: false,
        status: 0,
        aborted: true,
        error: "Request cancelled.",
      };
    }
    if (timedOut) {
      return {
        ok: false,
        status: 504,
        timedOut: true,
        error: "Request timed out while waiting for server response. Please retry.",
      };
    }
    return {
      ok: false,
      status: 0,
      networkError: true,
      error: "Network error. Please check your connection and try again.",
    };
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

