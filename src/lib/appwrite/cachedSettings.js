import { cacheLife, cacheTag } from "next/cache";
import { getPublicSettings } from "./settings.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";

/**
 * Cached public settings for layout, privacy policy, and /api/settings.
 * Throws on Appwrite errors or timeouts so transient failures are never cached as defaults.
 */
export async function getCachedPublicSettings() {
  "use cache";
  cacheTag("site-settings");
  cacheLife("minutes");
  return withReadTimeout(
    () => getPublicSettings({ throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedSettings.publicSettings",
    }
  );
}

