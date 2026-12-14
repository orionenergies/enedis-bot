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
});
