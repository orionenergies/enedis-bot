import type { Page } from "playwright";
import { dismissInfoModalIfPresent } from "./login.js";
import { logStep, waitReady } from "./helpers.js";

export type DossierRow = {
  id: string;
  date: string;
  name: string;
};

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

/** True si le nom du projet est un brouillon (le filtre Enedis porte sur toutes les colonnes). */
export function isBrouillonName(name: string): boolean {
  return /brouillon/i.test(name);
}

/**
 * Liste Enedis triée du plus récent au plus ancien.
 * Le dernier brouillon est le plus vieux : c'est le modèle à dupliquer.
 */
export function oldestBrouillon(rows: DossierRow[]): DossierRow | undefined {
  const matches = rows.filter((row) => isBrouillonName(row.name));
  return matches.length > 0 ? matches[matches.length - 1] : undefined;
}

/** Le premier brouillon est le plus récent : c'est la copie à ouvrir. */
export function newestBrouillon(rows: DossierRow[]): DossierRow | undefined {
  return rows.find((row) => isBrouillonName(row.name));
}

/** Copie apparue après la duplication : brouillon dont l'id n'était pas dans la liste. */
export function createdBrouillon(rows: DossierRow[], beforeIds: string[]): DossierRow | undefined {
  return rows.find((row) => isBrouillonName(row.name) && !beforeIds.includes(row.id));
}

/** URL directe du formulaire, identique au lien « Continuer ma demande ». */
export function draftFormUrl(id: string, origin = "https://www.raccordement-entreprise-enedis.fr"): string {
  return `${origin}/DemandeRaccordement/Raccordement?id=${encodeURIComponent(id)}`;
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

async function showAllRows(page: Page): Promise<void> {
  const select = page.locator("select.pagination-select");
  await select.waitFor({ state: "visible", timeout: 30_000 });
  if ((await select.inputValue()) !== "100") {
    await select.selectOption("100");
    await waitForDossierList(page);
  }
}

async function readDossierRows(page: Page): Promise<DossierRow[]> {
  return page.locator("#liste-dossiers tbody tr").evaluateAll((trs) =>
    trs.flatMap((tr) => {
      const cells = Array.from(tr.querySelectorAll("td"));
      const date = (cells[0]?.textContent || "").replace(/\s+/g, " ").trim();
      const name = (cells[1]?.textContent || "").replace(/\s+/g, " ").trim();
      const hrefs = Array.from(tr.querySelectorAll("a")).map((a) => a.getAttribute("href") || "");
      const href = hrefs.find((value) => value.includes("id=")) || "";
      let id = "";
      try {
        id = new URL(href, "https://www.raccordement-entreprise-enedis.fr").searchParams.get("id") || "";
      } catch {
        id = "";
      }
      return id ? [{ id, date, name }] : [];
    }),
  );
}

async function searchBrouillons(page: Page): Promise<DossierRow[]> {
  const search = page.locator('input[name="search-dossier"]');
  await search.waitFor({ state: "visible", timeout: 90_000 });
  await showAllRows(page);
  await search.click();
  await search.fill("");
  await search.fill("brouillon");
  // Le filtre client est différé : à 200 ms la liste complète est encore affichée.
  await page.waitForFunction(
    () => {
      const text = document.querySelector("#liste-dossiers tbody")?.textContent || "";
      if (/Chargement des dossiers/i.test(text)) return false;
      const rows = Array.from(document.querySelectorAll("#liste-dossiers tbody tr"));
      if (rows.length === 0) return false;
      return rows.every((tr) => /brouillon/i.test(tr.querySelectorAll("td")[1]?.textContent || ""));
    },
    undefined,
    { timeout: 90_000 },
  );
  await waitForDossierList(page);
  const rows = await readDossierRows(page);
  if (rows.length === 0 || rows.some((row) => !isBrouillonName(row.name))) {
    throw new Error("Recherche brouillon : la liste filtrée n'est pas prête");
  }
  return rows;
}

function rowById(page: Page, id: string) {
  return page.locator("#liste-dossiers tbody tr").filter({
    has: page.locator(`a[href*="id=${id}"]`),
  });
}

/**
 * Recherche "brouillon", duplique le plus vieux (dernier de la liste),
 * puis ouvre la copie par URL à partir de son identifiant.
 */
export async function duplicateDraftAndOpen(page: Page): Promise<void> {
  logStep("recherche brouillon + duplication");
  await dismissInfoModalIfPresent(page);
  await waitForDossierList(page);

  const beforeRows = await searchBrouillons(page);
  const source = oldestBrouillon(beforeRows);
  if (!source) {
    throw new Error("Duplication : aucun brouillon dans la liste");
  }
  const beforeIds = beforeRows.map((row) => row.id);
  logStep(`duplication source → ${source.id} (${source.date}, dernier brouillon)`);

  const sourceRow = rowById(page, source.id);
  await sourceRow.waitFor({ state: "visible", timeout: 60_000 });
  await sourceRow.scrollIntoViewIfNeeded();
  const sourceActions = sourceRow.locator("button.row-actions__secondary").first();
  await sourceActions.waitFor({ state: "visible", timeout: 30_000 });
  await sourceActions.click();

  // Chaque ligne a son propre menu : ne cliquer que l'entrée visible.
  const duplicate = page
    .locator('[role="menuitem"], a.dropdown-item')
    .filter({ hasText: /Dupliquer la demande/i })
    .locator("visible=true")
    .first();
  await duplicate.waitFor({ state: "visible", timeout: 15_000 });
  await duplicate.click();

  // Modal « Dupliquer la demande » : le libellé peut contenir des espaces / NBSP
  const confirm = page
    .getByRole("button", { name: /Confirmer/i })
    .or(page.locator(".modal button, [role='dialog'] button, button").filter({ hasText: /Confirmer/i }))
    .locator("visible=true")
    .first();
  await confirm.waitFor({ state: "visible", timeout: 30_000 });
  logStep("confirmation duplication");
  await confirm.click({ force: true });

  // La liste repasse par « Chargement… ». La copie garde le nom brouillon du modèle.
  // Pas de 2e recherche : on lit l'identifiant de la ligne brouillon apparue.
  await page.waitForFunction(
    (known: string[]) => {
      const text = document.querySelector("#liste-dossiers tbody")?.textContent || "";
      if (/Chargement des dossiers/i.test(text)) return false;
      return Array.from(document.querySelectorAll("#liste-dossiers tbody tr")).some((tr) => {
        const name = tr.querySelectorAll("td")[1]?.textContent || "";
        if (!/brouillon/i.test(name)) return false;
        const href = Array.from(tr.querySelectorAll("a"))
          .map((a) => a.getAttribute("href") || "")
          .find((value) => value.includes("id="));
        if (!href) return false;
        try {
          const id = new URL(href, location.origin).searchParams.get("id") || "";
          return id.length > 0 && !known.includes(id);
        } catch {
          return false;
        }
      });
    },
    beforeIds,
    { timeout: 90_000 },
  );
  await waitReady(page);

  const created = createdBrouillon(await readDossierRows(page), beforeIds);
  if (!created) {
    throw new Error("Duplication : aucun nouveau brouillon dans la liste");
  }
  logStep(`nouveau brouillon → ${created.id} (${created.date})`);

  const formUrl = draftFormUrl(created.id, new URL(page.url()).origin);
  logStep(`ouverture par url → ${created.id}`);
  await page.goto(formUrl, { waitUntil: "domcontentloaded" });
  await waitReady(page);

  const opened = draftIdFromHref(page.url());
  if (opened !== created.id) {
    throw new Error(`L'URL a ouvert ${opened ?? page.url()} au lieu du nouveau brouillon ${created.id}`);
  }
}
