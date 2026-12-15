import type { Page } from "playwright";
import type { DemandBody } from "../types.js";
import type { TempWorkspace } from "../files.js";
import {
  checkByName,
  clickRadioById,
  fillByTestId,
  goToBreadcrumb,
  uploadByName,
  waitReady,
} from "./helpers.js";

function isConstruction(projectType: string): boolean {
  return /construction/i.test(projectType);
}

function isRenovation(projectType: string): boolean {
  return /r[eé]novation/i.test(projectType);
}

/**
 * Étape Coordonnées (SPV, projet, mandat tiers).
 */
export async function fillCoordonnees(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<void> {
  const { spv, plant } = body;

  await fillByTestId(page, "SiretEntrepriseBeneficiaire", spv.spvNumber);
  await fillByTestId(page, "NomEntrepriseBeneficiaire", spv.spvName);
  await uploadByName(page, "Kbis", spv.spvKbis, workspace);

  if (isConstruction(plant.projectType)) {
    // Construction : propriétaire Oui, bâtiment déjà construit Non
    await clickRadioById(page, "proprietaire0");
    await page.locator('label[for="batimentDejaConstruit1"]').click();
  } else if (isRenovation(plant.projectType)) {
    // Rénovation : propriétaire Non, bâtiment déjà construit Oui
    await page.locator('label[for="proprietaire1"]').click();
    await page.locator('label[for="batimentDejaConstruit0"]').click();
  } else {
    // Défaut Construction si type inconnu
    await clickRadioById(page, "proprietaire0");
    await page.locator('label[for="batimentDejaConstruit1"]').click();
  }

  // Rempli en tant que tiers : Oui
  await clickRadioById(page, "radioTiersMandate0");
  // Le tiers dispose d'un mandat
  await page.locator('label[for="TypeClientMandataire1"]').click();

  for (const name of [
    "MandatSignature",
    "MandatDelegationType",
    "rbMandatL3422",
    "rbMandatSignatureCARDI",
  ]) {
    await checkByName(page, name);
  }

  await uploadByName(page, "AutorisationMandat", spv.spvMandate, workspace);

  await fillByTestId(page, "SiretEntrepriseTiers", spv.spvNumber);
  await fillByTestId(page, "nomAgenceEntrepriseTiers", spv.spvName);

  await goToBreadcrumb(page, "Localisation");
  await waitReady(page);
}
