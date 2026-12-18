import { config, getCredentials } from "./config.js";
import { logStep } from "./browser/helpers.js";
import { runDemand } from "./browser/runDemand.js";
import { validateOrchestratorInput } from "./validate.js";

/**
 * Une requête HTTP = une instruction.
 * `demand` dépose une demande de raccordement Enedis.
 */
export async function runOrchestrator(input: unknown) {
  const body = validateOrchestratorInput(input);
  const credentials = getCredentials();
  logStep(
    `instruction=${body.instruction} spv=${body.spv.spvName} plant=${body.plant.name}` +
      (body.stopBeforeValidate ? " stopBeforeValidate=true" : ""),
  );
  return runDemand(body, config, credentials);
}
