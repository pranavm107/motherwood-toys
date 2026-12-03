import { cacheLife, cacheTag } from "next/cache";
import { listPublicInstagramPosts } from "./instagram.js";
import {
  getPublishedProductBySlug,
  getRelatedPublishedProducts,
  listPublishedProducts,
} from "./products.js";
import { getPublicWorkshopBySlug, listPublicWorkshops } from "./workshops.js";
import { APPWRITE_READ_TIMEOUTS, withReadTimeout } from "./readTimeout.js";

/**
 * Cached published products listing for storefront showcase and footer.
 * Throws on Appwrite errors or timeouts so transient failures are never cached.
 */
export async function getCachedPublishedProducts() {
  "use cache";
  cacheTag("products");
  cacheLife("minutes");
  return withReadTimeout(
    () => listPublishedProducts({ throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.products",
    }
  );
}

/**
 * Cached published product lookup for /products/[slug].
 * Throws on Appwrite errors or timeouts so transient failures are never cached.
 */
export async function getCachedPublishedProductBySlug(slug) {
  "use cache";
  const normalizedSlug = String(slug || "").trim();
  cacheTag("products", `product-${normalizedSlug}`);
  cacheLife("minutes");
  return withReadTimeout(
    () => getPublishedProductBySlug(normalizedSlug, { throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.productBySlug",
    }
  );
}

/**
 * Cached related published products lookup for /products/[slug].
 */
export async function getCachedRelatedPublishedProducts(
  productId,
  category = "",
  limit = 4
) {
  "use cache";
  const normalizedId = String(productId || "").trim();
  const normalizedCategory = String(category || "").trim();
  cacheTag("products");
  cacheLife("minutes");
  return withReadTimeout(
    () =>
      getRelatedPublishedProducts(normalizedId, normalizedCategory, {
        limit,
        throwOnError: true,
      }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.relatedProducts",
    }
  );
}

/**
 * Cached published Instagram posts for /api/instagram.
 * Throws on Appwrite errors or timeouts so transient failures are never cached as empty.
 */
export async function getCachedPublicInstagramPosts() {
  "use cache";
  cacheTag("instagram");
  cacheLife("minutes");
  return withReadTimeout(
    () => listPublicInstagramPosts({ throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.instagramPosts",
    }
  );
}

/**
 * Short-lived (30s) cached published workshops for /api/workshops.
 * Authoritative seat reservation remains atomic in Appwrite TablesDB transactions.
 */
export async function getCachedPublicWorkshops() {
  "use cache";
  cacheTag("workshops");
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return withReadTimeout(
    () => listPublicWorkshops({ throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.workshops",
    }
  );
}

/**
 * Short-lived (30s) cached published workshop lookup for /api/workshops/[id].
 * Throws on Appwrite errors or timeouts so transient failures are never cached.
 */
export async function getCachedPublicWorkshopBySlug(slug) {
  "use cache";
  const normalizedSlug = String(slug || "").trim();
  cacheTag("workshops", `workshop-${normalizedSlug}`);
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return withReadTimeout(
    () => getPublicWorkshopBySlug(normalizedSlug, { throwOnError: true }),
    {
      timeoutMs: APPWRITE_READ_TIMEOUTS.cachedPublicRead,
      operation: "cachedPublic.workshopBySlug",
    }
  );
}

