#!/usr/bin/env node
/**
 * MotherWood Toys — Google Drive OAuth 2.0 Setup Helper
 *
 * Launches a local OAuth 2.0 flow on http://localhost:3000/oauth2callback
 * with scope https://www.googleapis.com/auth/drive.file, obtains a refresh
 * token, and creates (or reuses) the application-owned "MotherWood Backups"
 * folder plus daily/ and monthly/ subfolders.
 *
 * Usage:
 *   node --env-file=.env.local scripts/google-drive-auth.mjs
 */

import crypto from "node:crypto";
import http from "node:http";
import { google } from "googleapis";
import { logger, sanitizeError } from "../src/lib/logger.js";
import {
  createOAuth2Client,
  DRIVE_SCOPE,
  ensureRootBackupFolder,
  ensureSubfolder,
  parseOAuthClientConfig,
} from "../src/lib/backup/googleDrive.mjs";

const REDIRECT_URI = "http://localhost:3000/oauth2callback";
const PORT = 3000;

export function buildAuthorizationUrl(oauth2Client, state) {
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [DRIVE_SCOPE],
    state,
  });
}

export async function runOAuthSetup() {
  const { clientId, clientSecret } = parseOAuthClientConfig(process.env, {
    requireRefreshToken: false,
    requireFolderId: false,
  });

  const oauth2Client = createOAuth2Client({
    clientId,
    clientSecret,
    redirectUri: REDIRECT_URI,
  });

  const expectedState = crypto.randomBytes(16).toString("hex");
  const authUrl = buildAuthorizationUrl(oauth2Client, expectedState);

  console.log("\nMotherWood Toys — Google Drive OAuth 2.0 Setup\n");
  console.log("1. Open this URL in your browser and sign in with your Google account:\n");
  console.log(`   ${authUrl}\n`);
  console.log("2. Waiting for callback on http://localhost:3000/oauth2callback ...\n");

  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://localhost:${PORT}`);
        if (reqUrl.pathname !== "/oauth2callback") {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("Not found");
          return;
        }

        const error = reqUrl.searchParams.get("error");
        const state = reqUrl.searchParams.get("state");
        const authCode = reqUrl.searchParams.get("code");

        if (error) {
          res.writeHead(400, { "Content-Type": "text/plain" });
          res.end("Authorization failed. You may close this tab.");
          server.close();
          reject(new Error(`OAuth authorization denied: ${error}`));
          return;
        }

        if (state !== expectedState || !authCode) {
          res.writeHead(400, { "Content-Type": "text/plain" });
          res.end("Invalid OAuth state or missing code.");
          server.close();
          reject(new Error("Invalid OAuth callback state or missing authorization code."));
          return;
        }

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h2>Authorization complete</h2><p>You can close this window and return to your terminal.</p>"
        );
        server.close();
        resolve(authCode);
      } catch (err) {
        server.close();
        reject(err);
      }
    });

    server.on("error", (err) => {
      reject(
        new Error(
          `Failed to start local OAuth callback server on port ${PORT}: ${err.message}`
        )
      );
    });

    server.listen(PORT, "127.0.0.1");
  });

  const { tokens } = await oauth2Client.getToken(code);
  if (!tokens.refresh_token) {
    throw new Error(
      "Google did not return a refresh_token. Revoke prior access at https://myaccount.google.com/permissions and re-run this script."
    );
  }

  oauth2Client.setCredentials(tokens);
  const drive = google.drive({ version: "v3", auth: oauth2Client });

  const rootFolder = await ensureRootBackupFolder(drive, "MotherWood Backups");
  await ensureSubfolder(drive, rootFolder.id, "daily");
  await ensureSubfolder(drive, rootFolder.id, "monthly");

  console.log("OAuth setup succeeded!\n");
  console.log(
    `Root folder "${rootFolder.name}" ${rootFolder.created ? "created" : "reused"} (daily/ and monthly/ ready).`
  );
  console.log("\nAdd GOOGLE_DRIVE_BACKUP_FOLDER_ID to .env.local (never commit it to git) and GitHub Secrets:\n");
  console.log(`GOOGLE_DRIVE_BACKUP_FOLDER_ID=${rootFolder.id}`);
  console.log(
    "Google OAuth refresh token obtained; store it securely in .env.local and GitHub Secrets (never printed to logs or stdout)."
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runOAuthSetup().catch((err) => {
    logger.error("oauth.setup.failed", {
      service: "google-oauth",
      operation: "runOAuthSetup",
      outcome: "failed",
      ...sanitizeError(err, { fallbackCategory: "oauth_setup_error" }),
    });
    process.exit(1);
  });
}

