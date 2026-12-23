import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import { checkByName, goToBreadcrumb, logStep, uploadByName, waitReady } from "./helpers.js";

/** Attestations finales + Valider : étape Échéance. */
const ECHEANCE_TOGGLES = [
  "DonneesExacte",
  "Engagement",
  "engagementS21",
  "EngagementClient",
  "Signe",
] as const;

async function checkEcheanceToggles(page: Page): Promise<void> {
  // Prefer DOM range DonneesExacte → Signe when present
  const names = await page.evaluate(() => {
    const first = document.querySelector('input[name="DonneesExacte"]');
    const last = document.querySelector('input[name="Signe"]');
    if (!first || !last) return [] as string[];
    const all = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    );
    const i0 = all.indexOf(first as HTMLInputElement);
    const i1 = all.indexOf(last as HTMLInputElement);
    if (i0 < 0 || i1 < 0 || i1 < i0) return [] as string[];
    return all
      .slice(i0, i1 + 1)
      .map((el) => el.getAttribute("name"))
      .filter((n): n is string => Boolean(n));
  });

  const toCheck = names.length > 0 ? names : [...ECHEANCE_TOGGLES];
  for (const name of toCheck) {
    const el = page.locator(`input[name="${name}"]`);
    if (await el.count()) await checkByName(page, name);
  }
}

/**
 * Le brouillon a déjà 1 slot AutresDocuments0 → (n - 1) clics sur AutresDocuments-add.
 */
async function ensureAutresDocumentSlots(page: Page, count: number): Promise<void> {
  const extra = Math.max(0, count - 1);
  if (extra <= 0) return;
  const add = page.getByTestId("AutresDocuments-add");
  await add.waitFor({ state: "visible", timeout: 30_000 });
  for (let i = 0; i < extra; i++) {
    await add.click();
    await page.waitForTimeout(500);
  }
}

/**
 * Pièces « Autres documents » : ownershipDocument, puis t1Form / e4Form si batterie.
 * Ordre stable pour Make / relectures.
 */
function collectAutresDocumentUrls(body: DemandBody): string[] {
  const { plant } = body;
  const urls: string[] = [];
  if (plant.ownershipDocument) urls.push(plant.ownershipDocument);
  if (plant.batteryInverter?.t1Form) urls.push(plant.batteryInverter.t1Form);
  if (plant.batteryInverter?.e4Form) urls.push(plant.batteryInverter.e4Form);
  return urls;
}

export type EnedisValidation = {
  submitted: boolean;
  ok: boolean;
  reachedSynthese: boolean;
  invalidSteps: string[];
  steps: Array<{ name: string; ok: boolean }>;
  messages: string[];
};

/** Transforme le href relatif du PDF de demande en URL absolue. */
export function absoluteDemandePdfUrl(href: string, baseUrl: string): string {
  return new URL(href, baseUrl).href;
}

/**
 * Après Transmettre, Enedis affiche « Demande de raccordement prise en compte »
 * (`/DemandeRaccordement/DemandePriseEnCompte`). La fiche DisplayDemandeRaccordement
 * reste un marqueur de secours si Enedis y redirige ensuite.
 */
export function isTransmissionComplete(opts: {
  url: string;
  text: string;
  transmitStillVisible: boolean;
}): boolean {
  if (opts.transmitStillVisible) return false;
  return (
    /DemandePriseEnCompte/i.test(opts.url) ||
    /DisplayDemandeRaccordement/i.test(opts.url) ||
    /Demande de raccordement prise en compte/i.test(opts.text) ||
    /Ma demande de raccordement/i.test(opts.text) ||
    /Voici le récapitulatif/i.test(opts.text)
  );
}

/** Playwright perd le contexte JS quand Enedis change de page après Transmettre. */
export function isTransientNavigationError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /Execution context was destroyed|most likely because of a navigation|frame was detached/i.test(
    message,
  );
}

async function readTransmissionSnapshot(page: Page): Promise<{
  url: string;
  text: string;
  transmitStillVisible: boolean;
} | null> {
  try {
    return await page.evaluate(() => ({
      url: location.href,
      text: document.body?.innerText || "",
      transmitStillVisible: Array.from(document.querySelectorAll("button")).some((btn) =>
        /Transmettre ma demande/i.test(btn.textContent || ""),
      ),
    }));
  } catch (err) {
    if (!isTransientNavigationError(err)) throw err;
    await page.waitForLoadState("domcontentloaded").catch(() => undefined);
    const url = page.url();
    // L'URL de prise en compte suffit : le texte sera relu au tour suivant si besoin.
    if (isTransmissionComplete({ url, text: "", transmitStillVisible: false })) {
      return { url, text: "", transmitStillVisible: false };
    }
    return null;
  }
}

export function summarizeEnedisValidation(opts: {
  submitted: boolean;
  steps: Array<{ name: string; ok: boolean }>;
  messages: string[];
  validateStillVisible: boolean;
  reachedSynthese?: boolean;
}): EnedisValidation {
  const invalidSteps = opts.steps.filter((step) => !step.ok).map((step) => step.name);
  const reachedSynthese = opts.reachedSynthese ?? (opts.submitted && !opts.validateStillVisible);
  const ok =
    invalidSteps.length === 0 &&
    opts.messages.length === 0 &&
    (!opts.submitted || reachedSynthese);
  return {
    submitted: opts.submitted,
    ok,
    reachedSynthese,
    invalidSteps,
    steps: opts.steps,
    messages: opts.messages,
  };
}

/** Lit le fil d'Ariane Enedis (`invalid` = étape incomplète) et les messages visibles. */
export async function collectEnedisValidation(
  page: Page,
  submitted: boolean,
): Promise<EnedisValidation> {
  const snapshot = await page.evaluate(() => {
    const steps = Array.from(document.querySelectorAll("span.pracma-breadcrumb-etape")).map((el) => ({
      name: (el.textContent || "").replace(/\s+/g, " ").trim(),
      ok: !el.classList.contains("invalid"),
    }));
    const messages = [
      ...new Set(
        Array.from(document.querySelectorAll(".text-danger, .invalid-feedback, .alert-danger"))
          .filter((el) => {
            if (el.classList.contains("hiddenValid")) return false;
            const style = getComputedStyle(el);
            const html = el as HTMLElement;
            return style.display !== "none" && style.visibility !== "hidden" && html.offsetParent !== null;
          })
          .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())
          .filter((text) => text.length > 0),
      ),
    ];
    const validateStillVisible = Array.from(document.querySelectorAll("button")).some((btn) =>
      /Valider et accéder à la synthèse/i.test(btn.textContent || ""),
    );
    return { steps, messages, validateStillVisible };
  });
  return summarizeEnedisValidation({ submitted, ...snapshot, reachedSynthese: false });
}

export async function fillDocumentsAndValidate(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<{ finalUrl: string; validation: EnedisValidation; demandePdfUrl: string | null }> {
  const { plant } = body;

  await uploadByName(page, "PlanSituation", plant.situationMap, workspace);
  await uploadByName(page, "PlanMasse", plant.map, workspace);

  // Autorisation d'urbanisme → Documents administratifs (remplace ownershipDocument)
  await uploadByName(page, "DocumentsAdministratifs0", plant.authorization, workspace);

  const autres = collectAutresDocumentUrls(body);
  if (autres.length > 0) {
    await ensureAutresDocumentSlots(page, autres.length);
    for (let i = 0; i < autres.length; i++) {
      await uploadByName(page, `AutresDocuments${i}`, autres[i], workspace);
    }
  }

  // Toggles + Valider sont sur Échéance
  await goToBreadcrumb(page, "Échéance");
  await waitReady(page);

  if (plant.serviceDate) {
    const serviceDate = page
      .locator(
        'input[data-testid*="MiseEnService" i], input[name*="MiseEnService" i], input[name*="Date" i][data-testid*="Date" i]',
      )
      .first();
    if ((await serviceDate.count()) && (await serviceDate.isVisible().catch(() => false))) {
      const iso = plant.serviceDate;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      const display = m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
      await serviceDate.fill(display).catch(() => undefined);
    }
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  logStep("attestations Échéance");
  await checkEcheanceToggles(page);

  const validate = page
    .locator("button")
    .filter({ hasText: /Valider et accéder à la synthèse/i })
    .first();
  await validate.waitFor({ state: "visible", timeout: 30_000 });

  // body.stopBeforeValidate ou env STOP_BEFORE_VALIDATE : atteint le bouton sans cliquer
  const stopBeforeValidate =
    body.stopBeforeValidate === true ||
    (process.env.STOP_BEFORE_VALIDATE ?? "").toLowerCase() === "true";
  if (stopBeforeValidate) {
    logStep("stop avant Valider (bouton visible, pas de clic)");
    const validation = await collectEnedisValidation(page, false);
    logStep(
      `validation ok=${validation.ok} invalid=${validation.invalidSteps.join(",") || "aucune"}`,
    );
    return { finalUrl: page.url(), validation, demandePdfUrl: null };
  }

  logStep("clic Valider et accéder à la synthèse");
  await validate.click();
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);

  const pdfLink = page.locator('a[href*="GetDemandePdfFile"]').first();
  const pdfVisible = await pdfLink
    .waitFor({ state: "visible", timeout: 60_000 })
    .then(() => true)
    .catch(() => false);
  if (!pdfVisible) {
    const validation = await collectEnedisValidation(page, true);
    logStep(
      `validation submitted ok=${validation.ok} synthese=${validation.reachedSynthese} invalid=${validation.invalidSteps.join(",") || "aucune"}`,
    );
    return { finalUrl: page.url(), validation, demandePdfUrl: null };
  }

  const href = await pdfLink.getAttribute("href");
  if (!href) {
    throw new Error("Lien PDF de la demande absent après Valider");
  }
  const demandePdfUrl = absoluteDemandePdfUrl(href, page.url());
  logStep(`pdf demande → ${demandePdfUrl}`);

  const suivant = page.locator("button").filter({ hasText: /^\s*Suivant\s*$/i }).first();
  await suivant.waitFor({ state: "visible", timeout: 30_000 });
  logStep("clic Suivant");
  await suivant.click();
  await waitReady(page);

  const transmettre = page
    .locator("button")
    .filter({ hasText: /^\s*Transmettre ma demande\s*$/i })
    .first();
  await transmettre.waitFor({ state: "visible", timeout: 60_000 });
  logStep("clic Transmettre ma demande");
  await transmettre.click();

  const deadline = Date.now() + 90_000;
  let transmitted = false;
  while (Date.now() < deadline) {
    const snapshot = await readTransmissionSnapshot(page);
    if (snapshot && isTransmissionComplete(snapshot)) {
      transmitted = true;
      break;
    }
    await page.waitForTimeout(400);
  }
  if (!transmitted) {
    throw new Error("Transmission non confirmée : écran de prise en compte absent");
  }
  await waitReady(page);

  const validation = summarizeEnedisValidation({
    submitted: true,
    steps: [],
    messages: [],
    validateStillVisible: false,
    reachedSynthese: true,
  });
  logStep(`validation submitted ok=${validation.ok} synthese=${validation.reachedSynthese} invalid=aucune`);
  return { finalUrl: page.url(), validation, demandePdfUrl };
}
