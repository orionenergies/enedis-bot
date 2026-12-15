import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import { parseAddress, parseGps } from "../parsers.js";
import {
  cssEscape,
  fillByTestId,
  goToBreadcrumb,
  selectFirstComboboxOption,
  waitReady,
} from "./helpers.js";

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function ensureChantierAddressEditable(page: Page): Promise<void> {
  // Si « même adresse que le bénéficiaire » est coché, le CP/INSEE du template restent
  const sameAddress = page.locator(
    'input[type="checkbox"][name*="Adresse" i], input[type="checkbox"][id*="AdresseIdentique" i], input[type="checkbox"][id*="adresseIdentique" i]',
  );
  const count = await sameAddress.count();
  for (let i = 0; i < count; i++) {
    const el = sameAddress.nth(i);
    if (await el.isChecked().catch(() => false)) {
      const id = await el.getAttribute("id");
      if (id) {
        const label = page.locator(`label[for="${id}"]`);
        if (await label.count()) {
          await label.click();
        } else {
          await el.uncheck({ force: true }).catch(() => undefined);
        }
      }
    }
  }

  // Variante radio Oui/Non
  const nonLabel = page
    .locator("label")
    .filter({ hasText: /adresse du chantier n.est pas la même|Non/i })
    .first();
  // Plus sûr : chercher le libellé exact du switch visible
  const switchLabel = page
    .locator("label, .form-check-label, .btn-radio")
    .filter({ hasText: /L'adresse du chantier est la même/i })
    .first();
  if (await switchLabel.count()) {
    const inputId = await switchLabel.getAttribute("for");
    if (inputId) {
      const input = page.locator(`#${cssEscape(inputId)}`);
      if (await input.isChecked().catch(() => false)) {
        await switchLabel.click();
        await page.waitForTimeout(400);
      }
    }
  }
  void nonLabel;
}

async function fillCommune(page: Page, city: string): Promise<void> {
  const communeInput = page.locator("#localisationCommune");
  await communeInput.waitFor({ state: "visible", timeout: 30_000 });

  // Recherche par nom de commune uniquement (sans code postal)
  const queries = [city.trim(), stripAccents(city.trim())].filter(
    (q, i, arr) => q.length > 0 && arr.indexOf(q) === i,
  );

  let lastError: unknown;
  for (const query of queries) {
    try {
      await selectFirstComboboxOption(page, communeInput, query, {
        clearFirst: true,
        waitMs: 1200,
      });
      const none = page.getByText(/Aucune commune correspondante/i);
      if (await none.isVisible().catch(() => false)) {
        continue;
      }
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Commune introuvable pour « ${city} »`);
}

async function fillGpsIfPresent(page: Page, gps: string): Promise<void> {
  const { latitude, longitude } = parseGps(gps);
  const lat = page.locator(
    '[data-testid="localisationLatitude"], input[name*="Latitude" i], #localisationLatitude',
  ).first();
  const lon = page.locator(
    '[data-testid="localisationLongitude"], input[name*="Longitude" i], #localisationLongitude',
  ).first();

  if (await lat.count()) {
    await lat.fill(String(latitude));
  }
  if (await lon.count()) {
    await lon.fill(String(longitude));
  }
}

export async function fillLocalisation(page: Page, body: DemandBody): Promise<void> {
  const { plant } = body;
  const { street, city, postalCode } = parseAddress(plant.address);

  await fillByTestId(page, "localisationNomInstallation", plant.name);
  await fillByTestId(page, "localisationSiret", plant.companyNumber);

  await ensureChantierAddressEditable(page);

  // Enedis limite l'adresse chantier à 38 caractères
  await fillByTestId(page, "localisationAdresse", street.slice(0, 38));

  // CP si champ éditable présent
  const cp = page.locator(
    '[data-testid="localisationCodePostal"], input[name="localisationCodePostal"], #localisationCodePostal',
  ).first();
  if (await cp.count()) {
    await cp.fill(postalCode).catch(() => undefined);
  }

  await fillCommune(page, city);
  await fillGpsIfPresent(page, plant.gps);

  await goToBreadcrumb(page, "Production");
  await waitReady(page);
}
