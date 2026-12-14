import { z } from "zod";

const nonEmptyString = z.string().min(1);
const urlString = z.string().url();

export const InverterSchema = z.object({
  model: nonEmptyString,
  maxPower: z.number(),
  number: z.number().positive(),
  manual: urlString,
  nominalPower: z.number(),
  current: z.number(),
});

/**
 * Point extrémal WGS84 DMS.
 * Brief d'origine : { xx, yy, zz, direction } × 4 (= 16 valeurs lat).
 * Le formulaire a aussi 16 champs longitude → lon* obligatoires.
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

export const BatteryInverterSchema = z.object({
  model: nonEmptyString,
  maxPower: z.number(),
  number: z.number().positive(),
  manual: urlString,
  nominalPower: z.number(),
  current: z.number(),
});

export const OtherPlantSchema = z.object({
  names: z.array(nonEmptyString).min(1),
  power: z.number().int(),
});

export const SpvSchema = z.object({
  spvName: nonEmptyString,
  spvNumber: nonEmptyString.min(14).max(14),
  spvKbis: urlString,
  spvMandate: urlString,
});

export const PlantSchema = z.object({
  projectType: nonEmptyString,
  name: nonEmptyString,
  address: nonEmptyString,
  gps: nonEmptyString,
  companyNumber: nonEmptyString.min(14).max(14),
  convertersPower: z.number().int(),
  maxConvertingPower: z.number().int(),
  energy: z.number(),
  power: z.number(),
  powerLimitingDocument: urlString,
  offerDocument: urlString,
  convertersNumber: z.number().int(),
  offerName: nonEmptyString,
  electricScheme: urlString,
  serviceDate: nonEmptyString,
  inverters: z.array(InverterSchema).min(1),
  coordinates: z.array(CoordinateSchema).length(4),
  batteryInverter: BatteryInverterSchema.optional(),
  situationMap: urlString,
  map: urlString,
  ownershipDocument: urlString,
});

/**
 * Body Make. Champs additionnels (ex. identifiants Cloud Run) autorisés
 * via passthrough — traités hors de ce schéma par la couche Cloud Run.
 */
export const DemandBodySchema = z
  .object({
    instruction: z.literal("demand"),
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

export type DmsPart = {
  degrees: number;
  minutes: number;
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
