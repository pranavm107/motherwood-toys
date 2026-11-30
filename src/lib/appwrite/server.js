import { Client, TablesDB, Storage, Users } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "./config.js";

let cachedServerBundle = null;
let cachedConfigKey = "";

export function getAppwriteServer() {
  validateServerConfig();

  const apiKey = process.env.APPWRITE_API_KEY;

  if (!apiKey) {
    throw new Error("Missing APPWRITE_API_KEY environment variable");
  }

  const configKey = `${appwriteConfig.endpoint}|${appwriteConfig.projectId}|${apiKey}`;
  if (cachedServerBundle && cachedConfigKey === configKey) {
    return cachedServerBundle;
  }

  const client = new Client()
    .setEndpoint(appwriteConfig.endpoint)
    .setProject(appwriteConfig.projectId)
    .setKey(apiKey);

  cachedConfigKey = configKey;
  cachedServerBundle = {
    client,
    tablesDB: new TablesDB(client),
    storage: new Storage(client),
    users: new Users(client),
  };

  return cachedServerBundle;
}

