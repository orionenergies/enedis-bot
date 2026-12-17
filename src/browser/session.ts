import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, Page } from "playwright";

/** Lit un storageState Playwright s'il existe et est un JSON valide. */
export function loadStorageStatePath(sessionPath: string): string | undefined {
  try {
    if (!fs.existsSync(sessionPath)) return undefined;
    const raw = fs.readFileSync(sessionPath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return undefined;
    return sessionPath;
  } catch {
    return undefined;
  }
}

/** Écrase le fichier de session avec l'état cookies / storage du contexte. */
export async function saveSession(
  context: BrowserContext,
  sessionPath: string,
): Promise<void> {
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  await context.storageState({ path: sessionPath });
}

/** True si on est encore sur le formulaire de login Enedis. */
export async function isLoginFormVisible(page: Page): Promise<boolean> {
  if (/\/Account\/Login/i.test(page.url())) return true;
  const email = page.locator("#user-mail, input[name='UserName'], #UserName").first();
  return email
    .waitFor({ state: "visible", timeout: 3_000 })
    .then(() => true)
    .catch(() => false);
}

/** True si la liste / recherche dossiers est accessible (session valide). */
export async function isAuthenticated(page: Page): Promise<boolean> {
  if (await isLoginFormVisible(page)) return false;
  const search = page.locator('input[name="search-dossier"]');
  return search
    .waitFor({ state: "visible", timeout: 8_000 })
    .then(() => true)
    .catch(() => false);
}
