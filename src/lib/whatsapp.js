/**
 * Reusable WhatsApp Conversion Utilities for MotherWood Toys
 * Official Business Number: +91 8754674344 (918754674344)
 */

const DEFAULT_WHATSAPP_NUMBER =
  (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "918754674344").replace(/\D/g, "");

export function getPublicSiteUrl() {
  return String(
    process.env.NEXT_PUBLIC_SITE_URL || "https://motherwood-toys.vercel.app"
  ).replace(/\/+$/, "");
}

export function getWhatsAppNumberDigits(numberOverride) {
  const raw =
    numberOverride !== undefined ? numberOverride : DEFAULT_WHATSAPP_NUMBER;
  return String(raw || "").replace(/\D/g, "");
}

export function getWhatsAppUrl(message, { number } = {}) {
  const digits = getWhatsAppNumberDigits(number);
  if (!digits) {
    return null;
  }
  const encoded = encodeURIComponent(
    message ||
      "Hello MotherWood Toys! I would like to know more about your handcrafted wooden toys."
  );
  return `https://wa.me/${digits}?text=${encoded}`;
}

export function getProductEnquiryUrl(product, { siteUrl, number } = {}) {
  if (!product) {
    return getWhatsAppUrl(undefined, { number });
  }
  const currency = product.currency || "₹";
  const numericPrice = Number(product.price);
  const lines = [
    "Hello MotherWood Toys! I would like to enquire about this handcrafted wooden creation:",
  ];
  if (product.name) lines.push(`• Product: ${product.name}`);
  if (product.code) lines.push(`• SKU: ${product.code}`);
  if (Number.isFinite(numericPrice) && numericPrice > 0) {
    lines.push(
      `• Listed Price: ${currency}${numericPrice.toLocaleString("en-IN")}`
    );
  }
  if (product.slug) {
    const baseUrl = String(siteUrl || getPublicSiteUrl()).replace(/\/+$/, "");
    lines.push(`• Product Link: ${baseUrl}/products/${encodeURIComponent(product.slug)}`);
  }
  lines.push(
    "",
    "Please share availability, lead time, and delivery details."
  );
  return getWhatsAppUrl(lines.join("\n"), { number });
}

export function getCustomDesignEnquiryUrl(details = {}) {
  const { name, whatsapp, category, description, budget, fileName } = details;
  const parts = ["Hello MotherWood Toys! I have a custom wooden creation in mind:"];
  if (name) parts.push(`• Name: ${name}`);
  if (whatsapp) parts.push(`• WhatsApp: ${whatsapp}`);
  if (category) parts.push(`• Category: ${category}`);
  if (budget) parts.push(`• Approximate Budget: ${budget}`);
  if (description) parts.push(`• Idea / Description: ${description}`);
  if (fileName) {
    parts.push(`• Reference Image: ${fileName} (I will attach this photo here)`);
  }
  parts.push("\nPlease let me know feasibility, pricing, and timeline.");
  return getWhatsAppUrl(parts.join("\n"));
}

export function getInstitutionalEnquiryUrl(type = "Institutional Play Space") {
  const message = `Hello MotherWood Toys! We are reaching out regarding ${type} (Montessori school / preschool / daycare / bulk order). Could we discuss requirements and pricing?`;
  return getWhatsAppUrl(message);
}

export function getWorkshopEnquiryUrl() {
  const message =
    "Hello MotherWood Toys! I would like to enquire about upcoming woodworking workshops for children and families.";
  return getWhatsAppUrl(message);
}

/**
 * Generates an administrator follow-up WhatsApp link targeting the customer's
 * stored phone number. Never includes internal admin notes.
 */
export function getCustomerFollowUpWhatsAppUrl({
  customerPhone,
  customerName,
  enquiryTypeLabel,
  productName,
  productCode,
  enquiryId,
}) {
  let digits = String(customerPhone || "").replace(/\D/g, "");
  if (digits.length === 10) {
    digits = `91${digits}`;
  }

  const subject = productName
    ? `${productName}${productCode ? ` (${productCode})` : ""}`
    : enquiryTypeLabel || "your enquiry";

  const ref = enquiryId ? ` [Ref: ${enquiryId.slice(-6).toUpperCase()}]` : "";

  const message = `Hello ${customerName || "there"}, thank you for reaching out to MotherWood Toys regarding ${subject}${ref}. We would love to continue the discussion and assist you with the next steps.`;
  const encoded = encodeURIComponent(message);

  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }

  return `https://wa.me/${digits}?text=${encoded}`;
}

/**
 * Generates an administrator follow-up WhatsApp link for a workshop registrant.
 * Never alters registration status or sends messages automatically.
 */
export function getWorkshopRegistrantWhatsAppUrl({
  customerPhone,
  customerName,
  workshopTitle,
  eventDate,
}) {
  let digits = String(customerPhone || "").replace(/\D/g, "");
  if (digits.length === 10) {
    digits = `91${digits}`;
  }

  const dateText = eventDate
    ? ` on ${new Date(eventDate).toLocaleDateString("en-IN", { dateStyle: "medium" })}`
    : "";

  const message = `Hello ${customerName || "there"}, this is MotherWood Toys regarding your registration for the "${workshopTitle || "Woodworking"}" workshop${dateText}. Please let us know if you have any questions ahead of the session!`;
  const encoded = encodeURIComponent(message);

  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }

  return `https://wa.me/${digits}?text=${encoded}`;
}

/**
 * Analytics-ready event tracker for WhatsApp enquiry interactions.
 */
export function trackWhatsAppEnquiry(source, label = "") {
  if (typeof window === "undefined") return;
  if (typeof window.gtag === "function") {
    window.gtag("event", "whatsapp_enquiry_click", {
      event_category: "conversion",
      event_label: label || source,
      enquiry_source: source,
    });
  }
  window.dispatchEvent(
    new CustomEvent("motherwood:whatsapp_enquiry", {
      detail: { source, label, timestamp: Date.now() },
    })
  );
}

