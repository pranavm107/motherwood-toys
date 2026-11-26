/**
 * Reusable WhatsApp Conversion Utilities for MotherWood Toys
 * Official Business Number: +91 8754674344 (918754674344)
 */

const OFFICIAL_WHATSAPP_NUMBER =
  (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "918754674344").replace(/\D/g, "");

export function getWhatsAppUrl(message) {
  const encoded = encodeURIComponent(
    message ||
      "Hello MotherWood Toys! I would like to know more about your handcrafted wooden toys."
  );
  return `https://wa.me/${OFFICIAL_WHATSAPP_NUMBER}?text=${encoded}`;
}

export function getProductEnquiryUrl(product) {
  if (!product) {
    return getWhatsAppUrl();
  }
  const message = `Hello MotherWood Toys! I would like to enquire about:\n• Product: ${product.name}\n• Code: ${product.code}\n• Listed Price: ${product.currency}${product.price}\n\nPlease share availability and delivery details.`;
  return getWhatsAppUrl(message);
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

