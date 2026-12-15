/**
 * Smoke test sans credentials : vérifie la page login Enedis et les sélecteurs.
 * Usage: node scripts/smoke-login-page.mjs
 */
import { chromium } from "playwright";

const URL =
  process.env.ENEDIS_SUIVI_URL ??
  "https://www.raccordement-entreprise-enedis.fr/suivi-dossier-fr-4";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ locale: "fr-FR" });

try {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });

  const cookies = page.getByRole("button", { name: /Accepter les cookies/i });
  if (await cookies.isVisible().catch(() => false)) {
    await cookies.click();
  }

  const email = page.locator("#user-mail, input[name='UserName']").first();
  await email.waitFor({ state: "visible", timeout: 20_000 });
  const password = page.locator("#user-password, input[name='Password']").first();
  await password.waitFor({ state: "visible", timeout: 5_000 });
  const save = page.locator("#save-session");
  const submit = page.locator("button").filter({ hasText: /Connexion/i }).first();

  console.log(
    JSON.stringify(
      {
        ok: true,
        url: page.url(),
        hasEmail: (await email.count()) > 0,
        hasPassword: (await password.count()) > 0,
        hasSaveSession: (await save.count()) > 0,
        hasSubmit: (await submit.count()) > 0,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
