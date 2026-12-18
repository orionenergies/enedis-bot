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

export async function fillDocumentsAndValidate(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<{ finalUrl: string }> {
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
    return { finalUrl: page.url() };
  }

  logStep("clic Valider et accéder à la synthèse");
  await validate.click();
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);
  await waitReady(page);

  return { finalUrl: page.url() };
}
