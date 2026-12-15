import type { DmsPart, ParsedAddress, ParsedGps } from "./types.js";

export type DmsInput = {
  xx: number;
  yy: number;
  zz: number;
  direction: string;
};

/**
 * Parse "rue, code postal commune" → rue + commune (+ code postal).
 * Exemple : "12 rue de la Paix, 75002 Paris"
 */
export function parseAddress(address: string): ParsedAddress {
  const trimmed = address.trim();
  const comma = trimmed.indexOf(",");
  if (comma < 0) {
    throw new Error(
      `Adresse invalide (attendu "rue, code postal commune") : ${address}`,
    );
  }

  const street = trimmed.slice(0, comma).trim();
  const remainder = trimmed.slice(comma + 1).trim();
  const match = remainder.match(/^(\d{5})\s+(.+)$/);
  if (!street || !match) {
    throw new Error(
      `Adresse invalide (attendu "rue, code postal commune") : ${address}`,
    );
  }

  return {
    street,
    postalCode: match[1],
    city: match[2].trim(),
  };
}

/**
 * Parse "latitude, longitude" (décimal).
 */
export function parseGps(gps: string): ParsedGps {
  const parts = gps.split(",").map((p) => p.trim());
  if (parts.length !== 2) {
    throw new Error(`GPS invalide (attendu "latitude, longitude") : ${gps}`);
  }
  const latitude = Number(parts[0]);
  const longitude = Number(parts[1]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error(`GPS invalide (nombres attendus) : ${gps}`);
  }
  return { latitude, longitude };
}

/**
 * Formate les secondes au pattern Enedis XX.XX (2 décimales, 2 chiffres avant).
 */
export function formatSeconds(zz: number): string {
  const value = Math.abs(zz);
  const formatted = value.toFixed(2);
  const [intPart, decPart] = formatted.split(".");
  return `${intPart.padStart(2, "0")}.${decPart}`;
}

/** Convertit { xx, yy, zz, direction } en DmsPart (lat ou lon). */
export function coordinateToDms(coord: DmsInput): DmsPart {
  return {
    degrees: coord.xx,
    minutes: coord.yy,
    seconds: formatSeconds(coord.zz),
    direction: coord.direction.trim().toUpperCase(),
  };
}
