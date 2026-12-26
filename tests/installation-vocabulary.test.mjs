import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { tempDir } from "../test-support/tmp.mjs";
import { clientNoun } from "../src/installation.mjs";
import { catalogue, clientText, originalCopy } from "../public/_frame/v1/client-words.js";

const patient = { singular: "paciente", plural: "pacientes", gender: "m" };
const community = { singular: "comunidad", plural: "comunidades", gender: "f" };

test("a company can preview and reset a noun even when installed with its own", () => {
  const ui = "Nuevo cliente, al cliente, del cliente, ningún cliente, todos los clientes, cliente archivado";
  for (const noun of [patient, community]) assert.equal(originalCopy(noun)(clientText(ui, noun)), ui);
  assert.equal(clientText(originalCopy(patient)("Nuevo paciente"), community), "Nueva comunidad");
  assert.equal(originalCopy(patient)("Pacientes /pacientes/ impaciente"), "Clientes /pacientes/ impaciente");
});

test("only complete, plain noun forms are accepted", () => {
  assert.equal(clientNoun(undefined), null);
  assert.deepEqual(clientNoun(community), community);
  for (const bad of [null, {}, "paciente", { ...patient, gender: "n" }, { ...patient, singular: "<script>" },
    { ...patient, plural: "dos  palabras" }, { ...patient, singular: "a".repeat(41) }])
    assert.throws(() => clientNoun(bad), /clientNoun/);
  assert.equal(clientText("Nuevo cliente, al cliente, del cliente, ningún cliente, todos los clientes, cliente archivado", community),
    "Nueva comunidad, a la comunidad, de la comunidad, ninguna comunidad, todas las comunidades, comunidad archivada");
  assert.deepEqual(catalogue({ clientes: "Clientes", url: "/next/clientes/?cliente=cl_1", id: "client" }, community),
    { clientes: "Comunidades", url: "/next/clientes/?cliente=cl_1", id: "client" });
});

async function list(t, noun) {
  const dir = await tempDir(t, "vocabulary-");
  const site = JSON.parse(await readFile("deploy/workshop/site.json", "utf8"));
  site.installation.clientNoun = noun;
  await writeFile(join(dir, "site.json"), JSON.stringify(site));
  const { stdout } = await promisify(execFile)(process.execPath, ["test-support/word-list.mjs"],
    { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  return JSON.parse(stdout);
}

test("all directory phrases in both genders, preserving the original default and names supplied by people", async t => {
  const [original, m, f] = await Promise.all([undefined, patient, community].map(noun => list(t, noun)));
  assert.equal(original["work.clients.new"], "Nuevo cliente");
  assert.equal(m["work.clients.new"], "Nuevo paciente");
  assert.equal(m["work.home.classify"], "¿De qué paciente es?");
  assert.equal(m["work.home.noClient"], "Sin paciente");
  assert.equal(f["work.clients.new"], "Nueva comunidad");
  assert.equal(f["work.clients.list"], "Todas las comunidades");
  assert.equal(f["work.clients.noMatch"], "Ninguna comunidad se llama así.");
  assert.equal(f["work.clients.form.name"], "Nombre de la comunidad");
  assert.equal(f["work.clients.did.create"], "Comunidad creada");
  assert.equal(f["work.clients.did.archive"], "Archivada");
  assert.equal(f["work.todo.none"], "Ninguna");
  assert.equal(f["work.todo.away.client"], "Esa comunidad ya no está entre las tuyas. Elige otra.");
  assert.equal(f["admin.jev.result.failed.1"], "El último análisis falló en 1 de 1 comunidad.");
  assert.equal(m["admin.jev.result.failed.2"], "El último análisis falló en 1 de 2 pacientes.");
  assert.equal(f["pieces.noClient"], "Sin comunidad");
  assert.equal(f["plan.narrow.clients"], "Todas las comunidades");
  assert.equal(f["results.empty.unknown.1"], "Puede estar archivada, o no estar entre las que puedes ver.");
  assert.equal(f["webs.unknown.1"], "Puede ser de una comunidad en la que no estás.");
  assert.equal(f["administration.local.registry"], "Registro de comunidades");
  assert.equal(f["frame.search.groups.clientes"], "Comunidades");
  assert.equal(f["menu.clients"], "Tus comunidades y sus pendientes.");
  assert.equal(f.userInput, "Cliente Nuevo · Comunidades · {marca}");
  const lines = ["| Key | Masculine | Feminine |", "|---|---|---|"];
  for (const [key, text] of Object.entries(original)) {
    if (key === "userInput") continue;
    if (/\bclientes?\b/i.test(text)) {
      assert.doesNotMatch(m[key], /\bclientes?\b/i, key);
      assert.doesNotMatch(f[key], /\bclientes?\b/i, key);
    }
    if (text !== m[key] || text !== f[key]) lines.push(`| ${key} | ${m[key]} | ${f[key]} |`);
  }
  assert.ok(lines.length > 65);
  if (process.env.OIKSYS_WORDS_PREVIEW) await writeFile(process.env.OIKSYS_WORDS_PREVIEW, lines.join("\n") + "\n");
});
