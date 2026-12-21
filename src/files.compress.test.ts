import assert from "node:assert/strict";
import { mkdtemp, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { compressPdfUnderLimit } from "./files.js";

describe("compressPdfUnderLimit", () => {
  it("laisse un fichier déjà sous la limite", async () => {
    const dir = await mkdtemp(join(tmpdir(), "enedis-compress-"));
    const path = join(dir, "small.pdf");
    await writeFile(path, "%PDF-1.4\n%small\n");
    const out = await compressPdfUnderLimit(path, 7 * 1024 * 1024);
    assert.equal(out, path);
    assert.ok((await stat(out)).size < 100);
  });
});
