import { Client, TablesDB, Storage, Users } from "node-appwrite";
import { appwriteConfig, validateServerConfig } from "./config.js";

export function getAppwriteServer() {
  validateServerConfig();

  const apiKey = process.env.APPWRITE_API_KEY;

  if (!apiKey) {
    throw new Error("Missing APPWRITE_API_KEY environment variable");
  }

  const client = new Client()
    .setEndpoint(appwriteConfig.endpoint)
    .setProject(appwriteConfig.projectId)
    .setKey(apiKey);

  return {
    client,
    tablesDB: new TablesDB(client),
    storage: new Storage(client),
    users: new Users(client),
  };
}

