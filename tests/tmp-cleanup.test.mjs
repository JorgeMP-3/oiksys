// The tests leave nothing in /tmp: whoever runs them shares its space with others.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tempDir } from "../test-support/tmp.mjs";

const root = new URL("../", import.meta.url).pathname;

async function files(dir) {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true, recursive: true }))
    if (entry.isFile() && /\.(mjs|js)$/.test(entry.name)) out.push(join(entry.parentPath, entry.name).slice(root.length));
  return out;
}

test("no test creates folders in tmpdir() without tempDir(t, prefix), which removes them in its own after", async () => {
  const offenders = [];
  for (const file of await files("tests")) if (file !== "tests/tmp-cleanup.test.mjs")
    if (/\btmpdir\(\)/.test(await readFile(join(root, file), "utf8"))) offenders.push(file);
  assert.deepEqual(offenders, []);
});

test("pnpm test:portal runs with the guard that fails if something is left in the TMPDIR of the run", async () => {
  const { scripts } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.match(scripts["test:portal"], /--test-global-setup=test-support\/tmp\.mjs/);
});

test("a folder without its packages says that no test has run, and does not end as a pass", async (t) => {
  const dir = await tempDir(t, "no-packages-"), { NODE_TEST_CONTEXT, ...env } = process.env;
  await copyFile(join(root, "test-support/tmp.mjs"), join(dir, "tmp.mjs"));
  await writeFile(join(dir, "wrong.test.mjs"), 'import { test } from "node:test"; test("it fails", () => { throw new Error("it ran"); });');
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--test", "--test-global-setup=tmp.mjs", "wrong.test.mjs"], { cwd: dir, env, encoding: "utf8" });
  assert.equal(status, 1);
  assert.match(stdout + stderr, /No test has run: this folder does not have its packages/);
});
