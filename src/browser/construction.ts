import type { Page } from "playwright";
import type { DemandBody, Inverter } from "../types.js";
import type { TempWorkspace } from "../files.js";
import { coordinateToDms } from "../parsers.js";
import {
  clickRadioById,
  fillById,
  fillByTestId,
  goToBreadcrumb,
  logStep,
  setVSelectDirection,
  uploadByName,
  waitReady,
} from "./helpers.js";

async function clickAdd(page: Page, testId: string, times: number): Promise<void> {
  if (times <= 0) return;
  const btn = page.getByTestId(testId);
  await btn.waitFor({ state: "visible", timeout: 30_000 });
  for (let i = 0; i < times; i++) {
    await btn.click();
    await page.waitForTimeout(500);
  }
}

/** Dernier index `NumeroAffaire{i}` déjà présent (−1 si aucun). */
export async function lastNumeroAffaireIndex(page: Page): Promise<number> {
  let last = -1;
  while (
    (await page
      .locator(
        `#NumeroAffaire${last + 1}, [data-testid="NumeroAffaire${last + 1}"], input[name="NumeroAffaire${last + 1}"]`,
      )
      .count()) > 0
  ) {
    last += 1;
  }
  return last;
}

/** Clics « Ajouter » pour que l'index max final soit `namesLength - 1`. */
export function affaireAddClicks(lastIndex: number, namesLength: number): number {
  return Math.max(0, namesLength - 1 - lastIndex);
}

/** Nombre de blocs détail onduleur déjà présents dans le brouillon. */
async function countOnduleurBlocks(page: Page): Promise<number> {
  let n = 0;
  while (
    (await page.locator(`[data-testid="onduleurPuissance-${n}"], input[name="onduleurPuissance-${n}"]`).count()) >
    0
  ) {
    n += 1;
  }
  return n;
}

async function fillInverterDetailBlock(
  page: Page,
  index: number,
  inverter: Inverter,
  workspace: TempWorkspace,
): Promise<void> {
  await uploadByName(page, `onduleurRefDoc-${index}`, inverter.manual, workspace);
  await fillByTestId(page, `onduleurPuissance-${index}`, inverter.power);
  await fillByTestId(page, `onduleurPuissanceMax-${index}`, inverter.maxPower);
  await fillByTestId(page, `onduleurCourantNominal-${index}`, inverter.current);

  // Commutation forcée / Triphasé / Schéma équivalent série
  await clickRadioById(page, `onduleurTypeElec-${index}1`);
  await clickRadioById(page, `onduleurTypeConnexion-${index}1`);
  await fillByTestId(page, `onduleurTensionAssigne-${index}`, inverter.voltage);
  await clickRadioById(page, `onduleurSchemaTransfo-${index}0`);

  await fillByTestId(page, `onduleurPr-${index}`, inverter.rImpedance);
  await fillByTestId(page, `onduleurXr-${index}`, inverter.xImpedance);
}

async function fillPoint(
  page: Page,
  pointIndex: number,
  lat: ReturnType<typeof coordinateToDms>,
  lon: ReturnType<typeof coordinateToDms>,
): Promise<void> {
  const p = pointIndex;
  await fillByTestId(page, `p${p}latdeg`, lat.degrees);
  await fillByTestId(page, `p${p}latmin`, lat.minutes);
  await fillById(page, `p${p}latsec`, lat.seconds);
  await setVSelectDirection(page, `p${p}latdir`, lat.direction);

  await fillByTestId(page, `p${p}londeg`, lon.degrees);
  await fillByTestId(page, `p${p}lonmin`, lon.minutes);
  await fillById(page, `p${p}lonsec`, lon.seconds);
  await setVSelectDirection(page, `p${p}londir`, lon.direction);
}

export async function fillConstruction(
  page: Page,
  body: DemandBody,
  workspace: TempWorkspace,
): Promise<void> {
  const { plant, otherPlant } = body;

  await uploadByName(page, "SchemaUnifilaire", plant.electricScheme, workspace);

  // n-1 clics « Ajouter un onduleur » (table PV) pour atteindre n lignes
  const n = plant.inverters.length;
  await clickAdd(page, "UniteProd-add", Math.max(0, n - 1));

  for (let i = 0; i < n; i++) {
    const inv = plant.inverters[i];
    await fillByTestId(page, `ReferenceUniteProd${i}`, inv.model);
    await fillByTestId(page, `PuissanceUniteProd${i}`, inv.maxPower);
    await fillByTestId(page, `NombreUniteProd${i}`, inv.number);
  }

  // 4 points extrémaux WGS84 DMS
  for (let i = 0; i < 4; i++) {
    const c = plant.coordinates[i];
    await fillPoint(
      page,
      i + 1,
      coordinateToDms({
        xx: c.xx,
        yy: c.yy,
        zz: c.zz,
        direction: c.direction,
      }),
      coordinateToDms({
        xx: c.lonXx,
        yy: c.lonYy,
        zz: c.lonZz,
        direction: c.lonDirection,
      }),
    );
  }

  // Puissance Q (otherPlants.power) — Oui puis champ .puissance-q (id dynamique)
  if (otherPlant) {
    const puissanceQOui = page.locator('label[for="PuissanceQ0"]').first();
    await puissanceQOui.waitFor({ state: "visible", timeout: 30_000 });
    await puissanceQOui.click();
    const puissanceQ = page.locator("input.puissance-q").first();
    await puissanceQ.waitFor({ state: "visible", timeout: 15_000 });
    await puissanceQ.fill(String(otherPlant.power));
  }

  // Autres installations : n'ajouter que le delta jusqu'à l'index names.length - 1
  if (otherPlant?.names?.length) {
    const lastIndex = await lastNumeroAffaireIndex(page);
    const targetIndex = otherPlant.names.length - 1;
    const clicks = affaireAddClicks(lastIndex, otherPlant.names.length);
    logStep(`autres installations index ${lastIndex} → ${targetIndex} (${clicks} ajout(s))`);
    await clickAdd(page, "CoupleAffaireContrat-add", clicks);
    for (let i = 0; i < otherPlant.names.length; i++) {
      await fillByTestId(page, `NumeroAffaire${i}`, otherPlant.names[i]);
    }
  }

  // Blocs détail onduleur : 1 par entrée inverters (+ 1 si batteryInverter).
  // Le brouillon dupliqué peut déjà en contenir plusieurs → n'ajouter que le delta.
  const neededBlocks = n + (plant.batteryInverter ? 1 : 0);
  const existingBlocks = await countOnduleurBlocks(page);
  logStep(`onduleurs blocs ${existingBlocks} → ${neededBlocks}`);
  await clickAdd(page, "Onduleur-add", Math.max(0, neededBlocks - existingBlocks));

  for (let i = 0; i < n; i++) {
    await fillInverterDetailBlock(page, i, plant.inverters[i], workspace);
  }
  if (plant.batteryInverter) {
    await fillInverterDetailBlock(page, n, plant.batteryInverter, workspace);
  }

  await goToBreadcrumb(page, "Documents");
  await waitReady(page);
}
