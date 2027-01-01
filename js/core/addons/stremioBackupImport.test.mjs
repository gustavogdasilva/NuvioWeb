import assert from "node:assert/strict";
import test from "node:test";
import { parseStremioAddonBackup } from "./stremioBackupImport.js";

const canonical = (url) => url.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "");

test("parses standard Stremio backup array preserving order and manifest names", () => {
  const backup = JSON.stringify([
    {
      transportUrl: "https://example-1.invalid/pt/manifest.json",
      manifest: { id: "a", name: "Cinemeta BR" },
      flags: { official: false }
    },
    {
      transportUrl: "stremio://example-2.invalid/sub/manifest.json",
      manifest: { id: "b", name: "SubMaker" }
    },
    {
      transportUrl: "https://example-1.invalid/pt/manifest.json",
      manifest: { id: "a-dup", name: "Duplicate" }
    }
  ]);

  const result = parseStremioAddonBackup(backup, canonical);
  assert.deepEqual(result, [
    { url: "https://example-1.invalid/pt", name: "Cinemeta BR", enabled: true },
    { url: "https://example-2.invalid/sub", name: "SubMaker", enabled: true }
  ]);
});

test("parses object wrapper with addons array and rejects invalid payloads", () => {
  const wrapped = {
    addons: [{ url: "https://example-3.invalid/manifest.json", name: "Custom" }]
  };
  assert.deepEqual(parseStremioAddonBackup(wrapped, canonical), [
    { url: "https://example-3.invalid", name: "Custom", enabled: true }
  ]);
  assert.throws(() => parseStremioAddonBackup("{}"), /Formato de backup inválido/);
  assert.throws(() => parseStremioAddonBackup("[]"), /Nenhum addon com URL válida/);
});
