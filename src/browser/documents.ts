import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import { checkByName, uploadByName, waitReady } from "./helpers.js";

/**
 * Coche les toggles d'attestation de DonneesExacte jusqu'à Signe (inclus),
 * sur l'étape Documents.
 */
async function checkFinalToggles(page: Page): Promise<void> {
  await page.locator('input[name="DonneesExacte"]').first().waitFor({
    state: "attached",
    timeout: 30_000,
  });
  await page.locator('input[name="Signe"]').first().waitFor({
    state: "attached",
    timeout: 30_000,
  });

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

  if (names.length > 0) {
    for (const name of names) {
      await checkByName(page, name);
    }
    return;
  }

  await checkByName(page, "DonneesExacte");
  const required = page.locator('input[type="checkbox"][required="required"]');
  const count = await required.count();
  for (let i = 0; i < count; i++) {
    const name = await required.nth(i).getAttribute("name");
    if (name) await checkByName(page, name);
  }
  await checkByName(page, "Signe");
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

  // Attestations en bas de l'étape Documents
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  await checkFinalToggles(page);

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
