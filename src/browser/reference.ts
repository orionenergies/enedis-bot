import type { Page } from "playwright";
import { logStep } from "./helpers.js";

/** Délai maximal pour lire la Référence Enedis sur le suivi de dossier. */
export const REFERENCE_WAIT_MS = 1000;

export type SuiviRowSnapshot = {
  headers: string[];
  cells: string[];
  hrefs: string[];
};

/** Lit la colonne « Référence Enedis » d'une ligne du suivi. */
export function referenceEnedisFromRow(headers: string[], cells: string[]): string {
  const index = headers.findIndex((header) => /r[ée]f[ée]rence enedis/i.test(header));
  const raw = (index >= 0 ? cells[index] : cells[2]) || "";
  return raw.replace(/\s+/g, " ").trim();
}

/** Retrouve la ligne du dossier via l'id présent dans les liens (`id=` ou `demandeId=`). */
export function referenceEnedisForDemande(
  rows: SuiviRowSnapshot[],
  demandeId: string,
): string {
  const row = rows.find((item) => item.hrefs.some((href) => href.includes(demandeId)));
  if (!row) return "";
  return referenceEnedisFromRow(row.headers, row.cells);
}

async function readSuiviRows(page: Page): Promise<SuiviRowSnapshot[]> {
  return page.evaluate(() => {
    const headers = Array.from(document.querySelectorAll("#liste-dossiers thead th")).map((el) =>
      (el.textContent || "").replace(/\s+/g, " ").trim(),
    );
    return Array.from(document.querySelectorAll("#liste-dossiers tbody tr")).map((tr) => ({
      headers,
      cells: Array.from(tr.querySelectorAll("td")).map((td) =>
        (td.textContent || "").replace(/\s+/g, " ").trim(),
      ),
      hrefs: Array.from(tr.querySelectorAll("a")).map((a) => a.getAttribute("href") || ""),
    }));
  });
}

/**
 * Revient au suivi de dossier et lit la Référence Enedis du dossier.
 * Si elle est absente après 1 s, renvoie une chaîne vide sans lever d'erreur.
 */
export async function readReferenceEnedis(
  page: Page,
  suiviDossierUrl: string,
  demandeId: string | null,
): Promise<string> {
  if (!demandeId) {
    logStep("référence Enedis vide (identifiant dossier absent)");
    return "";
  }

  logStep(`retour suivi de dossier → référence ${demandeId}`);
  try {
    await page.goto(suiviDossierUrl, { waitUntil: "domcontentloaded" });
  } catch {
    logStep("référence Enedis vide (suivi indisponible)");
    return "";
  }

  // La référence doit être lisible dans la seconde qui suit l'ouverture du suivi.
  const deadline = Date.now() + REFERENCE_WAIT_MS;
  while (Date.now() < deadline) {
    const reference = referenceEnedisForDemande(await readSuiviRows(page), demandeId);
    if (reference) {
      logStep(`référence Enedis → ${reference}`);
      return reference;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await page.waitForTimeout(Math.min(100, remaining));
  }

  logStep("référence Enedis vide (indisponible après 1 s)");
  return "";
}
