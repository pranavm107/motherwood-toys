export const CLIENT_LOGIN_TIMEOUT_MS = 12000;

/**
 * Sends an admin login request with a 12-second timeout and safe error classification.
 * Never retries automatically.
 */
export async function submitAdminLogin({
  email,
  password,
  fetchImpl = fetch,
  timeoutMs = CLIENT_LOGIN_TIMEOUT_MS,
} = {}) {
  try {
    const res = await fetchImpl("/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      if (res.status === 401) {
        return { ok: false, error: "Invalid email or password." };
      }
      if (res.status === 429) {
        return {
          ok: false,
          error: "Too many login attempts. Please try again shortly.",
        };
      }
      if (res.status === 503) {
        return {
          ok: false,
          error: "Authentication service is temporarily unavailable.",
        };
      }
      if (res.status === 504) {
        return {
          ok: false,
          error: "Authentication timed out. Please try again.",
        };
      }
      return { ok: false, error: "Sign in failed." };
    }

    return { ok: true, user: data.user };
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return {
        ok: false,
        error: "Sign in timed out. Please try again.",
      };
    }
    return { ok: false, error: "Network error while signing in." };
  }
}
