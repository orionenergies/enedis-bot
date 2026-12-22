import { z } from "zod";

const nonEmptyString = z.string().min(1);
const urlString = z.string().url();

/** SIRET : 14 chiffres. Une virgule finale (export Make) est retirée. */
const siretString = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  return value.trim().replace(/,+$/g, "");
}, z.string().regex(/^\d{14}$/, "14 chiffres attendus"));

/** URL absente ou chaîne vide : pas de pièce jointe. */
const optionalUrl = z.preprocess((value) => {
  if (value == null) return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}, z.string().url().optional());

const PROJECT_TYPES = {
  construction: "Construction",
  renovation: "Rénovation",
  batterie: "Batterie",
} as const;

export const ProjectTypeSchema = z.string().trim().transform((value, ctx) => {
  const key = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const canonical = PROJECT_TYPES[key as keyof typeof PROJECT_TYPES];
  if (!canonical) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Valeurs acceptées : Construction, Rénovation, Batterie",
    });
    return z.NEVER;
  }
  return canonical;
});

export const InverterSchema = z.object({
  model: nonEmptyString,
  maxPower: z.number(),
  number: z.number().positive(),
  manual: urlString,
  power: z.number(),
  current: z.number(),
  voltage: z.number(),
  xImpedance: z.number(),
  rImpedance: z.number(),
});

/**
 * Un point extrémal : latitude DMS (xx/yy/zz/direction) + longitude DMS.
 * Le formulaire Enedis exige 4 points × (lat + lon) = 32 champs ;
 * lon* complète le schéma d'origine (4 attributs lat seuls).
 */
export const CoordinateSchema = z.object({
  xx: z.number().int(),
  yy: z.number().int(),
  zz: z.number(),
  direction: nonEmptyString,
  lonXx: z.number().int(),
  lonYy: z.number().int(),
  lonZz: z.number(),
  lonDirection: nonEmptyString,
});

/** Onduleur batterie : tous les champs onduleur + formulaires E4 / T1. */
export const BatteryInverterSchema = InverterSchema.extend({
  e4Form: urlString,
  t1Form: urlString,
});

export const OtherPlantSchema = z.object({
  names: z.array(nonEmptyString).min(1),
  power: z.number().int(),
});

export const SpvSchema = z.object({
  spvName: nonEmptyString,
  spvNumber: siretString,
  spvKbis: urlString,
  spvMandate: urlString,
});

export const PlantSchema = z.object({
  projectType: ProjectTypeSchema,
  name: nonEmptyString,
  address: nonEmptyString,
  gps: nonEmptyString,
  companyNumber: siretString,
  invertersPower: z.number().int(),
  maxInvertingPower: z.number().int(),
  energy: z.number(),
  power: z.number(),
  powerLimitingDocument: optionalUrl,
  offerDocument: urlString,
  invertersNumber: z.number().int(),
  /** Référence de l'offre → NumeroLaureatAos. */
  offerReference: nonEmptyString,
  electricScheme: urlString,
  serviceDate: nonEmptyString,
  inverters: z.array(InverterSchema).min(1),
  coordinates: z.array(CoordinateSchema).length(4),
  /** Optionnel ; s'il est présent, tous ses attributs (dont e4Form / t1Form) sont requis. */
  batteryInverter: BatteryInverterSchema.optional(),
  situationMap: urlString,
  map: urlString,
  /** Autorisation d'urbanisme → Documents administratifs. */
  authorization: urlString,
  /** Titre de propriété / autre → Autres documents (optionnel). */
  ownershipDocument: optionalUrl,
  /** Propriétaire(s) du bâtiment → champ Coordonnées `batimentProprietaire` (optionnel). */
  owners: z.preprocess((value) => {
    if (value == null) return undefined;
    if (typeof value === "string" && value.trim() === "") return undefined;
    return value;
  }, z.string().min(1).max(40).optional()),
  /** Commentaire Production → `InformationsComplementairesProd` (optionnel, 3 à 1000 car.). */
  powerComment: z.preprocess((value) => {
    if (value == null) return undefined;
    if (typeof value === "string" && value.trim() === "") return undefined;
    return typeof value === "string" ? value.trim() : value;
  }, z.string().min(3).max(1000).optional()),
});

export const DemandBodySchema = z
  .object({
    instruction: z.literal("demand"),
    /** Smoke UI : atteint le bouton Valider sans cliquer. */
    stopBeforeValidate: z.preprocess((value) => {
      if (value === undefined || value === null || value === "") return false;
      if (typeof value === "boolean") return value;
      if (typeof value === "number") return value === 1;
      if (typeof value === "string") {
        const v = value.trim().toLowerCase();
        if (v === "true" || v === "1" || v === "yes") return true;
        if (v === "false" || v === "0" || v === "no") return false;
      }
      return value;
    }, z.boolean()).optional().default(false),
    spv: SpvSchema,
    plant: PlantSchema,
    otherPlant: OtherPlantSchema.optional(),
  })
  .passthrough();

export type DemandBody = z.infer<typeof DemandBodySchema>;
export type Inverter = z.infer<typeof InverterSchema>;
export type Coordinate = z.infer<typeof CoordinateSchema>;
export type BatteryInverter = z.infer<typeof BatteryInverterSchema>;
export type OtherPlant = z.infer<typeof OtherPlantSchema>;

/** Coordonnée DMS étendue pour un point (lat ou lon). */
export type DmsPart = {
  degrees: number;
  minutes: number;
  /** Format XX.XX attendu par Enedis */
  seconds: string;
  direction: string;
};

export type ParsedAddress = {
  street: string;
  postalCode: string;
  city: string;
};

export type ParsedGps = {
  latitude: number;
  longitude: number;
};
