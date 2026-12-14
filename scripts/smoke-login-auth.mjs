/**
 * Smoke login authentifié (sans déposer de demande).
 * Usage: node scripts/smoke-login-auth.mjs
 */
import { chromium } from "playwright";

const username = process.env.ENEDIS_USERNAME?.trim();
const password = process.env.ENEDIS_PASSWORD?.trim();
if (!username || !password) {
  console.error(JSON.stringify({ ok: false, error: "ENEDIS_USERNAME/PASSWORD manquants" }));
  process.exit(1);
}

const URL =
  process.env.ENEDIS_SUIVI_URL ??
  "https://www.raccordement-entreprise-enedis.fr/suivi-dossier-fr-4";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 1440, height: 900 } });

try {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });

  const cookies = page.getByRole("button", { name: /Accepter les cookies/i });
  if (await cookies.isVisible().catch(() => false)) {
    await cookies.click();
  }

  const email = page.locator("#user-mail, input[name='UserName']").first();
  await email.waitFor({ state: "visible", timeout: 20_000 });
  await email.fill(username);
  await page.locator("#user-password, input[name='Password']").first().fill(password);

  const save = page.locator("#save-session");
  if (await save.count()) {
    const checked = await save.isChecked().catch(() => false);
    if (!checked) {
      const label = page.locator('label[for="save-session"]');
      if (await label.count()) {
        await label.click({ force: true });
      } else {
        await save.evaluate((el) => {
          el.checked = true;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
    }
  }

  const submit = page.locator("button").filter({ hasText: /Connexion/i }).first();
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined),
    submit.click(),
  ]);
  await page.waitForTimeout(1500);

  if (await cookies.isVisible().catch(() => false)) {
    await cookies.click();
  }

  const stillLogin = /\/Account\/Login/i.test(page.url());

  // Modal migration technique
  const fermer = page.getByRole("button", { name: /^Fermer$/i });
  if (await fermer.isVisible().catch(() => false)) await fermer.click();

  const search = page.locator('input[name="search-dossier"]');
  const hasSearch = await search
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(() => true)
    .catch(() => false);

  let brouillonRows = 0;
  if (hasSearch) {
    await search.fill("brouillon");
    await page.waitForTimeout(2000);
    brouillonRows = await page.locator("#liste-dossiers tbody tr").count();
  }

  // Ne pas créer de dossier : juste vérifier l'accès suivi + présence brouillons
  console.log(
    JSON.stringify(
      {
        ok: !stillLogin && hasSearch && brouillonRows > 0,
        stillLogin,
        hasSearchDossier: hasSearch,
        brouillonRows,
        url: page.url(),
      },
      null,
      2,
    ),
  );

  if (stillLogin || !hasSearch || brouillonRows === 0) process.exit(2);
} catch (err) {
  console.error(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      url: page.url(),
    }),
  );
  process.exit(1);
} finally {
  await browser.close();
}
