import fs from "node:fs";
import { Client, TablesDB } from "node-appwrite";

const PRODUCTION_PROJECT_ID = "6b085df30022d4a6755e";
const PRODUCTION_DATABASE_ID = "motherwood_database";
const EXPORT_PATH = "reports/production-schema-export.json";

const {
  RESTORE_APPWRITE_ENDPOINT: endpoint,
  RESTORE_APPWRITE_PROJECT_ID: projectId,
  RESTORE_APPWRITE_API_KEY: apiKey,
  RESTORE_APPWRITE_DATABASE_ID: databaseId,
} = process.env;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(endpoint === "https://sgp.cloud.appwrite.io/v1",
  "Unexpected Appwrite endpoint. Aborting.");

assert(projectId && projectId !== PRODUCTION_PROJECT_ID,
  "Production project or missing staging project. Aborting.");

assert(databaseId && databaseId !== PRODUCTION_DATABASE_ID,
  "Production database or missing staging database. Aborting.");

assert(apiKey, "Missing staging API key.");

assert(fs.existsSync(EXPORT_PATH), "Production schema export not found.");

const schema = JSON.parse(fs.readFileSync(EXPORT_PATH, "utf8"));

assert(Array.isArray(schema.tables) && schema.tables.length === 8,
  "Expected exactly eight exported tables.");

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey);

const db = new TablesDB(client);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForStatus(fetchItems, label) {
  const deadline = Date.now() + 180000;

  while (Date.now() < deadline) {
    const items = await fetchItems();
    const pending = items.filter((item) => item.status !== "available");

    if (pending.length === 0) return;

    if (pending.some((item) => item.status === "failed")) {
      throw new Error(`${label}: Appwrite reported a failed status.`);
    }

    await sleep(3000);
  }

  throw new Error(`${label}: timed out waiting for available status.`);
}

function columnArgs(column) {
  const common = {
    databaseId,
    tableId: currentTableId,
    key: column.key,
    required: column.required,
    description: column.description || "",
    array: column.array ?? false,
  };

  switch (column.type) {
    case "varchar":
      return db.createVarcharColumn({
        ...common,
        size: column.size,
        encrypt: column.encrypt ?? false,
        ...(column.default != null ? { xdefault: column.default } : {}),
      });

    case "text":
      return db.createTextColumn({
        ...common,
        encrypt: column.encrypt ?? false,
        ...(column.default != null ? { xdefault: column.default } : {}),
      });

    case "integer":
      assert(
        column.min === "-9223372036854775808" &&
        column.max === "9223372036854775807",
        `Unexpected integer bounds for ${column.key}.`
      );

      return db.createIntegerColumn({
        ...common,
        ...(column.default != null ? { xdefault: column.default } : {}),
      });

    case "boolean":
      return db.createBooleanColumn({
        ...common,
        ...(column.default != null ? { xdefault: column.default } : {}),
      });

    case "datetime":
      return db.createDatetimeColumn({
        ...common,
        ...(column.default != null ? { xdefault: column.default } : {}),
      });

    default:
      throw new Error(
        `Unsupported column type "${column.type}" in ${column.key}.`
      );
  }
}

function normalizeColumns(columns) {
  return columns
    .map(({ key, type, required, size, array }) => ({
      key, type, required, size: size ?? null, array: array ?? false,
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function normalizeIndexes(indexes) {
  return indexes
    .map(({ key, type, columns, orders }) => ({
      key,
      type,
      columns,
      orders: orders ?? [],
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

let currentTableId = "";

async function main() {
  console.log("Staging project:", projectId);
  console.log("Staging database:", databaseId);
  console.log("Production project protection: ACTIVE");

  const existing = await db.listTables({ databaseId });

  assert(
    existing.tables.length === 0,
    `Staging database is not empty (${existing.tables.length} tables). No changes made.`
  );

  console.log("\nCreating schema...");

  for (const table of schema.tables) {
    currentTableId = table.$id;

    console.log(`\nCreating table: ${table.name} (${currentTableId})`);

    await db.createTable({
      databaseId,
      tableId: currentTableId,
      name: table.name,
      permissions: [],
      rowSecurity: table.rowSecurity ?? false,
      enabled: table.enabled ?? true,
      description: table.description || "",
    });

    for (const column of table.columns) {
      await columnArgs(column);

      await waitForStatus(
        async () => {
          const result = await db.listColumns({
            databaseId,
            tableId: currentTableId,
          });
          return result.columns.filter((item) => item.key === column.key);
        },
        `${currentTableId}.${column.key}`
      );

      console.log(`  Column created: ${column.key}`);
    }

    for (const index of table.indexes) {
      await db.createIndex({
        databaseId,
        tableId: currentTableId,
        key: index.key,
        type: index.type,
        columns: index.columns,
        orders: index.orders,
        ...(index.lengths ? { lengths: index.lengths } : {}),
        description: index.description || "",
      });

      await waitForStatus(
        async () => {
          const result = await db.listIndexes({
            databaseId,
            tableId: currentTableId,
          });
          return result.indexes.filter((item) => item.key === index.key);
        },
        `${currentTableId}.${index.key}`
      );

      console.log(`  Index created: ${index.key}`);
    }
  }

  console.log("\nVerifying complete staging schema...");

  const actualTables = await db.listTables({ databaseId });

  assert(
    actualTables.tables.length === schema.tables.length,
    `Table count mismatch: expected ${schema.tables.length}, found ${actualTables.tables.length}.`
  );

  let totalColumns = 0;
  let totalIndexes = 0;

  for (const expected of schema.tables) {
    const actual = actualTables.tables.find(
      (item) => item.$id === expected.$id
    );

    assert(actual, `Missing table: ${expected.$id}`);
    assert(actual.name === expected.name, `Name mismatch: ${expected.$id}`);
    assert(actual.rowSecurity === expected.rowSecurity,
      `Row security mismatch: ${expected.$id}`);
    assert(actual.enabled === expected.enabled,
      `Enabled setting mismatch: ${expected.$id}`);

    const columnsResult = await db.listColumns({
      databaseId,
      tableId: expected.$id,
    });

    const indexesResult = await db.listIndexes({
      databaseId,
      tableId: expected.$id,
    });

    assert(
      JSON.stringify(normalizeColumns(columnsResult.columns)) ===
      JSON.stringify(normalizeColumns(expected.columns)),
      `Column schema mismatch: ${expected.$id}`
    );

    assert(
      JSON.stringify(normalizeIndexes(indexesResult.indexes)) ===
      JSON.stringify(normalizeIndexes(expected.indexes)),
      `Index schema mismatch: ${expected.$id}`
    );

    totalColumns += columnsResult.columns.length;
    totalIndexes += indexesResult.indexes.length;

    console.log(
      `  VERIFIED ${expected.$id}: ${columnsResult.columns.length} columns, ${indexesResult.indexes.length} indexes`
    );
  }

  assert(totalColumns === 61, `Expected 61 columns, found ${totalColumns}.`);
  assert(totalIndexes === 28, `Expected 28 indexes, found ${totalIndexes}.`);

  console.log("\nSTAGING SCHEMA VERIFICATION PASSED");
  console.log(`Tables: ${actualTables.tables.length}/8`);
  console.log(`Columns: ${totalColumns}/61`);
  console.log(`Indexes: ${totalIndexes}/28`);
  console.log("Production database was not accessed.");
  console.log("No production records were modified.");
}

main().catch((error) => {
  console.error("\nSTAGING SCHEMA RECREATION FAILED");
  console.error(error.message);
  process.exitCode = 1;
});
