import type { Page } from "playwright";
import { waitReady } from "./helpers.js";
import {
  isAuthenticated,
  isLoginFormVisible,
  saveSession,
} from "./session.js";

async function acceptCookies(page: Page): Promise<void> {
  const accept = page
    .locator("button.cookies-accept-all")
    .or(page.getByRole("button", { name: /Accepter les cookies/i }))
    .first();
  const visible = await accept
    .waitFor({ state: "visible", timeout: 4_000 })
    .then(() => true)
    .catch(() => false);
  if (!visible) return;
  await accept.click();
  await accept.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
}

/** Modal d'info technique (migration) qui masque la liste au premier chargement. */
export async function dismissInfoModalIfPresent(page: Page): Promise<void> {
  const close = page.getByRole("button", { name: /^Fermer$/i });
  const visible = await close
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!visible) return;
  await close.click();
  await page.waitForTimeout(300);
}

async function loginWithCredentials(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  const email = page.locator("#user-mail, input[name='UserName'], #UserName").first();
  await email.waitFor({ state: "visible", timeout: 15_000 });
  await email.fill(username);
  await page.locator("#user-password, input[name='Password'], #Password").first().fill(password);

  const saveSessionBox = page.locator("#save-session");
  if (await saveSessionBox.count()) {
    const checked = await saveSessionBox.isChecked().catch(() => false);
    if (!checked) {
      const label = page.locator('label[for="save-session"]');
      if (await label.count()) {
        await label.click({ force: true });
      } else {
        await saveSessionBox.evaluate((el: HTMLInputElement) => {
          el.checked = true;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
    }
  }

  const submit = page
    .locator('button[type="submit"].pracma-btn-primary--large, button.pracma-btn-primary--large')
    .filter({ hasText: /Connexion/i })
    .first();
  await submit.click();

  const leftLogin = page
    .waitForURL((url) => !url.pathname.includes("/Account/Login"), { timeout: 20_000 })
    .then(() => "ok" as const);
  const rejected = page
    .getByText("Email ou Mot de passe incorrect")
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => "rejected" as const);
  const outcome = await Promise.race([leftLogin, rejected]).catch(() => "timeout" as const);

  if (outcome === "rejected" || page.url().includes("/Account/Login")) {
    throw new Error(
      outcome === "rejected"
        ? "Connexion Enedis refusée : Email ou Mot de passe incorrect"
        : "Connexion Enedis refusée : toujours sur la page de login.",
    );
  }
}

/**
 * Connexion Enedis :
 * 1. Si cookies de session déjà chargés et valides → on continue
 * 2. Sinon login identifiants (avec « garder la session »)
 * 3. Dans tous les cas d'auth réussie, écrase le fichier de session
 */
export async function loginIfNeeded(
  page: Page,
  username: string,
  password: string,
  opts?: { sessionPath?: string; usedStoredSession?: boolean },
): Promise<"cookie" | "credentials"> {
  await waitReady(page);
  await acceptCookies(page);
  await dismissInfoModalIfPresent(page);

  let method: "cookie" | "credentials" = "credentials";

  if (opts?.usedStoredSession && (await isAuthenticated(page))) {
    method = "cookie";
    console.error("[enedis] session cookie valide — skip login identifiants");
  } else if (await isLoginFormVisible(page)) {
    if (opts?.usedStoredSession) {
      console.error("[enedis] session cookie invalide — fallback identifiants");
    }
    await loginWithCredentials(page, username, password);
    method = "credentials";
    await waitReady(page);
    await acceptCookies(page);
    await dismissInfoModalIfPresent(page);
  } else if (await isAuthenticated(page)) {
    method = "cookie";
  } else {
    throw new Error(
      "Connexion Enedis : ni formulaire de login ni liste dossiers visibles",
    );
  }

  if (!(await isAuthenticated(page))) {
    throw new Error("Connexion Enedis refusée : liste dossiers inaccessible après login");
  }

  if (opts?.sessionPath) {
    await saveSession(page.context(), opts.sessionPath);
    console.error(`[enedis] session sauvegardée → ${opts.sessionPath} (${method})`);
  }

  return method;
}
