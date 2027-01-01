// A clinic reads «pacientes» and a builder «obras» in every page, and not only in the list of clients. Each company is
// started with its word, and its pages are opened as each of its people (test-support/word-walk.mjs).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { known } from "../test-support/agreement.mjs";
import { writeSite } from "../test-support/just-installed.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const patient = { singular: "paciente", plural: "pacientes", gender: "m" }, site = { singular: "obra", plural: "obras", gender: "f" };
// «El aula» and «las aulas»; and «e inquilinos».
const classroom = { singular: "aula", plural: "aulas", gender: "f" }, tenant = { singular: "inquilino", plural: "inquilinos", gender: "m" };
// What each company writes itself has the word in it too: its name, and where it lives.
const OWN = { name: "El Cliente Azul", origin: "https://portal.cliente.example" };
// The forms where somebody writes its name, and the one that asks before putting it away.
const ASKS = { create: ({ singular, gender }) => new RegExp(`^Un ${singular} nuev${gender === "f" ? "a" : "o"}$`), rename: () => /^Cambiar nombre$/, archive: () => /^¿Archivar .+\?$/ };
// The numbers are floors, so that a walk that reads nothing does not pass: how many texts have the word, and how many something of the company.
const COMPANIES = [["agency", "deploy/example", classroom, 60, 8], ["workshop", "deploy/workshop", tenant, 20, 3, site], ["new-company", null, patient, 15, 3]];

for (const [company, from, noun, least, written, before] of COMPANIES) test(`${company}, with «${noun.plural}»: every page says it, to everybody, and agrees with it`, { skip: existsSync(chromium.executablePath()) ? false : "the engine is not installed" }, async (t) => {
  const dir = await tempDir(t, "words-");
  if (from) {
    await cp(from, dir, { recursive: true });
    const settings = JSON.parse((await readFile(join(dir, "site.json"), "utf8")).replace(/(?:oiksys|taller)\.example/g, "cliente.example"));
    await writeFile(join(dir, "site.json"), JSON.stringify({ ...settings, installation: { ...settings.installation, ...OWN, clientNoun: before ?? noun } }));
    // What a company writes itself is read letter by letter: the names of its roles, what each section is for and its news. The walk knows it by its «azul».
    const own = (key, value) => (["label", "description", "body", "title"].includes(key) && typeof value === "string" ? value.replace(/clientes?/gi, "$& azul") : value);
    for (const file of ["roles.json", "news.json"]) await writeFile(join(dir, file), JSON.stringify(JSON.parse(await readFile(join(dir, file), "utf8"), own)));
  } else await writeSite(dir, { applications: ["appointments"], own: { ...OWN, clientNoun: noun } });
  const env = { ...process.env, OIKSYS_INSTALLATION_DIR: dir }, run = (...args) => promisify(execFile)(process.execPath, args, { env, maxBuffer: 2 ** 24 });
  // One of them changes its word in its folder when its portal is already built, and turns it on again: all of it says the new one.
  if (before) {
    // The portal writes its pages again beside the ones it has, and the walk ends without waiting for it to take them away.
    Object.assign(env, { OIKSYS_WALK_BUILT: join(dir, "built"), TMPDIR: join(dir, "tmp") });
    await mkdir(env.TMPDIR);
    await run("deploy/server/build-site.mjs", env.OIKSYS_WALK_BUILT);
    const settings = JSON.parse(await readFile(join(dir, "site.json"), "utf8"));
    await writeFile(join(dir, "site.json"), JSON.stringify({ ...settings, installation: { ...settings.installation, clientNoun: noun } }));
  }
  const { stdout } = await run("test-support/word-walk.mjs", company);
  const { engines, onPhone, said, dialogs, own, late, left, odd, changed, other, alone, narrow } = JSON.parse(stdout.trim().split("\n").at(-1));
  t.diagnostic(`the word is read in ${said.length} texts, and something of the company in ${own.length}; read while something was loading: ${late.join(", ") || "none"}`);
  t.diagnostic(engines === 2 ? `pages with the longest word on an iPhone, of each person: ${onPhone.join(", ")}` : "the engine of the iPhone is not installed: the longest word is only seen in the other one");
  t.diagnostic(`dialogs: ${dialogs.join(" | ")}`);
  assert.deepEqual({ left, odd, changed, other }, { left: [], odd: [], changed: [], other: [] });
  // «Aula: Todos». The ones that name something else are known (test-support/agreement.mjs).
  assert.deepEqual(alone.filter(({ text }) => !known(text)), []);
  // With a word of 40 letters, on a computer and on a phone.
  assert.deepEqual(narrow, []);
  // A company of today has nobody in its list yet: it can only write the first one.
  for (const title of (from ? ["create", "rename", "archive"] : ["create"]).map((one) => ASKS[one](noun))) assert.ok(dialogs.some((one) => title.test(one)), `${title}: ${dialogs.join(" | ")}`);
  // And the page of an application that lives beside the portal.
  if (!from) assert.ok(said.includes(`Primero hace falta un ${noun.singular}`), `Citas does not say it: ${said.join(" | ")}`);
  assert.ok(said.length >= least, `the word is read in ${said.length} texts: ${said.join(" | ")}`);
  assert.ok(own.length >= written, `what the company writes with the word in it is read in ${own.length} texts: ${own.join(" | ")}`);
});
