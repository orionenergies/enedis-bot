import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import {
  fillByTestId,
  goToBreadcrumb,
  uploadByName,
  waitReady,
} from "./helpers.js";

function isBattery(projectType: string): boolean {
  return /batterie/i.test(projectType);
}

export async function fillProduction(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<void> {
  const { plant, otherPlant } = body;

  if (isBattery(plant.projectType)) {
    await page.locator('label[for="SiteConcerned1"]').click();
    await page.locator('label[data-testid="BTInjection"]').click();
  }

  await fillByTestId(page, "PmaxActuelleInj", plant.convertersPower);
  await fillByTestId(page, "PraccordementInjection", plant.maxConvertingPower);
  if (plant.powerLimitingDocument) {
    await uploadByName(page, "AttestationBridage", plant.powerLimitingDocument, workspace);
  }
  await fillByTestId(page, "ProductiviteAnnuelle", plant.energy);
  await fillByTestId(page, "NbGroupesStockage", plant.convertersNumber);
  await fillByTestId(page, "PuissanceCrete", plant.power);
  await fillByTestId(page, "NumeroLaureatAos", plant.offerName);
  await uploadByName(
    page,
    "CourrierDesignationLaureatAos",
    plant.offerDocument,
    workspace,
  );

  if (otherPlant?.names?.length) {
    // Join des noms d'autres demandes
    const joined = otherPlant.names.join(", ").slice(0, 255);
    const ref = page.locator('textarea[name="RefAutresDemandes"]');
    await ref.waitFor({ state: "visible", timeout: 20_000 });
    await ref.fill(joined);
  }

  if (plant.batteryInverter) {
    await goToBreadcrumb(page, "Consommation");
    await waitReady(page);
    // Puissance de raccordement soutirage ← maxPower de l'onduleur batterie
    await fillByTestId(page, "PraccSoutirage", plant.batteryInverter.maxPower);
  }

  await goToBreadcrumb(page, "Construction");
  await waitReady(page);
}
