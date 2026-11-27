import { Client } from "appwrite";
import { appwriteClientConfig, validateClientConfig } from "./appwrite/config";

validateClientConfig();

export const APPWRITE_ENDPOINT = appwriteClientConfig.endpoint;
export const APPWRITE_PROJECT_ID = appwriteClientConfig.projectId;
export const APPWRITE_PROJECT_NAME = "MotherWood Toys";

const client = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID);

export { client };

