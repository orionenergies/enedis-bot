import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import { parseAddress } from "../parsers.js";
import {
  fillByTestId,
  goToBreadcrumb,
  selectFirstComboboxOption,
  waitReady,
} from "./helpers.js";

export async function fillLocalisation(page: Page, body: DemandBody): Promise<void> {
  const { plant } = body;
  const { street, city, postalCode } = parseAddress(plant.address);

  await fillByTestId(page, "localisationNomInstallation", plant.name);
  await fillByTestId(page, "localisationSiret", plant.companyNumber);

  // Enedis limite l'adresse chantier à 38 caractères
  await fillByTestId(page, "localisationAdresse", street.slice(0, 38));

  // Recherche commune : préfère "CP commune" pour désambiguïser
  const communeQuery = `${postalCode} ${city}`.trim();
  const communeInput = page.locator("#localisationCommune");
  await selectFirstComboboxOption(page, communeInput, communeQuery);

  await goToBreadcrumb(page, "Production");
  await waitReady(page);
}
