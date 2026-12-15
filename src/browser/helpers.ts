import type { Locator, Page } from "playwright";
import { downloadToTemp, type TempWorkspace } from "../files.js";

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
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  await locator.fill(String(value));
}

export async function fillById(
  page: Page,
  id: string,
  value: string | number,
): Promise<void> {
  const locator = page.locator(`#${CSS.escape(id)}`);
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  await locator.fill(String(value));
}

export async function clickRadioById(page: Page, id: string): Promise<void> {
  const label = page.locator(`label[for="${id}"]`);
  if (await label.count()) {
    await label.first().click();
    return;
  }
  await page.locator(`#${CSS.escape(id)}`).check({ force: true });
}

export async function checkByName(page: Page, name: string): Promise<void> {
  const input = page.locator(`input[name="${name}"]`).first();
  await input.waitFor({ state: "attached", timeout: 30_000 });
  if (await input.isChecked()) return;

  const id = await input.getAttribute("id");
  if (id) {
    const label = page.locator(`label[for="${id}"]`);
    if (await label.count()) {
      await label.click();
      return;
    }
  }
  await input.check({ force: true });
}

export async function goToBreadcrumb(page: Page, stepTitle: string): Promise<void> {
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

/**
 * Télécharge l'URL puis attache le fichier via l'input[type=file] du champ name.
 */
export async function uploadByName(
  page: Page,
  name: string,
  fileUrl: string,
  workspace: TempWorkspace,
): Promise<void> {
  const fileInput = await resolveFileInput(page, name);
  const localPath = await downloadToTemp(fileUrl, workspace, name);
  await fileInput.setInputFiles(localPath);
  await page.waitForTimeout(800);
}

export async function selectFirstComboboxOption(
  page: Page,
  searchInputLocator: Locator,
  query: string,
): Promise<void> {
  await searchInputLocator.waitFor({ state: "visible", timeout: 30_000 });
  await searchInputLocator.click();
  await searchInputLocator.fill(query);
  await page.waitForTimeout(700);
  const option = page.locator('[role="option"]').first();
  await option.waitFor({ state: "visible", timeout: 30_000 });
  await option.click();
}

export async function setVSelectDirection(
  page: Page,
  inputId: string,
  direction: string,
): Promise<void> {
  const input = page.locator(`#${CSS.escape(inputId)}`);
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
