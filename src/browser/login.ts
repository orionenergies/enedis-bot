import type { Page } from "playwright";
import { waitReady } from "./helpers.js";

export async function loginIfNeeded(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await waitReady(page);

  const userField = page.locator("#UserName");
  const appears = await userField
    .waitFor({ state: "visible", timeout: 8_000 })
    .then(() => true)
    .catch(() => false);

  if (!appears) {
    return;
  }

  await userField.fill(username);
  await page.locator("#Password").fill(password);

  const saveSession = page.locator("#save-session");
  if (await saveSession.count()) {
    const checked = await saveSession.isChecked().catch(() => false);
    if (!checked) {
      await saveSession.check({ force: true });
    }
  }

  await page.locator("button.pracma-btn-primary--large").filter({ hasText: "Connexion" }).click();
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await waitReady(page);
}
