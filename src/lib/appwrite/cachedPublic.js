import { cacheLife, cacheTag } from "next/cache";
import { listPublicInstagramPosts } from "./instagram.js";
import { getPublishedProductBySlug } from "./products.js";
import { listPublicWorkshops } from "./workshops.js";

/**
 * Cached published product lookup for /products/[slug].
 * Throws on Appwrite errors so transient failures are never cached.
 */
export async function getCachedPublishedProductBySlug(slug) {
  "use cache";
  const normalizedSlug = String(slug || "").trim();
  cacheTag("products", `product-${normalizedSlug}`);
  cacheLife("minutes");
  return getPublishedProductBySlug(normalizedSlug, { throwOnError: true });
}

/**
 * Cached published Instagram posts for /api/instagram.
 * Throws on Appwrite errors so transient failures are never cached as empty.
 */
export async function getCachedPublicInstagramPosts() {
  "use cache";
  cacheTag("instagram");
  cacheLife("minutes");
  return listPublicInstagramPosts({ throwOnError: true });
}

/**
 * Short-lived (30s) cached published workshops for /api/workshops.
 * Authoritative seat reservation remains atomic in Appwrite TablesDB transactions.
 */
export async function getCachedPublicWorkshops() {
  "use cache";
  cacheTag("workshops");
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return listPublicWorkshops({ throwOnError: true });
}

