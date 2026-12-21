import type { Page } from "playwright";
import { dismissInfoModalIfPresent } from "./login.js";
import { logStep, waitReady } from "./helpers.js";

/** Extrait l'id dossier depuis un href Enedis `...?id=`. */
export function draftIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const id = new URL(href, "https://www.raccordement-entreprise-enedis.fr").searchParams.get("id");
    return id && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

async function waitForDossierList(page: Page): Promise<void> {
  await page.locator("#liste-dossiers tbody tr").first().waitFor({ state: "visible", timeout: 90_000 });
  await page.waitForFunction(
    () => {
      const text = document.querySelector("#liste-dossiers tbody")?.textContent || "";
      return text.trim().length > 0 && !/Chargement des dossiers/i.test(text);
    },
    undefined,
    { timeout: 90_000 },
  );
}

async function visibleDraftIds(page: Page): Promise<string[]> {
  const hrefs = await page.locator("#liste-dossiers tbody tr a").evaluateAll((anchors) =>
    anchors.map((a) => a.getAttribute("href") || ""),
  );
  return [...new Set(hrefs.map((href) => draftIdFromHref(href)).filter((id): id is string => Boolean(id)))];
}

/**
 * Recherche "brouillon", duplique la 1re ligne, attend le **nouveau** dossier,
 * puis ouvre « Continuer ma demande » sur cette copie.
 * Sans cette attente, le lien Continuer de la ligne source reste cliquable
 * quelques centaines de ms et le run réécrit le brouillon précédent.
 */
export async function duplicateDraftAndOpen(page: Page): Promise<void> {
  logStep("recherche brouillon + duplication");
  await dismissInfoModalIfPresent(page);

  const search = page.locator('input[name="search-dossier"]');
  await search.waitFor({ state: "visible", timeout: 90_000 });
  await waitForDossierList(page);
  await search.click();
  await search.fill("");
  await search.fill("brouillon");
  // Filtrage client-side : pas besoin d'Enter
  await page.waitForTimeout(800);
  await waitForDossierList(page);

  const beforeIds = await visibleDraftIds(page);
  const firstRow = page.locator("#liste-dossiers tbody tr").first();
  await firstRow.waitFor({ state: "visible", timeout: 60_000 });
  const sourceHref = await firstRow.locator("a.pracma-btn-primary").first().getAttribute("href");
  const sourceId = draftIdFromHref(sourceHref);
  logStep(`duplication source → ${sourceId ?? "?"}`);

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

  // La liste repasse par « Chargement… » ; le nouveau id n'apparaît qu'ensuite.
  await page.waitForFunction(
    (known: string[]) => {
      const text = document.querySelector("#liste-dossiers tbody")?.textContent || "";
      if (/Chargement des dossiers/i.test(text)) return false;
      const ids = Array.from(document.querySelectorAll("#liste-dossiers tbody tr a"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          try {
            return new URL(href, location.origin).searchParams.get("id") || "";
          } catch {
            return "";
          }
        })
        .filter(Boolean);
      return ids.some((id) => !known.includes(id));
    },
    beforeIds,
    { timeout: 90_000 },
  );
  await waitReady(page);

  const afterIds = await visibleDraftIds(page);
  const newId = afterIds.find((id) => !beforeIds.includes(id));
  if (!newId) {
    throw new Error("Duplication : aucun nouveau brouillon dans la liste");
  }
  logStep(`nouveau brouillon → ${newId}`);

  const newRow = page.locator("#liste-dossiers tbody tr").filter({
    has: page.locator(`a[href*="id=${newId}"]`),
  });
  const continueLink = newRow
    .locator(".row-actions__primary a.pracma-btn-primary, a.pracma-btn-primary")
    .filter({ hasText: /Continuer ma demande/i })
    .first();
  await continueLink.waitFor({ state: "visible", timeout: 90_000 });
  logStep("continuer ma demande");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("id") === newId, { timeout: 60_000 }),
    continueLink.click(),
  ]);
  await waitReady(page);

  const opened = draftIdFromHref(page.url());
  if (opened !== newId) {
    throw new Error(`Continuer a ouvert ${opened ?? page.url()} au lieu du nouveau brouillon ${newId}`);
  }
}
