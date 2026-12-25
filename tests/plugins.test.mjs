// The plugins of each role (plugins.json): what the manifest must say, and that a build without it touches nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlugins } from "../src/plugins-manifest.mjs";
import { build, pluginsFixture } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const fixture = JSON.parse(await readFile(pluginsFixture, "utf8")), sha = fixture.source.commit;

test("the manifest has its schema, every role, a whole commit and lists with nothing in common", () => {
  assert.deepEqual(validatePlugins(fixture), fixture);
  for (const change of [
    x => { x.source.commit = "main"; }, x => { x.source.repository = "not a repository"; },
    x => { x.manifest.schema_version = "other.v1"; }, x => { delete x.manifest.roles.paid; },
    x => { x.manifest.roles.extra = x.manifest.roles.paid; },
    x => { x.manifest.roles.paid.install = "demo"; },
    x => { x.manifest.roles.paid.install.push("<script>"); },
    x => { x.manifest.roles.paid.pending = x.manifest.roles.paid.install; },
    x => { x.manifest.roles.client.install = ["demo-client"]; },
  ]) { const input = structuredClone(fixture); change(input); assert.throws(() => validatePlugins(input)); }
});

test("a missing or broken manifest stops the build before it touches the output, and it needs no gh and no credentials", async t => {
  const dir = await tempDir(t, "oiksys-plugins-"), output = join(dir, "output"), file = join(dir, "plugins.json"), page = join(output, "next/perfil/index.html");
  await assert.rejects(() => build(output, { pluginsFile: file }));
  await assert.rejects(() => readFile(page));
  await writeFile(file, "{}");
  await assert.rejects(() => build(output, { pluginsFile: file }));
  const builder = new URL("../src/build.mjs", import.meta.url).href;
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e",
    `import { build } from ${JSON.stringify(builder)}; await build(${JSON.stringify(output)}, { pluginsFile: ${JSON.stringify(fileURLToPath(pluginsFixture))} });`],
  { env: { PATH: "/no-gh-or-credentials" } });
  const before = await readFile(page, "utf8");
  assert.match(before, new RegExp(`/blob/${sha}/INSTALACION\\.md`));
  await assert.rejects(() => build(output, { pluginsFile: file }));
  assert.equal(await readFile(page, "utf8"), before);
});
