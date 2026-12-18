import type { Page } from "playwright";
import { dismissInfoModalIfPresent } from "./login.js";
import { logStep, waitReady } from "./helpers.js";

/**
 * Recherche "brouillon", duplique la 1re ligne, ouvre « Continuer ma demande ».
 * Filtre client-side sur input[name=search-dossier] (pas de bouton Rechercher).
 */
export async function duplicateDraftAndOpen(page: Page): Promise<void> {
  logStep("recherche brouillon + duplication");
  await dismissInfoModalIfPresent(page);

  const search = page.locator('input[name="search-dossier"]');
  await search.waitFor({ state: "visible", timeout: 90_000 });
  await search.click();
  await search.fill("");
  await search.fill("brouillon");
  // Filtrage client-side : pas besoin d'Enter
  await page.waitForTimeout(2000);

  const firstRow = page.locator("#liste-dossiers tbody tr").first();
  await firstRow.waitFor({ state: "visible", timeout: 60_000 });

  const firstRowActions = firstRow.locator("button.row-actions__secondary").first();
  await firstRowActions.waitFor({ state: "visible", timeout: 30_000 });
  await firstRowActions.click();

  const duplicate = page
    .getByRole("menuitem", { name: /Dupliquer la demande/i })
    .or(
      page
        .locator('[role="menuitem"], a.dropdown-item')
        .filter({ hasText: /Dupliquer la demande/i }),
    )
    .first();
  await duplicate.waitFor({ state: "visible", timeout: 15_000 });
  await duplicate.click();

  // Modal « Dupliquer la demande » : le libellé peut contenir des espaces / NBSP
  const confirm = page
    .getByRole("button", { name: /Confirmer/i })
    .or(page.locator(".modal button, [role='dialog'] button, button").filter({ hasText: /Confirmer/i }))
    .first();
  await confirm.waitFor({ state: "visible", timeout: 30_000 });
  logStep("confirmation duplication");
  await confirm.click({ force: true });
  await page.waitForTimeout(2500);
  await waitReady(page);

  // Après duplication, le nouveau brouillon est en tête
  const continueLink = page
    .locator("#liste-dossiers tbody tr")
    .first()
    .locator(".row-actions__primary a.pracma-btn-primary, a.pracma-btn-primary")
    .filter({ hasText: /Continuer ma demande/i })
    .first();
  await continueLink.waitFor({ state: "visible", timeout: 90_000 });
  logStep("continuer ma demande");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined),
    continueLink.click(),
  ]);
  await waitReady(page);
}
