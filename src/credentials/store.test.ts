import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { decryptCredentials, encryptCredentials } from "./store.js";

describe("credentials", () => {
  it("chiffre puis déchiffre username et password", () => {
    process.env.CREDENTIALS_KEY = crypto.randomBytes(32).toString("hex");
    const payload = encryptCredentials({
      username: "bot@example.com",
      password: "secret-enedis",
    });
    const decoded = decryptCredentials(payload);
    assert.equal(decoded.username, "bot@example.com");
    assert.equal(decoded.password, "secret-enedis");
    assert.equal(payload.includes("secret-enedis"), false);
  });

  it("refuse une clé trop courte", () => {
    process.env.CREDENTIALS_KEY = "abcd";
    assert.throws(() => encryptCredentials({ username: "a", password: "b" }), /CREDENTIALS_KEY/);
  });
});
