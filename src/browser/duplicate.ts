import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

/**
 * Recherche "brouillon", duplique la 1re ligne, ouvre « Continuer ma demande ».
 */
export async function duplicateDraftAndOpen(page: Page): Promise<void> {
  const search = page.locator('input[name="search-dossier"]');
  await search.waitFor({ state: "visible", timeout: 90_000 });
  await search.click();
  await search.fill("");
  await search.fill("brouillon");
  await search.press("Enter").catch(() => undefined);
  await page.waitForTimeout(1500);

  // Menu ⋮ de la première ligne
  const firstRowActions = page
    .locator("button.row-actions__secondary, button.dropdown-toggle.row-actions__secondary")
    .first();
  await firstRowActions.waitFor({ state: "visible", timeout: 60_000 });
  await firstRowActions.click();

  const duplicate = page
    .locator('[role="menuitem"], a.dropdown-item')
    .filter({ hasText: /Dupliquer la demande/i })
    .first();
  await duplicate.waitFor({ state: "visible", timeout: 15_000 });
  await duplicate.click();

  const confirm = page
    .locator("button")
    .filter({ hasText: /^Confirmer$/i })
    .first();
  await confirm.waitFor({ state: "visible", timeout: 20_000 });
  await confirm.click();
  await page.waitForTimeout(2000);
  await waitReady(page);

  const continueLink = page
    .locator("div.row-actions__primary a, a.pracma-btn-primary")
    .filter({ hasText: /Continuer ma demande/i })
    .first();
  await continueLink.waitFor({ state: "visible", timeout: 90_000 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined),
    continueLink.click(),
  ]);
  await waitReady(page);
}
