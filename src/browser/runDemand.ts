import { chromium, type Browser, type Page } from "playwright";
import type { AppConfig } from "../config.js";
import { BotError } from "../errors/bot-error.js";
import { captureErrorScreenshot } from "../errors/capture.js";
import { createTempWorkspace } from "../files.js";
import { parseAddress, parseGps } from "../parsers.js";
import type { DemandBody } from "../types.js";
import { fillCoordonnees } from "./coordonnees.js";
import { fillConstruction } from "./construction.js";
import { fillDocumentsAndValidate, type EnedisValidation } from "./documents.js";
import { draftIdFromHref, duplicateDraftAndOpen } from "./duplicate.js";
import { goToBreadcrumb, logStep } from "./helpers.js";
import { readReferenceEnedis } from "./reference.js";
import { fillLocalisation } from "./localisation.js";
import { loginIfNeeded } from "./login.js";
import { fillProduction } from "./production.js";
import { loadStorageStatePath } from "./session.js";

export type DemandResult = {
  status: "ok";
  finalUrl: string;
  parsed: {
    street: string;
    city: string;
    postalCode: string;
    latitude: number;
    longitude: number;
  };
  validation: EnedisValidation;
  /** Lien PDF de la demande, présent après Valider et avant transmission. */
  demandePdfUrl: string | null;
  /** Colonne « Référence Enedis » du suivi de dossier, vide si absente après 1 s. */
  referenceEnedis: string;
};

export async function runDemand(
  body: DemandBody,
  config: AppConfig,
  credentials: { username: string; password: string },
): Promise<DemandResult> {
  const address = parseAddress(body.plant.address);
  const gps = parseGps(body.plant.gps);

  const workspace = await createTempWorkspace();
  let browser: Browser | null = null;
  let page: Page | null = null;

  try {
    browser = await chromium.launch({
      headless: config.headless,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const storedSession = loadStorageStatePath(config.sessionPath);
    if (storedSession) {
      logStep(`chargement session → ${storedSession}`);
    } else {
      logStep("aucune session cookie en cache");
    }
    const context = await browser.newContext({
      locale: "fr-FR",
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      ...(storedSession ? { storageState: storedSession } : {}),
    });
    page = await context.newPage();
    page.setDefaultTimeout(config.actionTimeoutMs);
    page.setDefaultNavigationTimeout(config.navigationTimeoutMs);

    logStep(`ouverture ${config.suiviDossierUrl}`);
    await page.goto(config.suiviDossierUrl, { waitUntil: "domcontentloaded" });
    await loginIfNeeded(page, credentials.username, credentials.password, {
      sessionPath: config.sessionPath,
      usedStoredSession: Boolean(storedSession),
    });
    await duplicateDraftAndOpen(page);
    const demandeId = draftIdFromHref(page.url());
    logStep(`brouillon ouvert → ${page.url()}`);
    // Après l'ouverture du brouillon, forcer Coordonnées avant de saisir le SIRET bénéficiaire.
    await goToBreadcrumb(page, "Coordonnées");
    await fillCoordonnees(page, body, workspace);
    await fillLocalisation(page, body);
    await fillProduction(page, body, workspace);
    await fillConstruction(page, body, workspace);
    const { validation, demandePdfUrl } = await fillDocumentsAndValidate(page, body, workspace);
    const referenceEnedis = await readReferenceEnedis(page, config.suiviDossierUrl, demandeId);
    const finalUrl = page.url();
    logStep(`terminé → ${finalUrl}`);

    await context.close();

    return {
      status: "ok",
      finalUrl,
      parsed: {
        street: address.street,
        city: address.city,
        postalCode: address.postalCode,
        latitude: gps.latitude,
        longitude: gps.longitude,
      },
      validation,
      demandePdfUrl,
      referenceEnedis,
    };
  } catch (err) {
    logStep(`échec : ${err instanceof Error ? err.message : String(err)} (url=${page?.url() ?? "?"})`);
    if (err instanceof BotError) throw err;
    const shot = await captureErrorScreenshot(page, body.plant.name || "demand");
    throw new BotError(err instanceof Error ? err.message : String(err), {
      cause: err,
      screenshotPath: shot?.filePath,
      screenshotBase64: shot?.base64,
      url: shot?.url,
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await workspace.cleanup().catch(() => undefined);
  }
}
