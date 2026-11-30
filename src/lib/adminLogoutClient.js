export const CLIENT_LOGOUT_TIMEOUT_MS = 5000;

/**
 * Signs out the administrator via `/api/admin/auth/logout` with a bounded timeout.
 * Always clears local UI state and invokes `onRedirect("/admin/login")` in `finally`,
 * even if the network request fails or times out.
 */
export async function performAdminSignOut({
  fetchImpl = fetch,
  timeoutMs = CLIENT_LOGOUT_TIMEOUT_MS,
  onClearUser = null,
  onRedirect = null,
} = {}) {
  try {
    await fetchImpl("/api/admin/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    // Ignore network/timeout errors; local UI state and navigation must still reset.
  } finally {
    if (typeof onClearUser === "function") {
      onClearUser();
    }
    if (typeof onRedirect === "function") {
      onRedirect("/admin/login");
    }
  }
}

