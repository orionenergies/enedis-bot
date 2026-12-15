import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DemandBodySchema } from "./types.js";

describe("DemandBodySchema", () => {
  it("accepte l'exemple demand.sample.json", () => {
    const raw = JSON.parse(
      readFileSync(new URL("../examples/demand.sample.json", import.meta.url), "utf8"),
    );
    const parsed = DemandBodySchema.parse(raw);
    assert.equal(parsed.instruction, "demand");
    assert.equal(parsed.plant.coordinates.length, 4);
  });

  it("conserve les champs Cloud Run additionnels (passthrough)", () => {
    const raw = JSON.parse(
      readFileSync(new URL("../examples/demand.sample.json", import.meta.url), "utf8"),
    );
    raw.cloudRun = { projectId: "orion-bots", token: "x" };
    const parsed = DemandBodySchema.parse(raw);
    assert.equal((parsed as { cloudRun?: { projectId: string } }).cloudRun?.projectId, "orion-bots");
  });

  it("rejette une instruction autre que demand", () => {
    assert.throws(() =>
      DemandBodySchema.parse({ instruction: "other", spv: {}, plant: {} }),
    );
  });
});
