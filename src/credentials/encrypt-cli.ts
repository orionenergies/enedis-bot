#!/usr/bin/env node
import "dotenv/config";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";
import { saveEncryptedCredentials } from "./store.js";

/**
 * Stocke username/password Enedis chiffrés (AES-256-GCM), comme inpi-bot.
 * Usage : npm run encrypt-credentials
 *    ou : npm run encrypt-credentials -- --username=x --password=y
 */
async function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((arg) => {
      const match = arg.match(/^--([^=]+)=(.*)$/);
      return match ? [match[1], match[2]] : [arg.replace(/^--/, ""), true];
    }),
  );

  let username = typeof args.username === "string" ? args.username : "";
  let password = typeof args.password === "string" ? args.password : "";

  if (!username || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      username = username || (await rl.question("Identifiant Enedis (email) : "));
      password = password || (await rl.question("Mot de passe Enedis : "));
    } finally {
      rl.close();
    }
  }

  const filePath = saveEncryptedCredentials(
    { username: String(username).trim(), password: String(password) },
    typeof args.path === "string" ? path.resolve(args.path) : path.resolve("credentials.enc"),
  );
  console.log(JSON.stringify({ status: "ok", path: filePath }, null, 2));
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify({ status: "error", error: message }));
  process.exit(1);
});
