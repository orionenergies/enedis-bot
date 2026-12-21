import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { affaireAddClicks } from "./construction.js";

describe("affaireAddClicks", () => {
  it("ajoute names-1 clics si une seule ligne (index 0)", () => {
    assert.equal(affaireAddClicks(0, 3), 2);
  });

  it("n'ajoute rien si le dernier index est déjà names-1", () => {
    assert.equal(affaireAddClicks(2, 3), 0);
  });

  it("n'ajoute rien si le brouillon a déjà trop de lignes", () => {
    assert.equal(affaireAddClicks(3, 3), 0);
  });

  it("ajoute toutes les lignes si aucun champ n'existe", () => {
    assert.equal(affaireAddClicks(-1, 2), 2);
  });
});
