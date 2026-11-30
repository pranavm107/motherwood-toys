import { Query } from "node-appwrite";

/**
 * Explicit registry of the 11 MotherWood Toys application tables included in backups.
 * Each entry maps a canonical manifest key to its environment override and default ID.
 */
export const BACKUP_TABLE_SPECS = [
  { key: "products", envVar: "APPWRITE_PRODUCTS_TABLE_ID", defaultId: "products" },
  {
    key: "product_images",
    envVar: "APPWRITE_PRODUCT_IMAGES_TABLE_ID",
    defaultId: "product_images",
  },
  {
    key: "enquiries",
    envVar: "APPWRITE_ENQUIRIES_TABLE_ID",
    altEnvVar: "APPWRITE_ENQUIRY_TABLE_ID",
    defaultId: "enquiries",
  },
  { key: "workshops", envVar: "APPWRITE_WORKSHOPS_TABLE_ID", defaultId: "workshops" },
  {
    key: "workshop_batches",
    envVar: "APPWRITE_WORKSHOP_BATCHES_TABLE_ID",
    defaultId: "workshop_batches",
  },
  {
    key: "workshop_pricing_options",
    envVar: "APPWRITE_WORKSHOP_PRICING_OPTIONS_TABLE_ID",
    defaultId: "workshop_pricing_options",
  },
  {
    key: "workshop_registrations",
    envVar: "APPWRITE_WORKSHOP_REGISTRATIONS_TABLE_ID",
    defaultId: "workshop_registrations",
  },
  {
    key: "workshop_images",
    envVar: "APPWRITE_WORKSHOP_IMAGES_TABLE_ID",
    defaultId: "workshop_images",
  },
  {
    key: "instagram_posts",
    envVar: "APPWRITE_INSTAGRAM_TABLE_ID",
    defaultId: "instagram_posts",
  },
  {
    key: "site_settings",
    envVar: "APPWRITE_SETTINGS_TABLE_ID",
    defaultId: "site_settings",
  },
  {
    key: "enquiry_notes",
    envVar: "APPWRITE_ENQUIRY_NOTES_TABLE_ID",
    defaultId: "enquiry_notes",
  },
];

/**
 * Resolves and validates the configured backup table registry.
 * Rejects missing/empty table names and duplicate table IDs.
 */
export function getBackupTablesConfig(env = process.env) {
  const tables = [];
  const seenIds = new Set();

  for (const spec of BACKUP_TABLE_SPECS) {
    const raw =
      (spec.altEnvVar && env[spec.altEnvVar]) ??
      env[spec.envVar] ??
      spec.defaultId;
    const tableId = String(raw || "").trim();

    if (!tableId) {
      throw new Error(
        `Invalid backup table configuration: "${spec.key}" (${spec.envVar}) is empty.`
      );
    }

    if (seenIds.has(tableId)) {
      throw new Error(
        `Duplicate backup table ID "${tableId}" detected in table registry.`
      );
    }

    seenIds.add(tableId);
    tables.push({
      manifestKey: spec.key,
      tableId,
    });
  }

  return tables;
}

/**
 * Verifies that every configured table exists and is readable in Appwrite
 * before starting a backup export.
 */
export async function validateBackupTablesExist(tablesDB, databaseId, tables) {
  for (const entry of tables) {
    const tableId = typeof entry === "string" ? entry : entry.tableId;
    try {
      await tablesDB.listRows({
        databaseId,
        tableId,
        queries: [Query.limit(1)],
        total: false,
      });
    } catch (error) {
      const code = Number(error?.code ?? error?.status ?? error?.response?.status);
      if (code === 404) {
        throw new Error(
          `Configured backup table "${tableId}" does not exist in database "${databaseId}".`
        );
      }
      throw error;
    }
  }
  return true;
}

