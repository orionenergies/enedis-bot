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
  const hints = [
    ...new Set(
      error.issues
        .map((issue) => issue.message)
        .filter(
          (message) =>
            message.startsWith("Valeurs acceptées") || message === "14 chiffres attendus",
        ),
    ),
  ];
  const hint = hints.length ? ` (${hints.join(" ; ")})` : "";
  return `${label} : ${fields.join(", ")}${hint}`;
}

function asNumber(value: unknown): unknown {
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return value;
}

/** Make envoie lat/lon imbriqués ; le formulaire attend xx/yy/zz et lonXx/… */
function normalizeCoordinate(point: unknown): unknown {
  if (!point || typeof point !== "object" || Array.isArray(point)) return point;
  const raw = point as Record<string, unknown>;
  if ("xx" in raw || !raw.lat || !raw.lon) return raw;
  if (typeof raw.lat !== "object" || typeof raw.lon !== "object") return raw;
  const lat = raw.lat as Record<string, unknown>;
  const lon = raw.lon as Record<string, unknown>;
  return {
    xx: lat.deg,
    yy: lat.min,
    zz: asNumber(lat.sec),
    direction: lat.dir,
    lonXx: lon.deg,
    lonYy: lon.min,
    lonZz: asNumber(lon.sec),
    lonDirection: lon.dir,
  };
}

function splitNames(names: unknown): unknown {
  if (typeof names !== "string") return names;
  return names
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * `otherPlants` (Make) ou `otherPlant`, names en tableau ou en chaîne séparée par des virgules.
 * Le formulaire Construction a un champ NumeroAffaire par nom : le tableau est la forme interne.
 */
function normalizePayload(raw: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...raw };
  if (next.plant && typeof next.plant === "object" && !Array.isArray(next.plant)) {
    const plant = { ...(next.plant as Record<string, unknown>) };
    if (Array.isArray(plant.coordinates)) {
      plant.coordinates = plant.coordinates.map(normalizeCoordinate);
    }
    // Anciens noms Make « convert* » → « invert* »
    const renames: Array<[string, string]> = [
      ["convertersPower", "invertersPower"],
      ["maxConvertingPower", "maxInvertingPower"],
      ["convertersNumber", "invertersNumber"],
      ["offerNumber", "offerReference"],
      ["offerName", "offerReference"],
    ];
    for (const [from, to] of renames) {
      if (plant[to] == null && plant[from] != null) plant[to] = plant[from];
      delete plant[from];
    }
    next.plant = plant;
  }
  const source = next.otherPlants ?? next.otherPlant;
  delete next.otherPlants;
  if (source == null) {
    delete next.otherPlant;
    return next;
  }
  if (typeof source === "object" && !Array.isArray(source)) {
    const obj = source as Record<string, unknown>;
    next.otherPlant = { ...obj, names: splitNames(obj.names) };
  }
  return next;
}

/**
 * Validation d'entrée avant tout lancement navigateur.
 * Une requête = un body { instruction, ...arguments }.
 */
export function validateOrchestratorInput(input: unknown): DemandBody {
  if (input == null || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Body JSON invalide : objet attendu");
  }

  const raw = normalizePayload(input as Record<string, unknown>);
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
  assertSameSiren(parsed.data.spv.spvNumber, parsed.data.plant.companyNumber);
  assertSingleDocumentLinks(parsed.data);
  return parsed.data;
}

/** Les 9 premiers chiffres (SIREN) de la SPV et de la centrale doivent être identiques. */
function assertSameSiren(spvNumber: string, companyNumber: string): void {
  const spvSiren = spvNumber.slice(0, 9);
  const plantSiren = companyNumber.slice(0, 9);
  if (spvSiren !== plantSiren) {
    throw new ValidationError(
      `SIREN différent : spv.spvNumber commence par ${spvSiren}, plant.companyNumber par ${plantSiren}`,
    );
  }
}

/** Compte les préfixes http(s):// — un champ document = un seul lien. */
function countHttpUrls(value: string): number {
  return (value.match(/https?:\/\//gi) ?? []).length;
}

function assertOneLink(field: string, value: string | undefined): void {
  if (value == null || value.trim() === "") return;
  const n = countHttpUrls(value);
  if (n > 1) {
    throw new ValidationError(
      `Plusieurs liens dans ${field} (${n}) : un seul URL attendu par type de document`,
    );
  }
}

/** Chaque type de pièce jointe / manuel ne doit contenir qu'un seul URL. */
function assertSingleDocumentLinks(body: DemandBody): void {
  assertOneLink("spv.spvKbis", body.spv.spvKbis);
  assertOneLink("spv.spvMandate", body.spv.spvMandate);
  assertOneLink("plant.powerLimitingDocument", body.plant.powerLimitingDocument);
  assertOneLink("plant.offerDocument", body.plant.offerDocument);
  assertOneLink("plant.electricScheme", body.plant.electricScheme);
  assertOneLink("plant.situationMap", body.plant.situationMap);
  assertOneLink("plant.map", body.plant.map);
  assertOneLink("plant.authorization", body.plant.authorization);
  assertOneLink("plant.ownershipDocument", body.plant.ownershipDocument);
  body.plant.inverters.forEach((inv, i) => {
    assertOneLink(`plant.inverters[${i}].manual`, inv.manual);
  });
  if (body.plant.batteryInverter) {
    assertOneLink("plant.batteryInverter.manual", body.plant.batteryInverter.manual);
    assertOneLink("plant.batteryInverter.e4Form", body.plant.batteryInverter.e4Form);
    assertOneLink("plant.batteryInverter.t1Form", body.plant.batteryInverter.t1Form);
  }
}
