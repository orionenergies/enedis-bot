import { config, getCredentials } from "./config.js";
import { runDemand } from "./browser/runDemand.js";
import { resolveStopBeforeValidate } from "./stop-before-validate.js";
import { validateOrchestratorInput } from "./validate.js";

export type OrchestratorOptions = {
  /** Atteint le bouton Valider sans cliquer (header ou env). */
  stopBeforeValidate?: boolean;
};

/**
 * Une requête HTTP = une instruction.
 * `demand` dépose une demande de raccordement Enedis.
 */
export async function runOrchestrator(
  input: unknown,
  opts: OrchestratorOptions = {},
) {
  const body = validateOrchestratorInput(input);
  const credentials = getCredentials();
  const stopBeforeValidate =
    opts.stopBeforeValidate ?? resolveStopBeforeValidate();
  console.error(
    `[enedis] instruction=${body.instruction} spv=${body.spv.spvName} plant=${body.plant.name}` +
      (stopBeforeValidate ? " stopBeforeValidate=true" : ""),
  );
  return runDemand(body, config, credentials, { stopBeforeValidate });
}
