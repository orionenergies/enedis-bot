import { ZodError } from "zod";
import { ValidationError } from "./errors/bot-error.js";
import { DemandBodySchema, type DemandBody } from "./types.js";

/** Instructions HTTP acceptées (après trim / lower). */
export const VALID_INSTRUCTIONS = ["demand"] as const;

function formatZod(error: ZodError): string {
  const fields = [
    ...new Set(error.issues.map((issue) => issue.path.join(".") || "body")),
  ];
  const label =
    fields.length === 1
      ? "Paramètre requis manquant ou invalide"
      : "Paramètres requis manquants ou invalides";
  return `${label} : ${fields.join(", ")}`;
}

/**
 * Validation d'entrée avant tout lancement navigateur.
 * Une requête = un body { instruction, ...arguments }.
 */
export function validateOrchestratorInput(input: unknown): DemandBody {
  if (input == null || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Body JSON invalide : objet attendu");
  }

  const raw = input as Record<string, unknown>;
  const instruction = String(raw.instruction ?? "").trim().toLowerCase();
  if (!instruction) {
    throw new ValidationError("Paramètre requis manquant : instruction");
  }
  if (!VALID_INSTRUCTIONS.includes(instruction as (typeof VALID_INSTRUCTIONS)[number])) {
    throw new ValidationError(
      `Instruction inconnue : « ${instruction} ». Attendues : ${VALID_INSTRUCTIONS.join(", ")}`,
    );
  }

  const parsed = DemandBodySchema.safeParse({ ...raw, instruction });
  if (!parsed.success) {
    throw new ValidationError(formatZod(parsed.error));
  }
  return parsed.data;
}
