import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  isTruthyFlag,
  resolveStopBeforeValidate,
} from "./stop-before-validate.js";

const prev = process.env.STOP_BEFORE_VALIDATE;

afterEach(() => {
  if (prev === undefined) delete process.env.STOP_BEFORE_VALIDATE;
  else process.env.STOP_BEFORE_VALIDATE = prev;
});

describe("isTruthyFlag", () => {
  it("accepte true/1/yes/on (casse ignorée)", () => {
    for (const v of ["true", "TRUE", "1", "yes", "on", " Yes "]) {
      assert.equal(isTruthyFlag(v), true, v);
    }
  });

  it("refuse le reste", () => {
    for (const v of ["", "false", "0", "no", undefined, null]) {
      assert.equal(isTruthyFlag(v), false, String(v));
    }
  });
});

describe("resolveStopBeforeValidate", () => {
  it("priorise le header sur l'env", () => {
    process.env.STOP_BEFORE_VALIDATE = "true";
    assert.equal(resolveStopBeforeValidate("false"), false);
    assert.equal(resolveStopBeforeValidate("true"), true);
  });

  it("retombe sur l'env si header absent", () => {
    process.env.STOP_BEFORE_VALIDATE = "true";
    assert.equal(resolveStopBeforeValidate(undefined), true);
    assert.equal(resolveStopBeforeValidate(null), true);
    assert.equal(resolveStopBeforeValidate(""), true);
  });

  it("est false si ni header ni env", () => {
    delete process.env.STOP_BEFORE_VALIDATE;
    assert.equal(resolveStopBeforeValidate(undefined), false);
  });
});
