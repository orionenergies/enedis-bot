import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  draftIdFromHref,
  newestBrouillon,
  oldestBrouillon,
  type DossierRow,
} from "./duplicate.js";

const rows: DossierRow[] = [
  { id: "copie", date: "21/12/2026 20:02", name: "Brouillon AO Hybride (ne pas toucher)" },
  { id: "modele", date: "21/12/2026 18:33", name: "Brouillon AO Hybride (ne pas toucher)" },
];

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

describe("choix du brouillon", () => {
  it("duplique le dernier de la liste, le plus vieux", () => {
    assert.equal(oldestBrouillon(rows)?.id, "modele");
  });

  it("ouvre le premier de la liste, le plus récent", () => {
    assert.equal(newestBrouillon(rows)?.id, "copie");
  });

  it("ignore une ligne dont le nom n'est plus un brouillon", () => {
    const mixed: DossierRow[] = [
      { id: "rempli", date: "21/12/2026 20:04", name: "IMPASSE DE LA RIVIÈRE-C" },
      ...rows,
    ];
    assert.equal(oldestBrouillon(mixed)?.id, "modele");
    assert.equal(newestBrouillon(mixed)?.id, "copie");
  });

  it("avec un seul brouillon, source et copie désignent la même ligne avant duplication", () => {
    const only = [rows[1]];
    assert.equal(oldestBrouillon(only)?.id, "modele");
    assert.equal(newestBrouillon(only)?.id, "modele");
  });
});
