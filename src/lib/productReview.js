/**
 * Pure catalogue review and controlled-publishing validation helpers.
 * Derives review indicators from existing product fields without inventing
 * new Appwrite schema columns or mutating source values.
 */

export const UNRESOLVED_AGE_SKUS = new Set([
  "MW-KS001",
  "MW-MS001",
  "MW-BB001",
  "MW-PC001",
]);

export function evaluateProductReview(product) {
  if (!product) {
    return {
      technicalErrors: ["Product record is missing."],
      businessWarnings: [],
      missingFields: [],
      needsReview: false,
      hasMissingInfo: false,
      canPublish: false,
    };
  }

  const technicalErrors = [];
  const businessWarnings = [];
  const missingFields = [];

  const name = String(product.name ?? product.Name ?? "").trim();
  const code = String(product.code ?? product.productcode ?? "").trim();
  const slug = String(product.slug ?? "").trim();
  const category = String(product.category ?? "").trim();
  const price = Number(product.price);
  const description = String(product.description ?? "").trim();
  const shortDescription = String(product.shortDescription ?? "").trim();
  const images = Array.isArray(product.images) ? product.images : [];
  const primaryImage = images.find(
    (img) => img?.isPrimary || img?.imageType === "primary"
  );

  // Technical validation rules (block publishing)
  if (!name) technicalErrors.push("Product name is required.");
  if (!code) technicalErrors.push("SKU / product code is required.");
  if (!slug) technicalErrors.push("URL slug is required.");
  if (!category) technicalErrors.push("Category is required.");
  if (!Number.isFinite(price) || price < 0) {
    technicalErrors.push("A valid non-negative price is required.");
  }
  if (!description) technicalErrors.push("Full description is required.");
  if (!shortDescription) technicalErrors.push("Short description is required.");
  if (!primaryImage) {
    technicalErrors.push("At least one primary image is required before publishing.");
  } else if (!(primaryImage.url || primaryImage.src)) {
    technicalErrors.push("Primary image does not resolve to a valid public URL.");
  }

  // Missing optional presentation fields (informational / filter)
  if (!String(product.material ?? "").trim()) {
    missingFields.push("Material");
  }
  if (!String(product.dimensions ?? "").trim()) {
    missingFields.push("Dimensions");
  }
  if (!String(product.ageRecommendation ?? "").trim()) {
    missingFields.push("Age recommendation");
  }
  if (!Array.isArray(product.specs) || product.specs.length === 0) {
    missingFields.push("Structured specifications");
  }
  if (images.length < 2) {
    missingFields.push("Gallery image");
  }

  // Business review warnings (must be visibly flagged to admins)
  const ageVal = String(product.ageRecommendation ?? "").trim();
  const ageNote = String(product.ageNote ?? "").trim();
  const upperCode = code.toUpperCase();

  if (!ageVal && (UNRESOLVED_AGE_SKUS.has(upperCode) || ageNote)) {
    businessWarnings.push(
      ageNote
        ? `Age recommendation is unresolved: ${ageNote}`
        : "Age recommendation is unresolved and requires business confirmation."
    );
  } else if (!ageVal && upperCode === "MW-HW001") {
    businessWarnings.push(
      "Age recommendation remains intentionally empty (collectors of all ages)."
    );
  }

  if (Array.isArray(product.specConflicts)) {
    for (const note of product.specConflicts) {
      const trimmed = String(note || "").trim();
      if (trimmed && !businessWarnings.includes(trimmed)) {
        businessWarnings.push(trimmed);
      }
    }
  }

  return {
    technicalErrors,
    businessWarnings,
    missingFields,
    needsReview: businessWarnings.length > 0,
    hasMissingInfo: missingFields.length > 0,
    canPublish: technicalErrors.length === 0,
  };
}

export function matchesAdminStatusFilter(product, status) {
  if (!status || status === "All") return true;
  if (status === "published") return Boolean(product.isPublished);
  if (status === "draft") return !product.isPublished;
  if (status === "featured") return Boolean(product.featured);
  const review = evaluateProductReview(product);
  if (status === "missing_info") return review.hasMissingInfo;
  if (status === "needs_review") return review.needsReview;
  return true;
}

