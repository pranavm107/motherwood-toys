import { Client, TablesDB, Storage } from "node-appwrite";

const PRODUCTION_PROJECT_ID = "6b085df30022d4a6755e";
const EXPECTED_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";

const {
  RESTORE_APPWRITE_ENDPOINT: endpoint,
  RESTORE_APPWRITE_PROJECT_ID: projectId,
  RESTORE_APPWRITE_API_KEY: apiKey,
  RESTORE_APPWRITE_DATABASE_ID: databaseId,
  RESTORE_APPWRITE_BUCKET_ID: bucketId,
  NEXT_PUBLIC_APPWRITE_PROJECT_ID: productionProjectId,
} = process.env;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const expectedCounts = {
  products: 1,
  product_images: 1,
  enquiries: 1,
  workshops: 0,
  workshop_registrations: 0,
  instagram_posts: 0,
  site_settings: 0,
  enquiry_notes: 0,
};

async function main() {
  assert(endpoint === EXPECTED_ENDPOINT, "Unexpected Appwrite endpoint.");
  assert(projectId && projectId !== PRODUCTION_PROJECT_ID,
    "Production project or missing staging project.");
  assert(projectId !== productionProjectId,
    "Staging project matches production project.");
  assert(databaseId && databaseId !== "motherwood_database",
    "Production database or missing staging database.");
  assert(bucketId && bucketId !== "motherwood_media",
    "Production bucket or missing staging bucket.");
  assert(apiKey, "Missing staging API key.");

  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(apiKey);

  const tablesDB = new TablesDB(client);
  const storage = new Storage(client);

  console.log("STAGING RESTORE VERIFICATION");
  console.log("Project:", projectId);
  console.log("Database:", databaseId);
  console.log("Bucket:", bucketId);
  console.log("Mode: READ ONLY");

  await tablesDB.get({ databaseId });
  await storage.getBucket({ bucketId });

  console.log("\nDATABASE RECORD COUNTS");

  let totalRows = 0;

  for (const [tableId, expected] of Object.entries(expectedCounts)) {
    const result = await tablesDB.listRows({
      databaseId,
      tableId,
      total: true,
    });

    assert(
      result.total === expected,
      `${tableId}: expected ${expected} rows, found ${result.total}`
    );

    totalRows += result.total;
    console.log(`PASS ${tableId}: ${result.total}/${expected}`);
  }

  assert(totalRows === 3, `Expected 3 total rows, found ${totalRows}.`);

  console.log("\nSTORAGE FILE VERIFICATION");

  const result = await storage.listFiles({
    bucketId,
    total: true,
  });

  assert(result.total === 2,
    `Expected 2 restored files, found ${result.total}.`);

  const files = result.files;

  assert(files.length === result.total,
    "File listing is incomplete. Refusing to certify.");

  const privateFiles = files.filter((file) =>
    file.$id.startsWith("ref-")
  );

  const publicFiles = files.filter((file) =>
    !file.$id.startsWith("ref-")
  );

  assert(privateFiles.length === 1,
    `Expected 1 private reference file, found ${privateFiles.length}.`);

  assert(publicFiles.length === 1,
    `Expected 1 public media file, found ${publicFiles.length}.`);

  for (const file of files) {
    const metadata = await storage.getFile({
      bucketId,
      fileId: file.$id,
    });

    if (file.$id.startsWith("ref-")) {
      assert(
        metadata.$permissions.length === 0,
        "Private reference file has permissions. Security check failed."
      );
      console.log("PASS private reference file: permissions empty");
    } else {
      assert(
        metadata.$permissions.includes('read("any")'),
        "Public media file is missing public read permission."
      );
      console.log("PASS public media file: public read permission present");
    }
  }

  console.log("\nSTAGING RESTORE VERIFICATION PASSED");
  console.log("Tables: 8/8");
  console.log("Records: 3/3");
  console.log("Storage files: 2/2");
  console.log("Public media files: 1/1");
  console.log("Private reference files: 1/1");
  console.log("Production data modified: NO");
  console.log("Staging data modified: NO");
}

main().catch((error) => {
  console.error("\nSTAGING RESTORE VERIFICATION FAILED");
  console.error(error.message);
  process.exitCode = 1;
});
