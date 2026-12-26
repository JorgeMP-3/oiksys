import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { clientNoun } from "../src/installation.mjs";
import { catalogue, clientText } from "../public/_frame/v1/client-words.js";

const patient = { singular: "paciente", plural: "pacientes", gender: "m" };
const community = { singular: "comunidad", plural: "comunidades", gender: "f" };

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

async function installed(t, own) {
  const dir = await tempDir(t, "vocabulary-");
  await cp("deploy/workshop", dir, { recursive: true });
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"));
  Object.assign(site.installation, own);
  await writeFile(join(dir, "site.json"), JSON.stringify(site));
  return dir;
}
const run = async (dir, ...args) => (await promisify(execFile)(process.execPath, args, { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } })).stdout;
const list = async (t, noun) => JSON.parse(await run(await installed(t, { clientNoun: noun }), "test-support/word-list.mjs"));

test("the browser gets the noun written in its file, and the menu an icon of the set and no other", async t => {
  const dir = await installed(t, { clientNoun: community, clientIcon: "paw", applicationIcons: { cita: "calendar", obra: "constructor" } });
  const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8")), policy = { roles: ["admin"], agents: false };
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { cita: policy, obra: policy } }));
  await put(dir, "cita", manifest);
  await put(dir, "obra", { ...manifest, nombre: "obra", titulo: "Obras", ruta: "/obras/", servidor: { ...manifest.servidor, salud: "/api/obras/salud", protegida: "/api/obras/v1/lista" }, interfaz: { menu: true } });
  const said = JSON.parse(await run(dir, "--input-type=module", "-e", `
    import { build } from "./src/build.mjs";
    import { loadInstallation } from "./src/installation-roles.mjs";
    await build(process.argv[1]);
    const { matrix } = loadInstallation();
    console.log(JSON.stringify([matrix.clientIcon, ...["cita", "obra"].map(id => matrix.sections.find(one => one.id === id).icon)]));
  `, join(dir, "dist")));
  assert.deepEqual(said, ["paw", "calendar", "apps"]);
  const { clientText: inBrowser } = await import(join(dir, "dist/_frame/v1/client-words.js"));
  assert.equal(inBrowser("Nuevo cliente"), "Nueva comunidad");
});

test("all directory phrases in both genders, preserving the original default and names supplied by people", async t => {
  const [original, m, f] = await Promise.all([undefined, patient, community].map(noun => list(t, noun)));
  assert.equal(original["work.clients.new"], "Nuevo cliente");
  assert.equal(m["work.clients.new"], "Nuevo paciente");
  assert.equal(m["work.home.noClient"], "Sin paciente");
  assert.equal(f["work.clients.new"], "Nueva comunidad");
  assert.equal(f["work.clients.list"], "Todas las comunidades");
  assert.equal(f["work.clients.noMatch"], "Ninguna comunidad se llama así.");
  assert.equal(f["work.clients.form.name"], "Nombre de la comunidad");
  assert.equal(f["work.clients.did.create"], "Comunidad creada");
  assert.equal(f["work.clients.did.archive"], "Archivada");
  assert.equal(f["frame.search.groups.clientes"], "Comunidades");
  assert.equal(f["frame.local.noClientsNamed"], "Aparecen aquí cuando te dan acceso a una comunidad. Si falta alguna, pídeselo a {who}.");
  assert.equal(f["webs.unknown.1"], "Puede ser de una comunidad en la que no estás.");
  assert.equal(f["webs.create.none"], "Ninguna");
  assert.equal(f["menu.clients"], "Tus comunidades y el trabajo de cada una.");
  // What came after the first version of this list, and what is written outside the frame.
  assert.equal(f["administration.local.addClient"], "Añadir comunidad");
  // A person from outside who signs in is not one of the list: a work, or a community, does not come in.
  for (const [key, own, person] of [["tabs.2", "Clientes", "Personas invitadas"], ["settings.clientes_pueden_entrar.label", "Los clientes pueden entrar", "Las personas invitadas pueden entrar"]])
    assert.deepEqual([original[key], m[key], f[key]], [own, person, person]);
  for (const one of [m, f]) assert.match(one["frame.guestPage.alone.text"], /^Has entrado con tu cuenta de invitado\./);
  assert.equal(f.userInput, "Cliente Nuevo · Comunidades · {marca}");
  const lines = ["| Key | Masculine | Feminine |", "|---|---|---|"];
  for (const [key, text] of Object.entries(original)) {
    if (key === "userInput") continue;
    if (/\bclientes?\b/i.test(text)) {
      assert.doesNotMatch(m[key], /\bclientes?\b/i, key);
      assert.doesNotMatch(f[key], /\bclientes?\b/i, key);
    }
    // What agrees with the word in another part of the phrase is not seen by whoever changes the word.
    if (text !== f[key]) assert.doesNotMatch(f[key], /\b(?:alguno|ninguno|los que|enlazado|lo comparte)\b/i, key);
    if (text !== m[key] || text !== f[key]) lines.push(`| ${key} | ${m[key]} | ${f[key]} |`);
  }
  assert.ok(lines.length > 65);
  if (process.env.OIKSYS_WORDS_PREVIEW) await writeFile(process.env.OIKSYS_WORDS_PREVIEW, lines.join("\n") + "\n");
});
