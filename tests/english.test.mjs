// The code is written in English (AGENTS.md, «Language»): file names, names, comments, test names and the messages of the
// assertions. What a person reads on screen stays in Spanish, in the string files, and is not looked at here. A comment
// explains itself: it does not send anybody to an issue of the previous repository, which is archived.
//
// If this fails and the text is Spanish, write it in English. If it quotes the screen, put it between «». If it names a
// route, a field or a permission of a contract, put it between backticks. The same for an acronym that reads as a Spanish word
// and for a colour of digits only. ALLOWED is only for a name that none of that fits.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isCode, oldIssue, pieces, review, spanishName, spanishText } from "../test-support/english.mjs";

// Words that the dictionary only has in Spanish and are right in the code. Each one with its reason.
const ALLOWED = {
  api: "the usual acronym", iban: "the usual acronym", nano: "the unit, a billionth",
  minio: "the name of a program",
  nexo: "the prefix of technical names that other pieces depend on (`nexo-…`)",
  anuncios: "the name of a piece of the product", cendra: "an invented brand", levante: "an invented client",
  bruno: "an invented person", cai: "an invented person", carla: "an invented person", dora: "an invented person",
  luis: "an invented person", clara: "an invented person", marta: "an invented person", nora: "an invented person",
};

// What stays as it is, and why. Not work to do: what has to change first is outside this repository, or it is not written here.
const KEPT = {
  "modulos/eventos/eventos/sobre.py": "shared byte for byte with the copies that «Anuncios» and the CRM keep, whose tests compare them: all change at once",
  "example/oiksys/client/capabilities.ts": "written by the kit: its names are the ones of the contracts of the capabilities",
};

// Keep shipped migrations byte for byte, including the original issue reference on the first line.
// Only that reference is exempt. All migration names and comments still go through the language check.
const KEPT_MIGRATION_REFERENCES = {
  "src/migrations/1_state.sql": "#164",
  "src/migrations/2_identity.sql": "#153",
  "src/migrations/3_revocation_owner.sql": "#173",
  "src/migrations/4_settings.sql": "#205",
  "src/migrations/5_plane_audit.sql": "#217",
  "src/migrations/6_adoptions.sql": "oiksys#131",
  "src/migrations/7_access.sql": "oiksys#140",
  "src/migrations/8_permissions.sql": "oiksys-app#255",
  "src/migrations/9_client_registry.sql": "#261",
  "src/migrations/12_link_email.sql": "oiksys-app#446",
  "src/migrations/14_jev_state.sql": "#634",
  "src/migrations/15_permission_changes.sql": "#664",
  "src/migrations/16_event_notices.sql": "oiksys-app#672",
  "src/migrations/27_views.sql": "oiksys-app#981",
  "src/migrations/32_emergency_issuances.sql": "#1544",
};

const PENDING = [];

// Files whose name is an address: pages, tools, installed modules and the programs that connect ask for them by it. Their
// content is looked at.
const SERVED = new Set([
  "public/_frame/v1/inicio-model.js",
  "mcp/web/widgets/piezas.html", "mcp/web/widgets/resultados.html",
  "public/_shell/v1/marca.js", "devkit/simulator/shell/marca.js", "public/dinero.js", "public/inicio-anuncios.js",
  // And the copy of them that the kit serves at the same address (devkit/scripts/frame.mjs).
  ...["caja.css", "caja.js", "dialogo.js", "guarda.js", "rele.js"].flatMap((name) => [`public/herramientas/${name}`, `devkit/frame/${name}`]),
]);
// Not ours, or made by a program. `devkit/herramientas/` holds the tools of whoever uses the kit, and Git ignores it.
const SKIPPED = /^devkit\/herramientas\/|(^|\/)(node_modules|dist|test-results|vendor|\.[^/]+)(\/|$)/;

const HELP = [
  "Write it in English. If it is right as it is:",
  "- text of the screen goes between «»;",
  "- a route, a field, a permission, an acronym that reads as a Spanish word (`ES`) or a colour of digits only (`#222`) goes between backticks;",
  "- a name that none of that fits goes in ALLOWED, in tests/english.test.mjs, with its reason.",
].join("\n");

const root = fileURLToPath(new URL("../", import.meta.url));
const allowed = new Set(Object.keys(ALLOWED));
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && isCode(entry.name))
  .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, "/"))
  .filter((file) => !SKIPPED.test(file)).sort();
const read = async (file) => review(file, await readFile(path.join(root, file), "utf8"), allowed)
  .filter((found) => !(SERVED.has(file) && found.includes(" file in Spanish ")))
  .filter((found) => !found.startsWith(`${file}:1 comment that points at ${KEPT_MIGRATION_REFERENCES[file]}:`));
const exceptions = [...PENDING, ...Object.keys(KEPT)];
const matches = (entry, file) => entry.endsWith("/") ? file.startsWith(entry) : entry === file;

test("the code is in English and only preserved migration headers refer to issues of the previous repository", async () => {
  const looked = files.filter((file) => !exceptions.some((entry) => matches(entry, file)));
  assert.ok(looked.length > 0);
  const wrong = (await Promise.all(looked.map(read))).flat();
  assert.equal(wrong.length, 0, `${wrong.length} to correct:\n${wrong.join("\n")}\n${HELP}`);
});

test("every entry of the lists of what is pending and what is kept still has something in Spanish", async (t) => {
  for (const start of exceptions) {
    const left = (await Promise.all(files.filter((file) => matches(start, file)).map(read))).flat();
    t.diagnostic(`${start} ${left.length} left`);
    assert.notEqual(left.length, 0, `${start} is done: take it off its list`);
  }
});

test("a sentence is told by its words, not by one name of a contract or one word of both languages", () => {
  for (const text of ["dada de baja", "ya no había nada", "tampoco en los efectivos", "quitar permiso", "sin sesión",
    "permisos: el PUT valida y audita", "contraseña", "the contraseña, la contraseña", "equipo: …", "px de ancho", "alta, lectura y revisión: the link in force and what a module sees"]) assert.notDeepEqual(spanishText(text), [], text);
  for (const text of ["no", "a normal total", "the audit goes with kind cliente", "it does not open for whoever has agente · administrar",
    "only `mostrar` changes", "it says «Volver a Inicio»", "sin_correo stays empty", "GET /api/inicio/avisos answers 404",
    "the final idea of the panel", "409 version_conflict", "ES modules", "loaded as ES modules",
    "`ES` alone"]) assert.deepEqual(spanishText(text), [], text);
});

test("a name is told word by word", () => {
  for (const name of ["tareasDe", "MAX_AVISOS", "alta-invitada", "nuevoId", "contraseña", "contrasenaNueva", "readContraseña"]) assert.notDeepEqual(spanishName(name), [], name);
  for (const name of ["error", "total", "idea", "normalPanel", "MAX_ROWS", "id"]) assert.deepEqual(spanishName(name), [], name);
  assert.deepEqual(spanishName("nexoKey", new Set(["nexo"])), []);
});

test("a number of an issue is found, and a colour, a route or a whole address is not", () => {
  for (const text of ["closed (#446)", "see oiksys-app#7", "since #1024"]) assert.ok(oldIssue(text), text);
  for (const text of ["#1a2b3c", "/#results", "https://example.test/issues/12#34", "`#123`", "number 446",
    "Use #000 as the fallback color.", "Use `#222` for the text."]) assert.equal(oldIssue(text), null, text);
});

test("the reader finds each kind of piece, and leaves out the names chosen in another file and the texts of the screen", () => {
  const kinds = (file, source) => pieces(file, source).map(({ kind, line, text }) => `${line} ${kind} ${text.trim()}`);
  assert.deepEqual(kinds("tests/a.test.mjs", [
    'import test from "node:test"; import { leer, crear as make } from "./x.mjs";',
    "// one",
    "// two",
    "const { cliente, tipo: kind } = leer(/\\/\\/ no comment/), url = `https://a.test/${cliente}`; // three",
    "test(`it reads ${kind}`, () => { assert.equal(cliente, 1, 'the message'); say('Volver'); });",
    "assert.ok(kind, 'team: ' + url); assert.ok(kind, url + (': first' + kind)); assert.ok(kind, url + kind);",
  ].join("\n")), ["1 file a", "1 name test", "1 name make", "2 comment one\n two", "4 name kind", "4 name url", "4 comment three", "5 test it reads …", "5 message the message",
    "6 message team: …", "6 message …: first…"]);
  assert.deepEqual(kinds("a.tsx", "/** doc */\nexport function Panel({ marca }: Props) { return <p title=\"//x\">// no {/* yes */}</p>; }"),
    ["1 file a", "1 comment * doc", "2 name Panel", "2 comment yes"]);
  assert.deepEqual(kinds("a.py", '"""One."""\nlimit = 1  # two\ndef go(x):\n    pass'),
    ["1 file a", "1 comment One.", "2 comment two", "2 name limit", "3 name go"]);
  assert.deepEqual(kinds("a.css", "p { color: #222; } /* one */"), ["1 file a", "1 comment one"]);
  assert.deepEqual(kinds("a.sql", "SELECT 1; -- one"), ["1 file a", "1 comment one"]);
});
