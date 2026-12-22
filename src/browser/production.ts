import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import {
  fillByTestId,
  goToBreadcrumb,
  logStep,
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

  await fillByTestId(page, "PmaxActuelleInj", plant.invertersPower);
  await fillByTestId(page, "PraccordementInjection", plant.maxInvertingPower);
  if (plant.powerLimitingDocument) {
    logStep("bridage dynamique + attestation");
    // Sans « Oui, par bridage dynamique », le champ AttestationBridage n'existe pas.
    const bridageOui = page.locator('label[for="IsBridagePointLivraison1"]').first();
    if (await bridageOui.count()) {
      await bridageOui.click();
      await page.waitForTimeout(400);
    }
    await uploadByName(page, "AttestationBridage", plant.powerLimitingDocument, workspace);
  }
  await fillByTestId(page, "ProductiviteAnnuelle", plant.energy);
  await fillByTestId(page, "NbGroupesStockage", plant.invertersNumber);
  await fillByTestId(page, "PuissanceCrete", plant.power);
  await fillByTestId(page, "NumeroLaureatAos", plant.offerReference);
  await uploadByName(
    page,
    "CourrierDesignationLaureatAos",
    plant.offerDocument,
    workspace,
  );

  // Demande de raccordement indirect : Non (sauf indication contraire)
  const indirectNon = page.locator('label[for="IsRaccIndirect1"], label[data-testid="IsRaccIndirect"]').filter({ hasText: /^Non$/i });
  if (await page.locator('input[name="IsRaccIndirect"]').count()) {
    const non = page.locator('label[for="IsRaccIndirect1"]').first();
    if (await non.count()) await non.click();
    else if (await indirectNon.count()) await indirectNon.first().click();
  }

  if (otherPlant?.names?.length) {
    // Join des noms d'autres demandes
    const joined = otherPlant.names.join(", ").slice(0, 255);
    const ref = page.locator('textarea[name="RefAutresDemandes"]');
    await ref.waitFor({ state: "visible", timeout: 20_000 });
    await ref.fill(joined);
  }

  if (plant.powerComment) {
    logStep("commentaire production");
    const comment = page.locator("#InformationsComplementairesProd");
    await comment.scrollIntoViewIfNeeded();
    await comment.waitFor({ state: "visible", timeout: 20_000 });
    await comment.fill(plant.powerComment);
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
