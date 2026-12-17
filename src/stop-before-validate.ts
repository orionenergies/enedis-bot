/** Valeurs acceptées pour activer le stop avant Valider. */
export function isTruthyFlag(value: string | undefined | null): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes" || v === "on";
}

/**
 * Stop avant clic « Valider » :
 * - header HTTP `x-stop-before-validate` (Make / Cloud Run, par requête)
 * - sinon env `STOP_BEFORE_VALIDATE` (CLI / smoke local)
 */
export function resolveStopBeforeValidate(headerValue?: string | null): boolean {
  if (headerValue !== undefined && headerValue !== null && String(headerValue).trim() !== "") {
    return isTruthyFlag(String(headerValue));
  }
  return isTruthyFlag(process.env.STOP_BEFORE_VALIDATE);
}

export const STOP_BEFORE_VALIDATE_HEADER = "x-stop-before-validate";
