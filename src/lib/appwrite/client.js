"use client";

import { Account, Client } from "appwrite";
import { appwriteClientConfig, validateClientConfig } from "./config";

validateClientConfig();

const client = new Client()
  .setEndpoint(appwriteClientConfig.endpoint)
  .setProject(appwriteClientConfig.projectId);

export const account = new Account(client);
export default client;
