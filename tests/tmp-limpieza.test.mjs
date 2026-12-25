// The tests leave nothing in /tmp: whoever runs them shares its space with others.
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

test("no test creates folders in tmpdir() without tempDir(t, prefix), which removes them in its own after", async () => {
  const offenders = [];
  for (const file of await files("tests")) if (file !== "tests/tmp-limpieza.test.mjs")
    if (/\btmpdir\(\)/.test(await readFile(join(root, file), "utf8"))) offenders.push(file);
  assert.deepEqual(offenders, []);
});

test("pnpm test:portal runs with the guard that fails if something is left in the TMPDIR of the run", async () => {
  const { scripts } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.match(scripts["test:portal"], /--test-global-setup=test-support\/tmp\.mjs/);
});
