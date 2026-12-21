import { readFile, stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { Locator, Page } from "playwright";
import { compressPdfUnderLimit, downloadToTemp, type TempWorkspace } from "../files.js";

/** Enedis refuse tout fichier strictement au-dessus de 7 Mo. */
export const ENEDIS_MAX_UPLOAD_BYTES = 7 * 1024 * 1024;

/** Log d'étape avec datetime Europe/Paris (Cloud Run / stderr). */
export function logStep(message: string): void {
  const when = new Date().toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    hour12: false,
  });
  console.error(`[enedis ${when}] ${message}`);
}

/** Échappe un id pour un sélecteur CSS (sans dépendre de globalThis.CSS). */
export function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
}

export async function waitReady(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(400);
}

export async function fillByTestId(
  page: Page,
  testId: string,
  value: string | number,
): Promise<void> {
  const locator = page.getByTestId(testId);
  // Certains champs existent dans le DOM hors onglet actif (hidden) :
  // attendre attached puis rendre visible via navigation amont.
  await locator.waitFor({ state: "attached", timeout: 30_000 });
  if (!(await locator.isVisible())) {
    await locator.waitFor({ state: "visible", timeout: 30_000 });
  }
  await locator.fill(String(value));
}

export async function fillById(
  page: Page,
  id: string,
  value: string | number,
): Promise<void> {
  const locator = page.locator(`#${cssEscape(id)}`);
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  await locator.fill(String(value));
}

export async function clickRadioById(page: Page, id: string): Promise<void> {
  const label = page.locator(`label[for="${id}"]`);
  if (await label.count()) {
    await label.first().click();
    return;
  }
  await page.locator(`#${cssEscape(id)}`).check({ force: true });
}

export async function checkByName(page: Page, name: string): Promise<void> {
  const input = page.locator(`input[name="${name}"]`).first();
  await input.waitFor({ state: "attached", timeout: 30_000 });
  if (await input.isChecked()) return;

  await input.scrollIntoViewIfNeeded().catch(() => undefined);

  // Les switches Enedis sont souvent hors viewport / masqués : forcer via JS
  await input.evaluate((el: HTMLInputElement) => {
    el.checked = true;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  if (await input.isChecked().catch(() => false)) return;

  const id = await input.getAttribute("id");
  if (id) {
    const label = page.locator(`label[for="${id}"]`);
    if (await label.count()) {
      await label.click({ force: true }).catch(() => undefined);
    }
  }
  await input.check({ force: true }).catch(() => undefined);
}

export async function goToBreadcrumb(page: Page, stepTitle: string): Promise<void> {
  logStep(`onglet → ${stepTitle}`);
  const step = page
    .locator("span.pracma-breadcrumb-etape")
    .filter({ hasText: stepTitle })
    .first();
  await step.waitFor({ state: "visible", timeout: 30_000 });
  await step.click();
  await waitReady(page);
}

async function resolveFileInput(page: Page, name: string): Promise<Locator> {
  // Cas direct : input file avec le même name
  const byName = page.locator(`input[type="file"][name="${name}"]`);
  if (await byName.count()) return byName.first();

  // Readonly associé → même input-group
  const readonly = page.locator(`input[name="${name}"][readonly]`).first();
  await readonly.waitFor({ state: "attached", timeout: 30_000 });
  const group = readonly.locator("xpath=ancestor::div[contains(@class,'input-group')][1]");
  const inGroup = group.locator('input[type="file"]');
  if (await inGroup.count()) return inGroup.first();

  // Fallback id dérivé (ex. Kbis → KbisBeneficiaire)
  const candidates = page.locator('input[type="file"]');
  const count = await candidates.count();
  const needle = name.toLowerCase();
  for (let i = 0; i < count; i++) {
    const el = candidates.nth(i);
    const id = (await el.getAttribute("id")) ?? "";
    const n = (await el.getAttribute("name")) ?? "";
    if (id.toLowerCase().includes(needle) || n.toLowerCase() === needle) {
      return el;
    }
  }

  throw new Error(`Input file introuvable pour name="${name}"`);
}

function uploadStem(localPath: string): string {
  const base = basename(localPath);
  const ext = extname(base);
  return ext ? base.slice(0, -ext.length) : base;
}

async function readUploadRejection(page: Page): Promise<string | null> {
  const text = await page.evaluate(() => {
    const nodes = Array.from(
      document.querySelectorAll(".swal2-popup, .modal.show, .toast, .alert, .alert-danger, [role='alert']"),
    );
    const joined = nodes.map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()).join(" | ");
    const body = (document.body?.innerText || "").replace(/\s+/g, " ");
    const haystack = `${joined} ${body}`;
    const match = haystack.match(/Le fichier [^.]{1,80} est trop volumineux\.[^.]*\./i);
    return match ? match[0] : null;
  });
  return text;
}

/**
 * Télécharge l'URL, attache le fichier, puis attend qu'Enedis confirme
 * (champ readonly renseigné). Un refus (taille, format) lève une erreur.
 */
export async function uploadByName(
  page: Page,
  name: string,
  fileUrl: string,
  workspace: TempWorkspace,
): Promise<void> {
  logStep(`upload ${name}`);
  const fileInput = await resolveFileInput(page, name);
  const downloaded = await downloadToTemp(fileUrl, workspace, name);
  const rawSize = (await stat(downloaded)).size;
  const localPath = await compressPdfUnderLimit(downloaded, ENEDIS_MAX_UPLOAD_BYTES);
  if (localPath !== downloaded) {
    const compressed = (await stat(localPath)).size;
    logStep(`compression ${name} ${rawSize} → ${compressed} octets`);
  }

  const readonly = page.locator(`input[name="${name}"][readonly]`).first();
  const stem = uploadStem(localPath);
  const rejectionBefore = await readUploadRejection(page);

  let dialogMessage = "";
  const onDialog = async (dialog: { message: () => string; dismiss: () => Promise<void> }) => {
    dialogMessage = dialog.message();
    await dialog.dismiss().catch(() => undefined);
  };
  page.on("dialog", onDialog);

  // Le champ readonly est d'abord rempli avec le nom local, avant la fin de HandleUpload.
  // Attendre la réponse serveur, sinon un changement d'onglet annule l'envoi.
  let uploadFileName: string | null = null;
  let uploadFailed: string | null = null;
  const onResponse = async (response: {
    url: () => string;
    request: () => { method: () => string };
    ok: () => boolean;
    status: () => number;
    json: () => Promise<unknown>;
  }) => {
    if (!response.url().includes("/DemandeRaccordement/HandleUpload")) return;
    if (response.request().method() !== "POST") return;
    if (!response.ok()) {
      uploadFailed = `HTTP ${response.status()}`;
      return;
    }
    try {
      const body = (await response.json()) as { FileName?: string };
      if (body?.FileName) uploadFileName = body.FileName;
      else uploadFailed = "réponse HandleUpload sans FileName";
    } catch {
      uploadFailed = "réponse HandleUpload illisible";
    }
  };
  page.on("response", onResponse);

  try {
    const ext = (localPath !== downloaded ? ".pdf" : extname(downloaded).toLowerCase()) || ".pdf";
    const mimeType =
      ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "application/pdf";
    await fileInput.setInputFiles({
      name: `${name}${ext}`,
      mimeType,
      buffer: await readFile(localPath),
    });
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const rejection = dialogMessage || (await readUploadRejection(page));
      if (
        rejection &&
        rejection !== rejectionBefore &&
        /trop volumineux|taille maximale|refusé/i.test(rejection)
      ) {
        throw new Error(`Upload ${name} refusé par Enedis : ${rejection}`);
      }
      if (uploadFailed) {
        throw new Error(`Upload ${name} refusé par Enedis : ${uploadFailed}`);
      }
      if (uploadFileName) {
        if (await readonly.count()) {
          const value = await readonly.inputValue().catch(() => "");
          if (value === uploadFileName || value === stem) {
            logStep(`upload ${name} ok (${value || uploadFileName})`);
            return;
          }
        } else {
          logStep(`upload ${name} ok (${uploadFileName})`);
          return;
        }
      }
      await page.waitForTimeout(250);
    }
    throw new Error(`Upload ${name} non confirmé par Enedis (HandleUpload absent)`);
  } finally {
    page.off("dialog", onDialog);
    page.off("response", onResponse);
  }
}

export async function selectFirstComboboxOption(
  page: Page,
  searchInputLocator: Locator,
  query: string,
  opts?: { clearFirst?: boolean; waitMs?: number },
): Promise<void> {
  await searchInputLocator.waitFor({ state: "visible", timeout: 30_000 });
  await searchInputLocator.click();
  if (opts?.clearFirst) {
    await searchInputLocator.fill("");
    // clear v-select selected chip if present
    const clearBtn = searchInputLocator.locator(
      "xpath=ancestor::div[contains(@class,'v-select')][1]//button[contains(@class,'vs__clear')]",
    );
    if (await clearBtn.count()) {
      await clearBtn.first().click({ force: true }).catch(() => undefined);
    }
  }
  await searchInputLocator.fill(query);
  await page.waitForTimeout(opts?.waitMs ?? 1000);
  const option = page.locator('[role="option"]').first();
  await option.waitFor({ state: "visible", timeout: 30_000 });
  await option.click();
}

export async function setVSelectDirection(
  page: Page,
  inputId: string,
  direction: string,
): Promise<void> {
  const input = page.locator(`#${cssEscape(inputId)}`);
  await input.waitFor({ state: "attached", timeout: 15_000 });

  const selected = input.locator(
    "xpath=ancestor::div[contains(@class,'v-select')][1]//span[contains(@class,'vs__selected')]",
  );
  if (await selected.count()) {
    const text = (await selected.first().innerText()).trim().toUpperCase();
    if (text === direction.toUpperCase()) return;
  }

  await input.click();
  await input.fill(direction);
  await page.waitForTimeout(300);
  const option = page
    .locator('[role="option"]')
    .filter({ hasText: new RegExp(`^\\s*${direction}\\s*$`, "i") })
    .first();
  if (await option.count()) {
    await option.click();
  } else {
    await input.press("Enter");
  }
}
