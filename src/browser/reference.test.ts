import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  referenceEnedisForDemande,
  referenceEnedisFromRow,
  type SuiviRowSnapshot,
} from "./reference.js";

const headers = [
  "Date",
  "Nom du projet",
  "Référence Enedis",
  "Commune (Code postal)",
  "Code Insee",
  "Type",
  "Statut",
  "Actions",
];

describe("referenceEnedisFromRow", () => {
  it("lit la colonne Référence Enedis", () => {
    assert.equal(
      referenceEnedisFromRow(headers, [
        "22/12/2026 15:48",
        "CHEZ BOIGE C-D",
        "RAC-PCH-26-007152",
        "LESIGNAC-DURAND (16310)",
      ]),
      "RAC-PCH-26-007152",
    );
  });

  it("renvoie une chaîne vide si la référence n'est pas encore attribuée", () => {
    assert.equal(
      referenceEnedisFromRow(headers, ["22/12/2026 15:45", "LONGE-A", "", "VOUHE (17700)"]),
      "",
    );
  });
});

describe("referenceEnedisForDemande", () => {
  const rows: SuiviRowSnapshot[] = [
    {
      headers,
      cells: ["22/12/2026 15:48", "CHEZ BOIGE C-D", "RAC-PCH-26-007152"],
      hrefs: [
        "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/DisplayDemandeRaccordement?id=d11db67b-47a6-499f-8214-347755004fe1",
      ],
    },
    {
      headers,
      cells: ["22/12/2026 15:45", "LONGE-A", ""],
      hrefs: [
        "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/Raccordement?id=ba86338f-0144-49c0-b6a3-0d567b58671d",
      ],
    },
  ];

  it("retrouve la référence du dossier transmis", () => {
    assert.equal(
      referenceEnedisForDemande(rows, "d11db67b-47a6-499f-8214-347755004fe1"),
      "RAC-PCH-26-007152",
    );
  });

  it("renvoie une chaîne vide si le dossier n'a pas de référence", () => {
    assert.equal(referenceEnedisForDemande(rows, "ba86338f-0144-49c0-b6a3-0d567b58671d"), "");
    assert.equal(referenceEnedisForDemande(rows, "inconnu"), "");
  });
});
