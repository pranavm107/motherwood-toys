import {
  getCachedPublishedProducts,
  getCachedPublicWorkshops,
} from "@/lib/appwrite/cachedPublic";
import { buildSitemapEntries, getSiteBaseUrl } from "@/lib/seo";

export default async function sitemap() {
  let products = [];
  let workshops = [];

  try {
    products = await getCachedPublishedProducts();
  } catch {
    products = [];
  }

  try {
    workshops = await getCachedPublicWorkshops();
  } catch {
    workshops = [];
  }

  return buildSitemapEntries({
    siteUrl: getSiteBaseUrl(),
    products,
    workshops,
  });
}

