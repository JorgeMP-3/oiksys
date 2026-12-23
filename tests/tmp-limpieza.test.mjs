// Los tests no dejan restos en /tmp: la cuota del usuario es compartida y se llenó con carpetas de tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;

async function files(dir) {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true, recursive: true }))
    if (entry.isFile() && /\.(mjs|js)$/.test(entry.name)) out.push(join(entry.parentPath, entry.name).slice(root.length));
  return out;
}

test("ningún test crea carpetas en tmpdir() sin tempDir(t, prefijo), que las borra en su propio after", async () => {
  const offenders = [];
  for (const file of [...await files("test"), ...await files("tests")]) if (file !== "tests/tmp-limpieza.test.mjs")
    if (/\btmpdir\(\)/.test(await readFile(join(root, file), "utf8"))) offenders.push(file);
  assert.deepEqual(offenders, []);
});

test("npm test corre con la guarda que falla si queda algo en el TMPDIR de la ejecución", async () => {
  const { scripts } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.match(scripts.test, /--test-global-setup=test-support\/tmp\.mjs/);
});
