import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeEnedisValidation } from "./documents.js";

describe("summarizeEnedisValidation", () => {
  it("est ok avant Valider si aucune étape invalid", () => {
    const result = summarizeEnedisValidation({
      submitted: false,
      steps: [
        { name: "Documents", ok: true },
        { name: "Échéance", ok: true },
      ],
      messages: [],
      validateStillVisible: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.reachedSynthese, false);
  });

  it("signale Documents invalid", () => {
    const result = summarizeEnedisValidation({
      submitted: false,
      steps: [{ name: "Documents", ok: false }],
      messages: [],
      validateStillVisible: true,
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.invalidSteps, ["Documents"]);
  });
});
