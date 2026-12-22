import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { validateOrchestratorInput } from "./validate.js";

const sample = JSON.parse(
  readFileSync(new URL("../examples/demand.sample.json", import.meta.url), "utf8"),
) as Record<string, unknown>;

describe("validateOrchestratorInput", () => {
  it("accepte le payload demand d'exemple", () => {
    const body = validateOrchestratorInput(sample);
    assert.equal(body.instruction, "demand");
    assert.equal(body.plant.name, "Centrale Demo");
    assert.equal(body.plant.coordinates.length, 4);
    assert.equal(body.stopBeforeValidate, false);
  });

  it("accepte stopBeforeValidate (boolean ou chaîne)", () => {
    assert.equal(
      validateOrchestratorInput({ ...sample, stopBeforeValidate: true }).stopBeforeValidate,
      true,
    );
    assert.equal(
      validateOrchestratorInput({ ...sample, stopBeforeValidate: "true" }).stopBeforeValidate,
      true,
    );
    assert.equal(
      validateOrchestratorInput({ ...sample, stopBeforeValidate: "false" }).stopBeforeValidate,
      false,
    );
  });

  it("normalise la casse de l'instruction", () => {
    const body = validateOrchestratorInput({ ...sample, instruction: "  Demand  " });
    assert.equal(body.instruction, "demand");
  });

  it("refuse une instruction absente ou inconnue", () => {
    assert.throws(() => validateOrchestratorInput({}), /instruction/i);
    assert.throws(
      () => validateOrchestratorInput({ instruction: "login" }),
      /Instruction inconnue.*login.*demand/i,
    );
  });

  it("refuse un champ obligatoire manquant", () => {
    const { plant: _plant, ...rest } = sample;
    assert.throws(() => validateOrchestratorInput(rest), /plant/);
  });

  it("normalise le type de projet", () => {
    const plant = sample.plant as Record<string, unknown>;
    const body = validateOrchestratorInput({
      ...sample,
      plant: { ...plant, projectType: "  rénovation " },
    });
    assert.equal(body.plant.projectType, "Rénovation");
  });

  it("refuse un type de projet hors liste", () => {
    const plant = sample.plant as Record<string, unknown>;
    assert.throws(
      () =>
        validateOrchestratorInput({
          ...sample,
          plant: { ...plant, projectType: "🆕 Construction" },
        }),
      /Construction, Rénovation, Batterie/,
    );
  });

  it("découpe otherPlants.names et ignore les pièces vides", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.powerLimitingDocument = "";
    plant.ownershipDocument = "";
    const body = validateOrchestratorInput({
      ...sample,
      plant,
      otherPlant: undefined,
      otherPlants: { power: 367, names: "CHEZ BOIGE C-C, CHEZ BOIGE C-B,CHEZ BOIGE C-D" },
    });
    assert.equal(body.plant.powerLimitingDocument, undefined);
    assert.equal(body.plant.ownershipDocument, undefined);
    assert.deepEqual(body.otherPlant?.names, [
      "CHEZ BOIGE C-C",
      "CHEZ BOIGE C-B",
      "CHEZ BOIGE C-D",
    ]);
    assert.equal(body.plant.inverters[0].power, 45);
    assert.equal(body.plant.inverters[0].voltage, 400);
  });

  it("accepte un SIRET avec virgule finale si le SIREN est le même", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.companyNumber = "12345678900015,";
    const body = validateOrchestratorInput({
      ...sample,
      spv: { ...(sample.spv as Record<string, unknown>), spvNumber: "12345678900015" },
      plant,
    });
    assert.equal(body.plant.companyNumber, "12345678900015");
    assert.equal(body.spv.spvNumber.slice(0, 9), body.plant.companyNumber.slice(0, 9));
  });

  it("refuse deux numéros dont le SIREN diffère", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.companyNumber = "99999999900015";
    assert.throws(
      () => validateOrchestratorInput({ ...sample, plant }),
      /SIREN différent : spv.spvNumber commence par 123456789, plant.companyNumber par 999999999/,
    );
  });

  it("convertit les coordonnées lat/lon imbriquées", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.coordinates = [
      { lat: { deg: 45, min: 49, sec: "17.33", dir: "N" }, lon: { deg: 0, min: 38, sec: "13.46", dir: "E" } },
      { lat: { deg: 45, min: 49, sec: "16.85", dir: "N" }, lon: { deg: 0, min: 38, sec: "13.72", dir: "E" } },
      { lat: { deg: 45, min: 49, sec: "16.37", dir: "N" }, lon: { deg: 0, min: 38, sec: "11.94", dir: "E" } },
      { lat: { deg: 45, min: 49, sec: "16.85", dir: "N" }, lon: { deg: 0, min: 38, sec: "11.67", dir: "E" } },
    ];
    const body = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body.plant.coordinates[0].xx, 45);
    assert.equal(body.plant.coordinates[0].zz, 17.33);
    assert.equal(body.plant.coordinates[0].lonXx, 0);
    assert.equal(body.plant.coordinates[0].lonDirection, "E");
  });

  it("refuse plusieurs liens dans un même type de document", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.situationMap =
      "https://example.com/a.pdf, https://example.com/b.pdf, https://example.com/c.pdf";
    assert.throws(
      () => validateOrchestratorInput({ ...sample, plant }),
      /Plusieurs liens dans plant\.situationMap \(3\)/,
    );
  });

  it("accepte les anciens noms convert* comme alias de invert*", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    delete plant.invertersPower;
    delete plant.maxInvertingPower;
    delete plant.invertersNumber;
    plant.convertersPower = 111;
    plant.maxConvertingPower = 222;
    plant.convertersNumber = 3;
    const body = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body.plant.invertersPower, 111);
    assert.equal(body.plant.maxInvertingPower, 222);
    assert.equal(body.plant.invertersNumber, 3);
  });

  it("accepte offerReference et les anciens noms offerNumber / offerName", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    const body = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body.plant.offerReference, "AOS-2024-001");

    delete plant.offerReference;
    plant.offerNumber = "AOS-OLD-1";
    const fromNumber = validateOrchestratorInput({ ...sample, plant });
    assert.equal(fromNumber.plant.offerReference, "AOS-OLD-1");

    const plantName = { ...(sample.plant as Record<string, unknown>) };
    delete plantName.offerReference;
    plantName.offerName = "AOS-OLD-2";
    const fromName = validateOrchestratorInput({ ...sample, plant: plantName });
    assert.equal(fromName.plant.offerReference, "AOS-OLD-2");
  });

  it("accepte plant.powerComment optionnel (3 à 1000 car.)", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.powerComment = "  Bridage précisé en commentaire  ";
    const body = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body.plant.powerComment, "Bridage précisé en commentaire");
    plant.powerComment = "";
    const empty = validateOrchestratorInput({ ...sample, plant });
    assert.equal(empty.plant.powerComment, undefined);
    plant.powerComment = "ab";
    assert.throws(() => validateOrchestratorInput({ ...sample, plant }), /powerComment/);
  });

  it("accepte plant.owners optionnel (max 40)", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    plant.owners = "GAEC DE SAINTE BAUDIÈRE";
    const body = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body.plant.owners, "GAEC DE SAINTE BAUDIÈRE");
    plant.owners = "";
    const body2 = validateOrchestratorInput({ ...sample, plant });
    assert.equal(body2.plant.owners, undefined);
  });

  it("exige plant.authorization", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    delete plant.authorization;
    assert.throws(() => validateOrchestratorInput({ ...sample, plant }), /authorization/i);
  });

  it("si batteryInverter est présent, e4Form et t1Form sont obligatoires", () => {
    const plant = { ...(sample.plant as Record<string, unknown>) };
    const bi = { ...(plant.batteryInverter as Record<string, unknown>) };
    delete bi.e4Form;
    plant.batteryInverter = bi;
    assert.throws(() => validateOrchestratorInput({ ...sample, plant }), /e4Form|batteryInverter/i);

    const plant2 = { ...(sample.plant as Record<string, unknown>) };
    delete plant2.batteryInverter;
    const body = validateOrchestratorInput({ ...sample, plant: plant2 });
    assert.equal(body.plant.batteryInverter, undefined);
  });
});
