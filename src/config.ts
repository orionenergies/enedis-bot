import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { decryptCredentials } from "./credentials/store.js";

const boolDefaultTrue = (value: string | undefined): boolean =>
  (value ?? "true").toLowerCase() !== "false";

const int = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) ? n : fallback;
};

export type AppConfig = {
  port: number;
  apiKey: string;
  production: boolean;
  headless: boolean;
  suiviDossierUrl: string;
  returnScreenshot: boolean;
  actionTimeoutMs: number;
  navigationTimeoutMs: number;
  screenshotsDir: string;
  credentialsPath: string;
  /** Fichier Playwright storageState (cookies) entre les runs. */
  sessionPath: string;
};

export function credentialsPath(): string {
  if (process.env.CREDENTIALS_PATH) {
    return path.resolve(process.env.CREDENTIALS_PATH);
  }
  if (process.env.CREDENTIALS_ENC_B64) {
    return "/tmp/credentials.enc";
  }
  return path.resolve(process.cwd(), "credentials.enc");
}

/** Chemin du storageState Playwright (cookies de session Enedis). */
export function sessionPath(): string {
  if (process.env.ENEDIS_SESSION_PATH) {
    return path.resolve(process.env.ENEDIS_SESSION_PATH);
  }
  if (process.env.NODE_ENV === "production") {
    return "/tmp/enedis-session.json";
  }
  return path.resolve(process.cwd(), ".tmp/enedis-session.json");
}

/** Si CREDENTIALS_ENC_B64 est fourni (style inpi-bot), écrit credentials.enc au démarrage. */
export function materializeCredentialsFromEnv(): void {
  const b64 = process.env.CREDENTIALS_ENC_B64;
  if (!b64) return;
  const dest = credentialsPath();
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(b64, "base64"));
  console.error(`[server] credentials.enc matérialisé → ${dest}`);
}

export function loadConfig(): AppConfig {
  return {
    port: int(process.env.PORT, 8080),
    apiKey: process.env.API_KEY?.trim() || "",
    production: process.env.NODE_ENV === "production",
    headless: boolDefaultTrue(process.env.HEADLESS ?? process.env.PLAYWRIGHT_HEADLESS),
    suiviDossierUrl:
      process.env.ENEDIS_SUIVI_URL ??
      "https://www.raccordement-entreprise-enedis.fr/suivi-dossier-fr-4",
    returnScreenshot: boolDefaultTrue(process.env.RETURN_SCREENSHOT),
    actionTimeoutMs: int(process.env.ACTION_TIMEOUT_MS, 45_000),
    navigationTimeoutMs: int(process.env.NAVIGATION_TIMEOUT_MS, 90_000),
    screenshotsDir: process.env.SCREENSHOT_DIR || "/tmp/screenshots",
    credentialsPath: credentialsPath(),
    sessionPath: sessionPath(),
  };
}

export const config = loadConfig();

/**
 * Identifiants Enedis.
 * Cloud Run : ENEDIS_USERNAME / ENEDIS_PASSWORD montés depuis Secret Manager.
 * Local ou style inpi-bot : CREDENTIALS_KEY + credentials.enc (AES-256-GCM).
 */
export function getCredentials(): { username: string; password: string } {
  const username = process.env.ENEDIS_USERNAME?.trim();
  const password = process.env.ENEDIS_PASSWORD?.trim();
  if (username && password) {
    return { username, password };
  }

  const file = credentialsPath();
  if (process.env.CREDENTIALS_KEY && fs.existsSync(file)) {
    return decryptCredentials(fs.readFileSync(file, "utf8").trim());
  }

  throw new Error(
    "Identifiants Enedis absents : ENEDIS_USERNAME et ENEDIS_PASSWORD, ou CREDENTIALS_KEY + credentials.enc",
  );
}
