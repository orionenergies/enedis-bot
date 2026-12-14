import { chromium, type Browser } from "playwright";
import type { AppConfig } from "../config.js";
import { createTempWorkspace } from "../files.js";
import { parseAddress, parseGps } from "../parsers.js";
import type { DemandBody } from "../types.js";
import { fillCoordonnees } from "./coordonnees.js";
import { fillConstruction } from "./construction.js";
import { fillDocumentsAndValidate } from "./documents.js";
import { duplicateDraftAndOpen } from "./duplicate.js";
import { fillLocalisation } from "./localisation.js";
import { loginIfNeeded } from "./login.js";
import { fillProduction } from "./production.js";

export type DemandResult = {
  ok: true;
  finalUrl: string;
  parsed: {
    street: string;
    city: string;
    postalCode: string;
    latitude: number;
    longitude: number;
  };
};

export async function runDemand(
  body: DemandBody,
  config: AppConfig,
): Promise<DemandResult> {
  // Validation précoce des formats
  const address = parseAddress(body.plant.address);
  const gps = parseGps(body.plant.gps);

  const workspace = await createTempWorkspace();
  let browser: Browser | null = null;

  try {
    browser = await chromium.launch({
      headless: config.headless,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const context = await browser.newContext({
      locale: "fr-FR",
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);

    await page.goto(config.suiviDossierUrl, { waitUntil: "domcontentloaded" });
    await loginIfNeeded(page, config.enedisUsername, config.enedisPassword);
    await duplicateDraftAndOpen(page);
    await fillCoordonnees(page, body, workspace);
    await fillLocalisation(page, body);
    await fillProduction(page, body, workspace);
    await fillConstruction(page, body, workspace);
    const { finalUrl } = await fillDocumentsAndValidate(page, body, workspace);

    await context.close();

    return {
      ok: true,
      finalUrl,
      parsed: {
        street: address.street,
        city: address.city,
        postalCode: address.postalCode,
        latitude: gps.latitude,
        longitude: gps.longitude,
      },
    };
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await workspace.cleanup().catch(() => undefined);
  }
}
