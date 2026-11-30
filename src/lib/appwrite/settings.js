import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "./config.js";
import { getAppwriteServer } from "./server.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEFAULT_BUSINESS_HOURS = {
  monday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  tuesday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  wednesday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  thursday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  friday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  saturday: { open: "10:00 AM", close: "06:00 PM", closed: false },
  sunday: { open: "", close: "", closed: true },
};

export const SETTINGS_DEFINITIONS = {
  // A. Business Information
  business_name: {
    type: "string",
    maxLength: 100,
    required: true,
    public: true,
    defaultValue: "MotherWood Toys",
    description: "Official brand name",
  },
  founder_name: {
    type: "string",
    maxLength: 100,
    required: true,
    public: true,
    defaultValue: "Bharathi",
    description: "Founder name",
  },
  business_email: {
    type: "email",
    maxLength: 150,
    required: false,
    public: true,
    defaultValue: "",
    description: "Public business contact email",
  },
  business_phone: {
    type: "phone",
    maxLength: 30,
    required: false,
    public: true,
    defaultValue: "+91 87546 74344",
    description: "Public business phone number",
  },
  whatsapp_number: {
    type: "phone",
    maxLength: 20,
    required: true,
    public: true,
    defaultValue: "918754674344",
    description: "Official WhatsApp Business number (digits with country code)",
  },
  business_address: {
    type: "string",
    maxLength: 300,
    required: false,
    public: true,
    defaultValue: "",
    description: "Studio or workshop street address",
  },
  business_location: {
    type: "string",
    maxLength: 120,
    required: false,
    public: true,
    defaultValue: "",
    description: "City / region label",
  },

  // B. Social Media
  instagram_url: {
    type: "url",
    maxLength: 300,
    required: false,
    public: true,
    defaultValue: "https://www.instagram.com/motherwood_toys/",
    description: "Official Instagram profile URL",
  },
  facebook_url: {
    type: "url",
    maxLength: 300,
    required: false,
    public: true,
    defaultValue: "",
    description: "Official Facebook page URL",
  },
  youtube_url: {
    type: "url",
    maxLength: 300,
    required: false,
    public: true,
    defaultValue: "",
    description: "Official YouTube channel URL",
  },

  // C. Homepage Content
  announcement_text: {
    type: "string",
    maxLength: 200,
    required: false,
    public: true,
    defaultValue: "",
    description: "Top-of-page announcement banner text",
  },
  announcement_enabled: {
    type: "boolean",
    required: false,
    public: true,
    defaultValue: false,
    description: "Show or hide homepage announcement banner",
  },
  hero_heading: {
    type: "string",
    maxLength: 120,
    required: true,
    public: true,
    defaultValue: "Little Hands. Big Imagination.",
    description: "Homepage hero main headline",
  },
  hero_description: {
    type: "string",
    maxLength: 320,
    required: true,
    public: true,
    defaultValue:
      "Thoughtfully handcrafted wooden toys that inspire movement, creativity and meaningful play.",
    description: "Homepage hero supporting copy",
  },
  primary_cta_text: {
    type: "string",
    maxLength: 60,
    required: true,
    public: true,
    defaultValue: "Explore Our Collection",
    description: "Hero primary button text",
  },
  primary_cta_url: {
    type: "cta_url",
    maxLength: 200,
    required: true,
    public: true,
    defaultValue: "#collection",
    description: "Hero primary button destination",
  },
  secondary_cta_text: {
    type: "string",
    maxLength: 60,
    required: true,
    public: true,
    defaultValue: "Create Your Custom Design",
    description: "Hero secondary button text",
  },
  secondary_cta_url: {
    type: "cta_url",
    maxLength: 200,
    required: true,
    public: true,
    defaultValue: "#custom-creations",
    description: "Hero secondary button destination",
  },

  // D. Business Hours
  business_hours: {
    type: "json",
    maxLength: 2000,
    required: false,
    public: true,
    defaultValue: DEFAULT_BUSINESS_HOURS,
    description: "Weekly opening hours JSON",
  },
  show_business_hours: {
    type: "boolean",
    required: false,
    public: true,
    defaultValue: false,
    description: "Display business hours in footer",
  },

  // E. Footer Content
  footer_description: {
    type: "string",
    maxLength: 400,
    required: true,
    public: true,
    defaultValue:
      "Handcrafted solid wood toys founded by Bharathi. Designed to inspire movement, imagination, and meaningful play for families and growing minds.",
    description: "Footer brand summary",
  },
  copyright_text: {
    type: "string",
    maxLength: 150,
    required: true,
    public: true,
    defaultValue: "© 2026 MotherWood Toys. All rights reserved.",
    description: "Footer copyright line",
  },

  // F. SEO Settings
  seo_title: {
    type: "string",
    maxLength: 120,
    required: true,
    public: true,
    defaultValue: "MotherWood Toys | Where Dreams Take Shape",
    description: "Default website <title>",
  },
  seo_description: {
    type: "string",
    maxLength: 320,
    required: true,
    public: true,
    defaultValue:
      "Thoughtfully handcrafted wooden toys that inspire movement, creativity and meaningful play. Montessori-inspired swings, play gyms, balance beams, custom creations, and woodworking workshops.",
    description: "Default meta description",
  },
  og_title: {
    type: "string",
    maxLength: 120,
    required: true,
    public: true,
    defaultValue: "MotherWood Toys — Handcrafted Wooden Toys",
    description: "Open Graph share title",
  },
  og_description: {
    type: "string",
    maxLength: 320,
    required: true,
    public: true,
    defaultValue:
      "Thoughtfully handcrafted wooden toys that inspire movement, creativity and meaningful play.",
    description: "Open Graph share description",
  },
};

export function getDefaultSettings() {
  const defaults = {};
  for (const [key, def] of Object.entries(SETTINGS_DEFINITIONS)) {
    defaults[key] = def.defaultValue;
  }
  return defaults;
}

export function isValidSafeExternalUrl(rawUrl) {
  const str = String(rawUrl || "").trim();
  if (!str) return true;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === "https:") return true;
    if (
      process.env.NODE_ENV !== "production" &&
      parsed.protocol === "http:" &&
      parsed.hostname === "localhost"
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isValidCtaUrl(rawUrl) {
  const str = String(rawUrl || "").trim();
  if (!str) return false;
  if (str.startsWith("#") || str.startsWith("/")) {
    return !str.startsWith("//");
  }
  return isValidSafeExternalUrl(str);
}

function validateAndSerializeSetting(key, rawValue) {
  const def = SETTINGS_DEFINITIONS[key];
  if (!def) {
    throw new Error(`Unsupported setting key: ${key}`);
  }

  if (def.type === "boolean") {
    const boolVal =
      typeof rawValue === "boolean"
        ? rawValue
        : String(rawValue).toLowerCase() === "true";
    return {
      parsed: boolVal,
      serialized: boolVal ? "true" : "false",
      description: def.description,
    };
  }

  if (def.type === "json") {
    let obj = rawValue;
    if (typeof rawValue === "string") {
      try {
        obj = JSON.parse(rawValue);
      } catch {
        throw new Error(`Invalid JSON for ${key}.`);
      }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      throw new Error(`${key} must be a valid object.`);
    }
    const serialized = JSON.stringify(obj);
    if (serialized.length > def.maxLength) {
      throw new Error(`${key} exceeds maximum length.`);
    }
    return { parsed: obj, serialized, description: def.description };
  }

  const str = String(rawValue ?? "").trim();

  if (def.required && !str) {
    throw new Error(`${key} is required.`);
  }

  if (def.maxLength && str.length > def.maxLength) {
    throw new Error(`${key} must be ${def.maxLength} characters or fewer.`);
  }

  if (def.type === "email" && str && !EMAIL_REGEX.test(str)) {
    throw new Error("Please enter a valid business email address.");
  }

  if (def.type === "phone" && str) {
    const digits = str.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      throw new Error(`Please enter a valid phone number for ${key}.`);
    }
  }

  if (def.type === "url" && str && !isValidSafeExternalUrl(str)) {
    throw new Error(`URL for ${key} must use HTTPS.`);
  }

  if (def.type === "cta_url" && !isValidCtaUrl(str)) {
    throw new Error(
      `URL for ${key} must be a relative path (/...), anchor (#...), or HTTPS URL.`
    );
  }

  return { parsed: str, serialized: str, description: def.description };
}

function parseStoredValue(key, rawValue) {
  const def = SETTINGS_DEFINITIONS[key];
  if (!def) return rawValue;

  if (def.type === "boolean") {
    return String(rawValue).toLowerCase() === "true";
  }

  if (def.type === "json") {
    try {
      const parsed = JSON.parse(rawValue);
      return parsed && typeof parsed === "object" ? parsed : def.defaultValue;
    } catch {
      return def.defaultValue;
    }
  }

  if (def.type === "url" && rawValue && !isValidSafeExternalUrl(rawValue)) {
    return def.defaultValue;
  }

  if (def.type === "cta_url" && rawValue && !isValidCtaUrl(rawValue)) {
    return def.defaultValue;
  }

  return rawValue ?? def.defaultValue;
}

export async function getAllSettings({ throwOnError = false } = {}) {
  const settings = getDefaultSettings();

  try {
    const { tablesDB } = getAppwriteServer();
    const res = await tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: appwriteConfig.siteSettingsTableId,
      queries: [Query.limit(100)],
      total: false,
    });

    for (const row of res.rows || []) {
      const key = row.settingKey;
      if (key && Object.hasOwn(SETTINGS_DEFINITIONS, key)) {
        settings[key] = parseStoredValue(key, row.settingValue);
      }
    }
  } catch (error) {
    if (throwOnError) throw error;
    // Graceful fallback to verified defaults if Appwrite is unavailable
  }

  return settings;
}

export async function getPublicSettings({ throwOnError = false } = {}) {
  const all = await getAllSettings({ throwOnError });
  const publicOnly = {};
  for (const [key, def] of Object.entries(SETTINGS_DEFINITIONS)) {
    if (def.public) {
      publicOnly[key] = all[key];
    }
  }
  return publicOnly;
}

export function getDefaultPublicSettings() {
  const defaults = getDefaultSettings();
  const publicOnly = {};
  for (const [key, def] of Object.entries(SETTINGS_DEFINITIONS)) {
    if (def.public) {
      publicOnly[key] = defaults[key];
    }
  }
  return publicOnly;
}

export async function upsertAdminSettings(updates) {
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    throw new Error("Settings payload must be an object.");
  }

  const entries = Object.entries(updates);
  if (entries.length === 0) {
    throw new Error("No settings provided.");
  }

  // Validate every key before mutating any record
  const validated = [];
  for (const [key, rawValue] of entries) {
    const { serialized, description } = validateAndSerializeSetting(
      key,
      rawValue
    );
    validated.push({ key, serialized, description });
  }

  const { tablesDB } = getAppwriteServer();

  // Fetch existing rows once to map settingKey -> $id
  const existingRes = await tablesDB.listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: appwriteConfig.siteSettingsTableId,
    queries: [Query.limit(100)],
    total: false,
  });

  const existingByKey = new Map();
  for (const row of existingRes.rows || []) {
    if (row.settingKey) existingByKey.set(row.settingKey, row.$id);
  }

  for (const item of validated) {
    const existingId = existingByKey.get(item.key);
    if (existingId) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.siteSettingsTableId,
        rowId: existingId,
        data: {
          settingValue: item.serialized,
          description: item.description,
        },
      });
    } else {
      await tablesDB.createRow({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.siteSettingsTableId,
        rowId: ID.unique(),
        data: {
          settingKey: item.key,
          settingValue: item.serialized,
          description: item.description,
        },
      });
    }
  }

  return getAllSettings();
}

