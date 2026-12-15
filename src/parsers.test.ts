import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coordinateToDms,
  formatSeconds,
  parseAddress,
  parseGps,
} from "./parsers.js";

describe("parseAddress", () => {
  it("extrait rue et commune", () => {
    const parsed = parseAddress("12 rue de la Paix, 75002 Paris");
    assert.equal(parsed.street, "12 rue de la Paix");
    assert.equal(parsed.postalCode, "75002");
    assert.equal(parsed.city, "Paris");
  });

  it("rejette un format incorrect", () => {
    assert.throws(() => parseAddress("sans virgule"));
  });
});

describe("parseGps", () => {
  it("extrait lat/lon", () => {
    const parsed = parseGps("48.8566, 2.3522");
    assert.equal(parsed.latitude, 48.8566);
    assert.equal(parsed.longitude, 2.3522);
  });
});

describe("formatSeconds / coordinateToDms", () => {
  it("pad les secondes", () => {
    assert.equal(formatSeconds(8.4), "08.40");
    assert.equal(formatSeconds(12), "12.00");
  });

  it("mappe xx/yy/zz/direction", () => {
    const dms = coordinateToDms({ xx: 48, yy: 51, zz: 8.4, direction: "n" });
    assert.deepEqual(dms, {
      degrees: 48,
      minutes: 51,
      seconds: "08.40",
      direction: "N",
    });
  });
});
