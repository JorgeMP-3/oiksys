import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlugins, PLUGINS_REPO } from "../src/plugins-manifest.mjs";
import { preparePlugins } from "../src/prepare-plugins.mjs";
import { build } from "../src/build.mjs";
import { pluginsFixture } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const fixture = JSON.parse(await readFile(pluginsFixture, "utf8"));
const sha = fixture.source.commit;
async function directory(t) {
  return tempDir(t, "nexo-welcome-");
}

test("plugins: esquema, ocho roles, pin completo y listas disjuntas obligatorios", () => {
  assert.deepEqual(validatePlugins(fixture), fixture);
  for (const change of [
    x => { x.source.commit = "main"; }, x => { x.source.repository = "other/private"; },
    x => { x.manifest.schema_version = "other.v1"; }, x => { delete x.manifest.roles.paid; },
    x => { x.manifest.roles.extra = x.manifest.roles.paid; },
    x => { x.manifest.roles.paid.install = "demo"; },
    x => { x.manifest.roles.paid.install.push("<script>"); },
    x => { x.manifest.roles.paid.pending = x.manifest.roles.paid.install; },
    x => { x.manifest.roles.client.install = ["demo-client"]; },
  ]) { const input = structuredClone(fixture); change(input); assert.throws(() => validatePlugins(input)); }
});

test("preparación: resolver main una vez y descargar por SHA; pin explícito y fallo sin input antiguo", async t => {
  const file = join(await directory(t), "plugins.json"), calls = [];
  const request = async path => {
    calls.push(path);
    return path === "commits/main" ? { sha } : { encoding: "base64", content: Buffer.from(JSON.stringify(fixture.manifest)).toString("base64") };
  };
  await preparePlugins({ file, request });
  assert.deepEqual(calls, ["commits/main", `contents/roles-plugins.json?ref=${sha}`]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), fixture);
  calls.length = 0; await preparePlugins({ commit: sha, file, request });
  assert.deepEqual(calls, [`contents/roles-plugins.json?ref=${sha}`]);
  for (const request of [async () => { throw new Error("private-credential-must-not-be-reused"); },
    async () => ({ encoding: "base64", content: Buffer.from("{}").toString("base64") })]) {
    await writeFile(file, JSON.stringify(fixture));
    await assert.rejects(() => preparePlugins({ commit: sha, file, request }));
    await assert.rejects(() => readFile(file));
  }
});

test("build: falta o corrupción cancela antes de alterar dist; no usa gh ni credenciales", async t => {
  const dir = await directory(t), output = join(dir, "output"), file = join(dir, "plugins.json");
  await assert.rejects(() => build(output, { pluginsFile: file }));
  await assert.rejects(() => readFile(join(output, "index.html")));
  await writeFile(file, "{}"); await assert.rejects(() => build(output, { pluginsFile: file }));
  const builder = new URL("../src/build.mjs", import.meta.url).href;
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e",
    `import {build} from ${JSON.stringify(builder)};await build(${JSON.stringify(output)},{pluginsFile:${JSON.stringify(fileURLToPath(pluginsFixture))}});`],
  { env: { PATH: "/no-gh-or-credentials" } });
  const metadata = JSON.parse(await readFile(join(output, "build-metadata.json"), "utf8"));
  assert.deepEqual(metadata, { plugins: { repository: PLUGINS_REPO, commit: sha } });
  const before = await readFile(join(output, "index.html"));
  await assert.rejects(() => build(output, { pluginsFile: file }));
  assert.deepEqual(await readFile(join(output, "index.html")), before);
  const html = await readFile(join(output, "bienvenida/index.html"), "utf8");
  const studio = html.match(/<template data-welcome-role="studio">([\s\S]*?)<\/template>/)[1];
  assert.match(studio, /Antes de empezar necesitas: invitación a GitHub \(equipo diseno\), tu cuenta de Claude y ser miembro del proyecto en Plane\./);
  assert(studio.indexOf('data-plugin-install="guia-de-inicio"') < studio.indexOf('data-plugin-install="grapheus-diseno"'));
  assert(studio.indexOf('data-plugin-install="grapheus-diseno"') < studio.indexOf('data-plugin-deferred="videos-explicativos"'));
  assert.doesNotMatch(studio, /data-plugin-install="videos-explicativos"/);
  assert.match(studio, /Para otro día: baja varios GB y tarda/);
  assert(studio.includes(`/blob/${sha}/INSTALACION.md#1-requisitos-y-copia-del-marketplace`));
  const admin = html.match(/<template data-welcome-role="admin">([\s\S]*?)<\/template>/)[1];
  assert.match(admin, /data-welcome-tool="github"><a href="\/guias\/#v-github-repo-rama"/);
  assert.match(html, new RegExp(`/blob/${sha}/INSTALACION.md`));
  assert.doesNotMatch(html, /data-welcome-role="client"|data-plugin-install="futuro/);
  await build(output, { pluginsFile: pluginsFixture, basePath: "/nexo/" });
  const based = await readFile(join(output, "shell/index.html"), "utf8");
  assert.match(based, /href="\/nexo\/bienvenida\/"/);
  assert.match(await readFile(join(output, "bienvenida/index.html"), "utf8"), /src="\/nexo\/welcome.js\?v=/);
});

test("bienvenida: la completa son tres pasos con todos los vídeos del rol, una vez cada uno; la de Inicio no cambia", async t => {
  const output = await directory(t);
  await build(output, { pluginsFile: pluginsFixture });
  const roleTemplate = (html, role) => html.match(new RegExp(`<template data-welcome-role="${role}">([\\s\\S]*?)</template>`))[1];
  const full = await readFile(join(output, "bienvenida/index.html"), "utf8"), shell = await readFile(join(output, "shell/index.html"), "utf8");
  for (const role of ["admin", "studio", "paid", "administration"]) {
    const page = roleTemplate(full, role), compact = roleTemplate(shell, role);
    assert.deepEqual([...page.matchAll(/data-welcome-step="([a-z]+)"/g)].map(m => m[1]), ["herramientas", "plugins", "videos"], role);
    const ids = [...page.matchAll(/data-play="([a-z0-9-]+)" aria-label/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${role}: ningún vídeo repetido`);
    const featured = page.slice(page.indexOf('data-welcome-step="videos"'), page.indexOf('<details class="nx-more nx-welcome-more">'));
    assert.deepEqual([...featured.matchAll(/data-play="([a-z0-9-]+)" aria-label/g)].map(m => m[1]), [...compact.matchAll(/data-play="([a-z0-9-]+)" aria-label/g)].map(m => m[1]), `${role}: los del paso 3 son los de Inicio`);
    assert.doesNotMatch(compact, /data-welcome-step|nx-welcome-more/, `${role}: Inicio conserva su bloque`);
  }
});
