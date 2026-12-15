import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

/**
 * Recherche "brouillon", duplique la première ligne, ouvre « Continuer ma demande ».
 */
export async function duplicateDraftAndOpen(page: Page): Promise<void> {
  const search = page.locator('input[name="search-dossier"]');
  await search.waitFor({ state: "visible", timeout: 60_000 });
  await search.fill("brouillon");
  await page.waitForTimeout(1200);

  const firstRowActions = page.locator("button.row-actions__secondary").first();
  await firstRowActions.waitFor({ state: "visible", timeout: 30_000 });
  await firstRowActions.click();

  const duplicate = page
    .locator('a.dropdown-item, [role="menuitem"]')
    .filter({ hasText: "Dupliquer la demande" })
    .first();
  await duplicate.waitFor({ state: "visible", timeout: 15_000 });
  await duplicate.click();

  const confirm = page
    .locator("button.pracma-btn-primary--medium, button.pracma-btn.pracma-btn-primary--medium")
    .filter({ hasText: "Confirmer" })
    .first();
  await confirm.waitFor({ state: "visible", timeout: 15_000 });
  await confirm.click();
  await page.waitForTimeout(1500);
  await waitReady(page);

  // Après duplication, le nouveau brouillon est en tête : Continuer ma demande
  const continueLink = page
    .locator("div.row-actions__primary a.pracma-btn-primary, a.pracma-btn.pracma-btn-primary")
    .filter({ hasText: "Continuer ma demande" })
    .first();
  await continueLink.waitFor({ state: "visible", timeout: 60_000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }).catch(() => undefined),
    continueLink.click(),
  ]);
  await waitReady(page);
}
