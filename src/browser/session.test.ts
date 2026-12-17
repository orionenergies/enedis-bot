import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { loadStorageStatePath, saveSession } from "./session.js";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "enedis-session-"));
  tmpDirs.push(dir);
  return path.join(dir, name);
}

describe("loadStorageStatePath", () => {
  it("retourne undefined si le fichier est absent", () => {
    assert.equal(loadStorageStatePath(tmpFile("absent.json")), undefined);
  });

  it("retourne undefined si le JSON est invalide", () => {
    const file = tmpFile("bad.json");
    fs.writeFileSync(file, "not-json");
    assert.equal(loadStorageStatePath(file), undefined);
  });

  it("retourne le chemin si le storageState est un objet JSON", () => {
    const file = tmpFile("ok.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ cookies: [], origins: [] }),
    );
    assert.equal(loadStorageStatePath(file), file);
  });
});

describe("saveSession", () => {
  it("crée le dossier parent et écrit le storageState", async () => {
    const file = tmpFile(path.join("nested", "session.json"));
    const fakeContext = {
      storageState: async ({ path: dest }: { path: string }) => {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(
          dest,
          JSON.stringify({ cookies: [{ name: "sid", value: "abc" }], origins: [] }),
        );
      },
    };
    await saveSession(fakeContext as never, file);
    assert.equal(fs.existsSync(file), true);
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as {
      cookies: Array<{ name: string }>;
    };
    assert.equal(parsed.cookies[0]?.name, "sid");
  });

  it("écrase un fichier de session existant", async () => {
    const file = tmpFile("overwrite.json");
    fs.writeFileSync(file, JSON.stringify({ cookies: [{ name: "old" }], origins: [] }));
    const fakeContext = {
      storageState: async ({ path: dest }: { path: string }) => {
        fs.writeFileSync(
          dest,
          JSON.stringify({ cookies: [{ name: "new" }], origins: [] }),
        );
      },
    };
    await saveSession(fakeContext as never, file);
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as {
      cookies: Array<{ name: string }>;
    };
    assert.equal(parsed.cookies[0]?.name, "new");
  });
});
