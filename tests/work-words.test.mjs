// A clinic reads «pacientes» and a builder «obras» in every page, and not only in the list of clients. Each company is
// started with its word, and its pages are opened as each of its people (test-support/word-walk.mjs).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import { writeSite } from "../test-support/just-installed.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const patient = { singular: "paciente", plural: "pacientes", gender: "m" }, site = { singular: "obra", plural: "obras", gender: "f" };
// The number is a floor, so that a walk that reads nothing does not pass: each one has some more today.
const COMPANIES = [["agency", "deploy/example", patient, 60], ["workshop", "deploy/workshop", site, 20], ["new-company", null, site, 15]];

for (const [company, from, noun, least] of COMPANIES) test(`${company}, with «${noun.plural}»: no page says «clientes» to anybody`, { skip: existsSync(chromium.executablePath()) ? false : "the engine is not installed" }, async (t) => {
  const dir = await tempDir(t, "words-");
  if (from) {
    await cp(from, dir, { recursive: true });
    const settings = JSON.parse(await readFile(join(dir, "site.json"), "utf8"));
    await writeFile(join(dir, "site.json"), JSON.stringify({ ...settings, installation: { ...settings.installation, clientNoun: noun } }));
    // What a company writes itself keeps its words, and is not looked at here: the names of its roles, what each section is for and its news.
    const own = (key, value) => (["label", "description", "body", "title"].includes(key) && typeof value === "string" ? value.replace(/clientes?/gi, "ficha") : value);
    for (const file of ["roles.json", "news.json"]) await writeFile(join(dir, file), JSON.stringify(JSON.parse(await readFile(join(dir, file), "utf8"), own)));
  } else await writeSite(dir, { clientNoun: noun });
  const { stdout } = await promisify(execFile)(process.execPath, ["test-support/word-walk.mjs", company], { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir }, maxBuffer: 2 ** 24 });
  const { said, late, left, odd } = JSON.parse(stdout.trim().split("\n").at(-1));
  t.diagnostic(`the word is read in ${said.length} texts; read while something was loading: ${late.join(", ") || "none"}`);
  assert.deepEqual({ left, odd }, { left: [], odd: [] });
  assert.ok(said.length >= least, `the word is read in ${said.length} texts: ${said.join(" | ")}`);
});
