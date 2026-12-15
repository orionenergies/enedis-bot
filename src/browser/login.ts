import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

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

export async function loginIfNeeded(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await waitReady(page);
  await acceptCookies(page);

  const email = page.locator("#user-mail, input[name='UserName'], #UserName").first();
  const appears = await email
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);

  if (!appears) {
    return;
  }

  await email.fill(username);
  await page.locator("#user-password, input[name='Password'], #Password").first().fill(password);

  const saveSession = page.locator("#save-session");
  if (await saveSession.count()) {
    const checked = await saveSession.isChecked().catch(() => false);
    if (!checked) {
      const label = page.locator('label[for="save-session"]');
      if (await label.count()) {
        await label.click({ force: true });
      } else {
        await saveSession.evaluate((el: HTMLInputElement) => {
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

  await waitReady(page);
  await acceptCookies(page);
  await dismissInfoModalIfPresent(page);
}
