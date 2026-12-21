import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftIdFromHref } from "./duplicate.js";

describe("draftIdFromHref", () => {
  it("lit l'id d'un lien Continuer", () => {
    assert.equal(
      draftIdFromHref(
        "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/Raccordement?id=5a6f65f5-d0ac-4365-a43d-bfba00acd26c",
      ),
      "5a6f65f5-d0ac-4365-a43d-bfba00acd26c",
    );
  });

  it("accepte un href relatif", () => {
    assert.equal(draftIdFromHref("/DemandeRaccordement/Raccordement?id=abc"), "abc");
  });

  it("retourne null sans id", () => {
    assert.equal(draftIdFromHref("#"), null);
    assert.equal(draftIdFromHref(""), null);
    assert.equal(draftIdFromHref(null), null);
  });
});
