import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import { checkByName, goToBreadcrumb, uploadByName, waitReady } from "./helpers.js";

/** Attestations finales : visibles sur l'étape Échéance (pas Documents). */
const ECHEANCE_TOGGLES = [
  "DonneesExacte",
  "Engagement",
  "engagementS21",
  "EngagementClient",
  "Signe",
] as const;

async function checkEcheanceToggles(page: Page): Promise<void> {
  for (const name of ECHEANCE_TOGGLES) {
    const el = page.locator(`input[name="${name}"]`);
    if (await el.count()) {
      await checkByName(page, name);
    }
  }
}

export async function fillDocumentsAndValidate(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<{ finalUrl: string }> {
  const { plant } = body;

  await uploadByName(page, "PlanSituation", plant.situationMap, workspace);
  await uploadByName(page, "PlanMasse", plant.map, workspace);
  if (plant.ownershipDocument) {
    await uploadByName(page, "DocumentsAdministratifs0", plant.ownershipDocument, workspace);
  }

  // Attestations + bouton Valider sont sur Échéance
  await goToBreadcrumb(page, "Échéance");
  await waitReady(page);

  // Date de mise en service si champ présent
  const serviceDate = page.locator(
    'input[name*="Date" i][data-testid*="Date" i], input[data-testid*="MiseEnService" i], input[name*="MiseEnService" i]',
  ).first();
  if ((await serviceDate.count()) && plant.serviceDate) {
    const visible = await serviceDate.isVisible().catch(() => false);
    if (visible) {
      // Format attendu souvent JJ/MM/AAAA
      const iso = plant.serviceDate;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      const display = m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
      await serviceDate.fill(display).catch(() => undefined);
    }
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  await checkEcheanceToggles(page);

  const validate = page
    .locator("button")
    .filter({ hasText: /Valider et accéder à la synthèse/i })
    .first();
  await validate.waitFor({ state: "visible", timeout: 30_000 });
  await validate.click();
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);
  await waitReady(page);

  return { finalUrl: page.url() };
}
