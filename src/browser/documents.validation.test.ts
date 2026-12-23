import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  absoluteDemandePdfUrl,
  isTransientNavigationError,
  isTransmissionComplete,
  summarizeEnedisValidation,
} from "./documents.js";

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

  it("n'est ok après transmission que si la synthèse est atteinte", () => {
    const pending = summarizeEnedisValidation({
      submitted: true,
      steps: [],
      messages: [],
      validateStillVisible: false,
      reachedSynthese: false,
    });
    assert.equal(pending.ok, false);
    const done = summarizeEnedisValidation({
      submitted: true,
      steps: [],
      messages: [],
      validateStillVisible: false,
      reachedSynthese: true,
    });
    assert.equal(done.ok, true);
    assert.equal(done.reachedSynthese, true);
  });

  it("reconnaît l'écran de prise en compte après Transmettre", () => {
    assert.equal(
      isTransmissionComplete({
        url: "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/DemandePriseEnCompte",
        text: "Demande de raccordement prise en compte Vous allez recevoir un e-mail de confirmation",
        transmitStillVisible: false,
      }),
      true,
    );
    assert.equal(
      isTransmissionComplete({
        url: "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/Raccordement?id=d11db67b-47a6-499f-8214-347755004fe1",
        text: "Enedis vous remercie pour la saisie de votre demande Transmettre ma demande",
        transmitStillVisible: true,
      }),
      false,
    );
  });

  it("reconnaît la prise en compte même si seul l'URL est déjà à jour", () => {
    assert.equal(
      isTransmissionComplete({
        url: "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/DemandePriseEnCompte",
        text: "",
        transmitStillVisible: false,
      }),
      true,
    );
  });

  it("ignore l'erreur Playwright levée pendant le changement de page", () => {
    assert.equal(
      isTransientNavigationError(
        new Error(
          "page.evaluate: Execution context was destroyed, most likely because of a navigation",
        ),
      ),
      true,
    );
    assert.equal(isTransientNavigationError(new Error("Timeout 30000ms exceeded")), false);
  });

  it("rend absolu le href du PDF de demande", () => {
    assert.equal(
      absoluteDemandePdfUrl(
        "/DemandeRaccordement/GetDemandePdfFile?demandeId=d11db67b-47a6-499f-8214-347755004fe1",
        "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/Raccordement?id=d11db67b-47a6-499f-8214-347755004fe1",
      ),
      "https://www.raccordement-entreprise-enedis.fr/DemandeRaccordement/GetDemandePdfFile?demandeId=d11db67b-47a6-499f-8214-347755004fe1",
    );
  });
});
