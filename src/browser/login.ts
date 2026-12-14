import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

async function acceptCookiesIfPresent(page: Page): Promise<void> {
  const accept = page
    .getByRole("button", { name: /Accepter les cookies/i })
    .or(page.locator("button").filter({ hasText: /Accepter les cookies/i }));
  const visible = await accept
    .first()
    .waitFor({ state: "visible", timeout: 4_000 })
    .then(() => true)
    .catch(() => false);
  if (visible) {
    await accept.first().click();
    await page.waitForTimeout(300);
  }
}

/** Modal d'info technique (migration) qui masque la liste au premier chargement. */
export async function dismissInfoModalIfPresent(page: Page): Promise<void> {
  const close = page.getByRole("button", { name: /^Fermer$/i });
  const visible = await close
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (visible) {
    await close.click();
    await page.waitForTimeout(300);
  }
}

/**
 * Login Enedis si le formulaire est présent.
 * Sélecteurs réels du portail (2026) :
 * - email : #user-mail (name=UserName)
 * - password : #user-password (name=Password)
 * - session : #save-session
 */
export async function loginIfNeeded(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await waitReady(page);
  await acceptCookiesIfPresent(page);

  const email = page.locator("#user-mail, input[name='UserName'], #UserName").first();
  const appears = await email
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);

  if (!appears) {
    return;
  }

  await email.fill(username);

  const passwordInput = page
    .locator("#user-password, input[name='Password'], #Password")
    .first();
  await passwordInput.fill(password);

  const saveSession = page.locator("#save-session");
  if (await saveSession.count()) {
    const checked = await saveSession.isChecked().catch(() => false);
    if (!checked) {
      // Switch custom : check() Playwright échoue souvent → label / JS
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
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined),
    submit.click(),
  ]);
  await waitReady(page);
  await acceptCookiesIfPresent(page);
  await dismissInfoModalIfPresent(page);

  // Vérifie qu'on n'est plus sur la page login
  if (/\/Account\/Login/i.test(page.url())) {
    throw new Error("Échec de connexion Enedis (toujours sur /Account/Login)");
  }
}
