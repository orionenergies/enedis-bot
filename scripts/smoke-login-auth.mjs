/**
 * Smoke login authentifié (sans déposer de demande).
 * Usage: node scripts/smoke-login-auth.mjs
 *
 * Vérifie aussi la persistance cookie :
 * 1) login identifiants → sauvegarde storageState
 * 2) nouveau navigateur avec ce fichier → accès suivi sans formulaire
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

const sessionPath =
  process.env.ENEDIS_SESSION_PATH ||
  path.join(os.tmpdir(), `enedis-smoke-session-${process.pid}.json`);

async function acceptCookies(page) {
  const cookies = page
    .locator("button.cookies-accept-all")
    .or(page.getByRole("button", { name: /Accepter les cookies/i }))
    .first();
  if (await cookies.isVisible().catch(() => false)) {
    await cookies.click();
  }
}

async function dismissModal(page) {
  const fermer = page.getByRole("button", { name: /^Fermer$/i });
  if (await fermer.isVisible().catch(() => false)) await fermer.click();
}

async function loginWithCredentials(page) {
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
}

async function assertSuivi(page) {
  await acceptCookies(page);
  await dismissModal(page);
  const stillLogin = /\/Account\/Login/i.test(page.url());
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

  return { stillLogin, hasSearch, brouillonRows, url: page.url() };
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  // --- Pass 1 : credentials → save session ---
  const context1 = await browser.newContext({
    locale: "fr-FR",
    viewport: { width: 1440, height: 900 },
  });
  const page1 = await context1.newPage();
  await page1.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await acceptCookies(page1);
  await loginWithCredentials(page1);
  const pass1 = await assertSuivi(page1);
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
  await context1.storageState({ path: sessionPath });
  await context1.close();

  if (pass1.stillLogin || !pass1.hasSearch || pass1.brouillonRows === 0) {
    console.log(JSON.stringify({ ok: false, phase: "credentials", ...pass1, sessionPath }, null, 2));
    process.exit(2);
  }

  // --- Pass 2 : cookie only ---
  const context2 = await browser.newContext({
    locale: "fr-FR",
    viewport: { width: 1440, height: 900 },
    storageState: sessionPath,
  });
  const page2 = await context2.newPage();
  await page2.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const pass2 = await assertSuivi(page2);
  const loginFormVisible = await page2
    .locator("#user-mail, input[name='UserName']")
    .first()
    .isVisible()
    .catch(() => false);
  await context2.storageState({ path: sessionPath }); // overwrite
  await context2.close();

  const cookieOk = !pass2.stillLogin && pass2.hasSearch && !loginFormVisible;

  console.log(
    JSON.stringify(
      {
        ok: cookieOk && pass1.brouillonRows > 0,
        credentials: pass1,
        cookieReuse: { ...pass2, loginFormVisible },
        sessionPath,
      },
      null,
      2,
    ),
  );

  if (!cookieOk) process.exit(2);
} catch (err) {
  console.error(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
  process.exit(1);
} finally {
  await browser.close();
  if (!process.env.ENEDIS_SESSION_PATH) {
    fs.rmSync(sessionPath, { force: true });
  }
}
