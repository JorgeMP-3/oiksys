// A copy of the full-module template in a temporary directory, for the tests that run the whole check on it.
// Each of those tests installs, tests and builds a module, so each one has its own file and they run at once.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preparar } from "../bin/preparar.mjs";

export const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function clientFixture(t) {
  const tool = mkdtempSync(path.join(tmpdir(), 'devkit-review-'));
  t.after(() => rmSync(tool, { recursive: true, force: true }));
  cpSync(path.join(DEVKIT, 'plantillas/modulo-completo'), tool, { recursive: true });
  preparar(tool);
  return tool;
}
export const dummyServerTests = (tool) => writeFileSync(path.join(tool, 'servidor/index.test.mjs'), "import { test } from 'node:test'; test('isolation and retention', () => {});\n");
export const removeClientCheck = (source) => source.replace("const clientOwner = scope === 'cliente' || clientId !== null ? await clientScope({ meUrl, token: req.headers['x-oiksys-identity'], claims, clientId }) : null;", 'const clientOwner = null;');
