import { cacheLife, cacheTag } from "next/cache";
import { getPublicSettings } from "./settings.js";

export async function getCachedPublicSettings() {
  "use cache";
  cacheTag("site-settings");
  cacheLife("minutes");
  return getPublicSettings();
}

