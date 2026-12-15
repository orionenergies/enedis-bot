import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

async function acceptCookies(page: Page): Promise<void> {
  const accept = page
    .locator("button.cookies-accept-all")
    .or(page.getByRole("button", { name: "Accepter les cookies" }))
    .first();
  const visible = await accept
    .waitFor({ state: "visible", timeout: 4_000 })
    .then(() => true)
    .catch(() => false);
  if (!visible) return;
  await accept.click();
  await accept.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
}

export async function loginIfNeeded(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await waitReady(page);
  await acceptCookies(page);

  const userField = page.locator("#user-mail, input[name='UserName'], #UserName").first();
  const appears = await userField
    .waitFor({ state: "visible", timeout: 8_000 })
    .then(() => true)
    .catch(() => false);

  if (!appears) {
    return;
  }

  await userField.fill(username);
  await page.locator("#user-password, input[name='Password'], #Password").first().fill(password);

  const saveSession = page.locator("#save-session");
  if (await saveSession.count()) {
    const checked = await saveSession.isChecked().catch(() => false);
    if (!checked) {
      await saveSession.check({ force: true });
    }
  }

  await page.locator("button.pracma-btn-primary--large").filter({ hasText: "Connexion" }).click();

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
}
