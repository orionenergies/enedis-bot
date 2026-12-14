import { chromium, type Browser } from "playwright";
import type { AppConfig } from "../config.js";
import { createTempWorkspace } from "../files.js";
import { parseAddress, parseGps } from "../parsers.js";
import type { DemandBody } from "../types.js";
import { fillCoordonnees } from "./coordonnees.js";
import { fillConstruction } from "./construction.js";
import { fillDocumentsAndValidate } from "./documents.js";
import { duplicateDraftAndOpen } from "./duplicate.js";
import { withStep } from "./errors.js";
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

    await withStep(page, "goto", async () => {
      await page.goto(config.suiviDossierUrl, { waitUntil: "domcontentloaded" });
    });

    await withStep(page, "login", () =>
      loginIfNeeded(page, config.enedisUsername, config.enedisPassword),
    );
    await withStep(page, "duplicate", () => duplicateDraftAndOpen(page));
    await withStep(page, "coordonnees", () => fillCoordonnees(page, body, workspace));
    await withStep(page, "localisation", () => fillLocalisation(page, body));
    await withStep(page, "production", () => fillProduction(page, body, workspace));
    await withStep(page, "construction", () => fillConstruction(page, body, workspace));
    const { finalUrl } = await withStep(page, "documents", () =>
      fillDocumentsAndValidate(page, body, workspace),
    );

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
