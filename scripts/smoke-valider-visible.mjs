/**
 * Rouvre un dossier et vérifie que « Valider » est visible sur Échéance (sans cliquer).
 * Usage: DOSSIER_URL=https://…/Raccordement?id=… node scripts/smoke-valider-visible.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const dossierUrl = process.env.DOSSIER_URL;
if (!dossierUrl) {
  console.error(JSON.stringify({ ok: false, error: "DOSSIER_URL requis" }));
  process.exit(1);
}
const username = process.env.ENEDIS_USERNAME?.trim();
const password = process.env.ENEDIS_PASSWORD?.trim();
if (!username || !password) {
  console.error(JSON.stringify({ ok: false, error: "ENEDIS_USERNAME/PASSWORD manquants" }));
  process.exit(1);
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 1440, height: 900 } });

try {
  await page.goto(
    "https://www.raccordement-entreprise-enedis.fr/suivi-dossier-fr-4",
    { waitUntil: "domcontentloaded" },
  );
  const cookies = page.getByRole("button", { name: /Accepter les cookies/i });
  if (await cookies.isVisible().catch(() => false)) await cookies.click();

  await page.locator("#user-mail, input[name='UserName']").first().fill(username);
  await page.locator("#user-password, input[name='Password']").first().fill(password);
  const save = page.locator("#save-session");
  if (await save.count() && !(await save.isChecked().catch(() => false))) {
    const label = page.locator('label[for="save-session"]');
    if (await label.count()) await label.click({ force: true });
  }
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined),
    page.locator("button").filter({ hasText: /Connexion/i }).first().click(),
  ]);
  const fermer = page.getByRole("button", { name: /^Fermer$/i });
  if (await fermer.isVisible().catch(() => false)) await fermer.click();

  await page.goto(dossierUrl, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  const echeance = page.locator("span.pracma-breadcrumb-etape").filter({ hasText: "Échéance" }).first();
  await echeance.click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  const validate = page.locator("button").filter({ hasText: /Valider et accéder à la synthèse/i }).first();
  const visible = await validate
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  const enabled = visible ? await validate.isEnabled() : false;

  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  const shot = "/opt/cursor/artifacts/chez-boige-valider-visible.png";
  await page.screenshot({ path: shot, fullPage: true });

  console.log(JSON.stringify({ ok: visible, enabled, url: page.url(), shot }, null, 2));
  if (!visible) process.exit(2);
} finally {
  await browser.close();
}
