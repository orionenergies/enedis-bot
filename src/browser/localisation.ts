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
  const { street, city } = parseAddress(plant.address);

  await fillByTestId(page, "localisationNomInstallation", plant.name);
  await fillByTestId(page, "localisationSiret", plant.companyNumber);

  // Adresse limitée à 38 caractères côté Enedis
  const streetTruncated = street.slice(0, 38);
  await fillByTestId(page, "localisationAdresse", streetTruncated);

  const communeInput = page.locator("#localisationCommune");
  await selectFirstComboboxOption(page, communeInput, city);

  await goToBreadcrumb(page, "Production");
  await waitReady(page);
}
