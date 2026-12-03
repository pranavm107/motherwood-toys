/**
 * Pure presentation and fallback-resolution helpers shared by public storefront
 * pages, components, and tests. Contains no server-only or cache imports.
 */

export function classifyProductReadError(error) {
  if (!error) return "data_error";
  const msg = String(error.message || "").toLowerCase();
  if (
    error.code === "APPWRITE_READ_TIMEOUT" ||
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    msg.includes("timed out")
  ) {
    return "timeout";
  }

  const code = Number(error.code);
  if (
    code === 502 ||
    code === 503 ||
    code === 504 ||
    error.code === "ECONNREFUSED" ||
    error.code === "ENOTFOUND" ||
    error.code === "ETIMEDOUT" ||
    error.code === "ECONNRESET" ||
    error.name === "AppwriteException" ||
    error.name === "FetchError" ||
    msg.includes("fetch") ||
    msg.includes("network") ||
    msg.includes("socket")
  ) {
    return "connectivity_error";
  }

  return "data_error";
}

export function shouldAllowMockProductFallback(env = process.env) {
  return env?.NODE_ENV !== "production";
}

export async function resolvePublicCatalogueState({
  fetchProducts,
  fallbackProducts = [],
  env = process.env,
  onError = null,
}) {
  try {
    const items = await fetchProducts();
    if (!Array.isArray(items)) {
      throw new Error("Unexpected non-array products response.");
    }
    return {
      status: items.length > 0 ? "ok" : "empty",
      products: items,
      isFallback: false,
    };
  } catch (error) {
    const errorKind = classifyProductReadError(error);
    onError?.(error, errorKind);
    if (shouldAllowMockProductFallback(env)) {
      return {
        status: errorKind,
        products: Array.isArray(fallbackProducts) ? fallbackProducts : [],
        isFallback: true,
      };
    }
    return {
      status: errorKind,
      products: [],
      isFallback: false,
    };
  }
}

export async function resolvePublicProductDetailState({
  slug,
  fetchBySlug,
  fallbackBySlug = null,
  env = process.env,
  onError = null,
}) {
  try {
    const product = await fetchBySlug(slug);
    if (!product) {
      return { status: "not_found", product: null, isFallback: false };
    }
    return { status: "ok", product, isFallback: false };
  } catch (error) {
    const errorKind = classifyProductReadError(error);
    onError?.(error, errorKind);
    if (shouldAllowMockProductFallback(env)) {
      const fb = fallbackBySlug ? fallbackBySlug(slug) : null;
      return {
        status: errorKind,
        product: fb,
        isFallback: Boolean(fb),
      };
    }
    return { status: errorKind, product: null, isFallback: false };
  }
}

export const SHOWCASE_CATEGORIES = [
  {
    id: "Swings",
    label: "Swings",
    subtitle: "Indoor & outdoor movement",
    image: "/images/products/koala-swing/koala-swing-1.jpg",
    alt: "MotherWood handcrafted wooden swings",
    matchCodes: ["MW-KS001", "MW-MS001", "MW-DS001"],
    matchCategories: ["Swings & Movement"],
  },
  {
    id: "Baby Play",
    label: "Baby Play",
    subtitle: "Early sensory exploration",
    image: "/images/products/play-gym/play-gym-1.jpg",
    alt: "MotherWood Play Gym for babies",
    matchCodes: ["MW-PG001"],
    matchCategories: ["Infant & Sensory"],
  },
  {
    id: "Active Play",
    label: "Active Play",
    subtitle: "Balance & gross motor skills",
    image: "/images/products/balance-beam/balance-beam-1.jpg",
    alt: "MotherWood modular Balance Beam",
    matchCodes: ["MW-BB001", "MW-KS001", "MW-MS001", "MW-DS001"],
    matchCategories: ["Swings & Movement"],
  },
  {
    id: "Building & Learning",
    label: "Building & Learning",
    subtitle: "Open-ended spatial play",
    image: "/images/products/cubes-and-planks/cubes-and-planks-1.jpg",
    alt: "MotherWood Cubes & Planks building set",
    matchCodes: ["MW-PC001"],
    matchCategories: ["Open-Ended Building"],
  },
  {
    id: "Creative Products",
    label: "Creative Products",
    subtitle: "Pretend play & display",
    image: "/images/products/doll-house/doll-house-1.jpg",
    alt: "MotherWood Wooden Doll House and Display Case",
    matchCodes: ["MW-DH001", "MW-HW001"],
    matchCategories: ["Display & Pretend Play"],
  },
];

const KNOWN_SHOWCASE_CODES = new Set(
  SHOWCASE_CATEGORIES.flatMap((c) => c.matchCodes)
);

/**
 * Filters products for CollectionShowcase, preserving exact curated code
 * groupings for known catalogue SKUs while matching any new Appwrite products
 * by their category.
 */
export function filterShowcaseProducts(products, selectedCategory) {
  const list = Array.isArray(products) ? products : [];
  if (!selectedCategory || selectedCategory === "All") {
    return list;
  }

  const activeCategoryObj = SHOWCASE_CATEGORIES.find(
    (c) => c.id === selectedCategory
  );
  if (!activeCategoryObj) {
    return list.filter((p) => p.category === selectedCategory);
  }

  return list.filter((p) => {
    const code = String(p.code || "").trim();
    if (KNOWN_SHOWCASE_CODES.has(code)) {
      return activeCategoryObj.matchCodes.includes(code);
    }
    return activeCategoryObj.matchCategories.includes(p.category);
  });
}

/**
 * Builds fallback display specifications from scalar product fields when no
 * structured `specs` array is stored on the product row.
 */
export function buildScalarSpecs(product) {
  if (!product) return [];
  const specs = [];
  if (product.code) specs.push({ label: "Product Code", value: product.code });
  if (product.dimensions) specs.push({ label: "Dimensions", value: product.dimensions });
  if (product.material) specs.push({ label: "Material", value: product.material });
  if (product.weightCapacity) {
    specs.push({ label: "Weight Capacity", value: product.weightCapacity });
  }
  if (product.includes) specs.push({ label: "Includes", value: product.includes });
  if (product.finish) specs.push({ label: "Finish", value: product.finish });
  if (product.suitableFor) {
    specs.push({ label: "Suitable for", value: product.suitableFor });
  }
  if (product.ageRecommendation) {
    specs.push({ label: "Age Recommendation", value: product.ageRecommendation });
  }
  return specs;
}

/**
 * Resolves a public product detail view preferring Appwrite data when present
 * and falling back to local catalogue entries only when Appwrite fields/images
 * are missing. Never exposes internal-only fields (ageNote, specConflicts).
 */
export function mergeProductWithCatalogueFallback(appwriteProduct, catalogueProduct) {
  if (!appwriteProduct) {
    return catalogueProduct || null;
  }

  const appwriteImages = (appwriteProduct.images || [])
    .filter((img) => Boolean(img?.url || img?.src))
    .map((img) => ({
      $id: img.$id,
      src: img.url || img.src,
      alt: img.altText || img.alt || appwriteProduct.name || "",
      width: Number.isFinite(Number(img.width)) && Number(img.width) > 0 ? Number(img.width) : 1000,
      height: Number.isFinite(Number(img.height)) && Number(img.height) > 0 ? Number(img.height) : 1250,
    }));

  const images =
    appwriteImages.length > 0 ? appwriteImages : catalogueProduct?.images || [];

  const mergedScalars = {
    code: appwriteProduct.code || catalogueProduct?.code || "",
    dimensions: appwriteProduct.dimensions || catalogueProduct?.dimensions || "",
    material: appwriteProduct.material || catalogueProduct?.material || "",
    weightCapacity:
      appwriteProduct.weightCapacity || catalogueProduct?.weightCapacity || "",
    includes: appwriteProduct.includes || catalogueProduct?.includes || "",
    finish: appwriteProduct.finish || catalogueProduct?.finish || "",
    suitableFor: appwriteProduct.suitableFor || catalogueProduct?.suitableFor || "",
    ageRecommendation:
      appwriteProduct.ageRecommendation || catalogueProduct?.ageRecommendation || null,
  };

  const hasAppwriteSpecs =
    Array.isArray(appwriteProduct.specs) && appwriteProduct.specs.length > 0;
  const scalarSpecs = buildScalarSpecs(mergedScalars);
  const specs = hasAppwriteSpecs
    ? appwriteProduct.specs
    : catalogueProduct?.specs?.length
      ? catalogueProduct.specs
      : scalarSpecs;

  return {
    $id: appwriteProduct.$id,
    slug: appwriteProduct.slug || catalogueProduct?.slug || "",
    code: mergedScalars.code,
    name: appwriteProduct.name || catalogueProduct?.name || "",
    category: appwriteProduct.category || catalogueProduct?.category || "",
    price: Number(appwriteProduct.price ?? catalogueProduct?.price ?? 0),
    currency: appwriteProduct.currency || catalogueProduct?.currency || "₹",
    ageRecommendation: mergedScalars.ageRecommendation,
    dimensions: mergedScalars.dimensions,
    material: mergedScalars.material,
    weightCapacity: mergedScalars.weightCapacity,
    includes: mergedScalars.includes,
    finish: mergedScalars.finish,
    suitableFor: mergedScalars.suitableFor,
    shortDescription: appwriteProduct.shortDescription || "",
    description:
      appwriteProduct.description ||
      catalogueProduct?.description ||
      appwriteProduct.shortDescription ||
      "",
    images,
    specs,
  };
}
