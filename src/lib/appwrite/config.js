export const appwriteClientConfig = {
  endpoint: process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT,
  projectId: process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID,
};

export const appwriteConfig = {
  ...appwriteClientConfig,
  databaseId: process.env.APPWRITE_DATABASE_ID,
  productsTableId: process.env.APPWRITE_PRODUCTS_TABLE_ID,
  productImagesTableId:
    process.env.APPWRITE_PRODUCT_IMAGES_TABLE_ID || "product_images",
  enquiriesTableId: process.env.APPWRITE_ENQUIRY_TABLE_ID || process.env.APPWRITE_ENQUIRIES_TABLE_ID || "enquiries",
  enquiryNotesTableId:
    process.env.APPWRITE_ENQUIRY_NOTES_TABLE_ID || "enquiry_notes",
  workshopsTableId: process.env.APPWRITE_WORKSHOPS_TABLE_ID || "workshops",
  workshopBatchesTableId:
    process.env.APPWRITE_WORKSHOP_BATCHES_TABLE_ID || "workshop_batches",
  workshopPricingOptionsTableId:
    process.env.APPWRITE_WORKSHOP_PRICING_OPTIONS_TABLE_ID ||
    "workshop_pricing_options",
  workshopRegistrationsTableId:
    process.env.APPWRITE_WORKSHOP_REGISTRATIONS_TABLE_ID ||
    "workshop_registrations",
  workshopImagesTableId:
    process.env.APPWRITE_WORKSHOP_IMAGES_TABLE_ID || "workshop_images",
  instagramPostsTableId:
    process.env.APPWRITE_INSTAGRAM_TABLE_ID || "instagram_posts",
  siteSettingsTableId:
    process.env.APPWRITE_SETTINGS_TABLE_ID || "site_settings",
  imagesBucketId: process.env.APPWRITE_IMAGES_BUCKET_ID,
};

export function validateClientConfig() {
  const required = ["endpoint", "projectId"];
  const missing = required.filter((key) => !appwriteClientConfig[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing Appwrite client configuration: ${missing.join(", ")}`
    );
  }
}

export function validateServerConfig() {
  const required = [
    "endpoint",
    "projectId",
    "databaseId",
    "productsTableId",
    "imagesBucketId",
  ];

  const missing = required.filter((key) => !appwriteConfig[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing Appwrite server configuration: ${missing.join(", ")}`
    );
  }
}
