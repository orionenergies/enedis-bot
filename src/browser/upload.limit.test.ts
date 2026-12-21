import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ENEDIS_MAX_UPLOAD_BYTES } from "./helpers.js";

describe("ENEDIS_MAX_UPLOAD_BYTES", () => {
  it("correspond à la limite Enedis de 7 Mo", () => {
    assert.equal(ENEDIS_MAX_UPLOAD_BYTES, 7 * 1024 * 1024);
  });

  it("un PDF d'autorisation de 9,2 Mo dépasse la limite et doit être compressé", () => {
    assert.equal(9_238_769 > ENEDIS_MAX_UPLOAD_BYTES, true);
  });
});
