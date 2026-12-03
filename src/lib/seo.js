export function getSiteBaseUrl() {
  return String(
    process.env.NEXT_PUBLIC_SITE_URL || "https://motherwood-toys.vercel.app"
  ).replace(/\/+$/, "");
}

/**
 * Builds public sitemap entries strictly from published products and public workshops.
 * Never includes unpublished products, draft previews, or admin routes.
 */
export function buildSitemapEntries({
  siteUrl = getSiteBaseUrl(),
  products = [],
  workshops = [],
  now = new Date(),
} = {}) {
  const base = String(siteUrl || getSiteBaseUrl()).replace(/\/+$/, "");
  const entries = [
    {
      url: `${base}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${base}/workshops`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${base}/privacy-policy`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  for (const product of products || []) {
    if (!product || product.isPublished !== true || !product.slug) continue;
    if (product.slug === "__catalogue-empty__") continue;
    entries.push({
      url: `${base}/products/${encodeURIComponent(product.slug)}`,
      lastModified: product.$updatedAt ? new Date(product.$updatedAt) : now,
      changeFrequency: "weekly",
      priority: product.featured ? 0.9 : 0.8,
    });
  }

  for (const workshop of workshops || []) {
    if (!workshop || !workshop.slug) continue;
    entries.push({
      url: `${base}/workshops/${encodeURIComponent(workshop.slug)}`,
      lastModified: workshop.$updatedAt ? new Date(workshop.$updatedAt) : now,
      changeFrequency: "weekly",
      priority: 0.7,
    });
  }

  return entries;
}

