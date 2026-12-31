// A copy of the full-module template in a temporary directory, for the tests that run the whole check on it.
// Each of those tests installs, tests and builds a module, so each one has its own file and they run at once.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepare } from "../bin/prepare.mjs";

export const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function clientFixture(t, scope) {
  const tool = mkdtempSync(path.join(tmpdir(), 'devkit-review-'));
  t.after(() => rmSync(tool, { recursive: true, force: true }));
  cpSync(path.join(DEVKIT, 'templates/full-module'), tool, { recursive: true });
  if (scope === 'cliente') cpSync(path.join(DEVKIT, 'screens/clients'), path.join(tool, 'src'), { recursive: true }); // as `crear --alcance cliente`
  prepare(tool);
  return tool;
}
export const dummyServerTests = (tool) => writeFileSync(path.join(tool, 'server/index.test.mjs'), "import { test } from 'node:test'; import assert from 'node:assert/strict'; test('isolation and retention', () => { assert.ok(true); });\n");
export const removeClientCheck = (source) => source.replace("const clientOwner = scope === 'cliente' || clientId !== null ? await clientScope({ meUrl, token: req.headers['x-oiksys-identity'], claims, clientId }) : null;", 'const clientOwner = null;');
