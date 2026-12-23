// Who to ask for access (oiksys-frame.v1, «Who administers»): the model that reads the names of who administers
// and writes the sentence, alone and as the build serves it; and its place in «sin acceso».
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { hashOf } from "../src/asset-hash.mjs";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import T from "../public/_frame/v1/es.js";
import { ADMINISTRATORS, administratorNames, nameAdministrators, namedSentence, readAdministrators, whoAdministers } from "../public/_frame/v1/admins-model.js";

const body = (...names) => ({ schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) });
const answer = (status, value) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => { if (value === undefined) throw new SyntaxError("not JSON"); return value; } });

test("the names: only those of an answer that meets the contract, in its order", () => {
  assert.deepEqual(administratorNames(body("Ana", " Luis ", "")), ["Ana", "Luis"]);
  assert.deepEqual(administratorNames(body()), []);
  for (const other of [null, undefined, "Ana", [], {}, { administrators: [{ name: "Ana" }] }, { schema_version: "oiksys.bff-administrators.v2", administrators: [{ name: "Ana" }] },
    { schema_version: "oiksys.bff-administrators.v1" }, { schema_version: "oiksys.bff-administrators.v1", administrators: "Ana" }, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana" }, { name: 7 }] },
    { schema_version: "oiksys.bff-administrators.v1", administrators: [null] }]) assert.deepEqual(administratorNames(other), [], JSON.stringify(other));
});

test("whom: one, «A o B», «A, B o C» and, with more than three, the first three «u otra persona»", () => {
  const who = (...names) => whoAdministers(names, T.admins);
  assert.deepEqual([who(), who("Ana"), who("Ana", "Luis"), who("Ana", "Luis", "Marta")], ["", "Ana", "Ana o Luis", "Ana, Luis o Marta"]);
  assert.equal(who("Ana", "Luis", "Marta", "Pablo"), "Ana, Luis, Marta u otra persona que administra {marca}");
  assert.equal(who("Ana", "Luis", "Marta", "Pablo", "Olga", "Sara"), "Ana, Luis, Marta u otra persona que administra {marca}");
  // «u» before the sound of «o».
  assert.deepEqual([who("Ana", "Olga"), who("Ana", "Luis", "Horacio"), who("Ana", "Óscar"), who("Olga", "Hugo")], ["Ana u Olga", "Ana, Luis u Horacio", "Ana u Óscar", "Olga o Hugo"]);
  assert.equal(namedSentence(T.standIn.denied.named, ["Ana", "Luis"], T.admins), "Pídeselo a Ana o Luis y vuelve a entrar desde el menú.");
  assert.equal(namedSentence(T.standIn.denied.named, [], T.admins), null);
  // A name is never a pattern of the replacement.
  assert.equal(namedSentence("a {who}.", ["$& $1"], T.admins), "a $& $1.");
  for (const template of [T.standIn.denied.named, T.role.waitsNamed, T.role.changeNamed]) assert.equal(template.split("{who}").length, 2, template);
});

test("the read: one request to the route of the contract; everything that is not names is read as nobody", async () => {
  const asked = [];
  const names = await readAdministrators(async (url, options) => { asked.push([url, options.credentials, options.cache, options.signal instanceof AbortSignal]); return answer(200, body("Ana"))(); });
  assert.deepEqual([names, asked], [["Ana"], [[ADMINISTRATORS, "same-origin", "no-store", true]]]);
  assert.equal(ADMINISTRATORS, "/api/bff/v1/administrators");
  for (const ask of [answer(404, {}), answer(403, {}), answer(401, {}), answer(503, {}), answer(200, body()), answer(200, { ok: true }), answer(200), async () => { throw new TypeError("fetch failed"); }])
    assert.deepEqual(await readAdministrators(ask), []);
  // The status decides before the body: names under a status that is not 2xx are not read.
  for (const status of [401, 403, 404, 503]) assert.deepEqual(await readAdministrators(answer(status, body("Ana"))), [], String(status));
  // The sentence changes only with names, and as text.
  const node = { textContent: "hoy" };
  await nameAdministrators(node, T.standIn.denied.named, T.admins, answer(503, {}));
  assert.equal(node.textContent, "hoy");
  await nameAdministrators(node, T.standIn.denied.named, T.admins, answer(200, body("<i>Ana</i>")));
  assert.deepEqual(node, { textContent: "Pídeselo a <i>Ana</i> y vuelve a entrar desde el menú." });
});

test("built: the model with the name of the product in place, and «sin acceso» only asks for it after the bridge", async (t) => {
  const dist = await tempDir(t, "frame-admins-");
  await build(dist, { marca: "OikSys" });
  const frame = join(dist, "_frame/v1");
  const model = await import(pathToFileURL(join(frame, "admins-model.js")).href), built = (await import(pathToFileURL(join(frame, "es.js")).href)).default;
  const node = { textContent: built.standIn.denied.text[0] };
  await model.nameAdministrators(node, built.standIn.denied.named, built.admins, answer(200, body("Ana", "Luis", "Marta", "Olga")));
  assert.equal(node.textContent, "Pídeselo a Ana, Luis, Marta u otra persona que administra OikSys y vuelve a entrar desde el menú.");
  // denied.js: no static import (it asks for nothing without the mark); the model comes after the bridge is done
  // and the sheet is shown, outside the block that undoes the page, and it changes the sentence the sheet holds.
  const denied = await readFile(join(frame, "denied.js"), "utf8");
  assert.doesNotMatch(denied, /^import\s/m);
  assert.equal(denied.split("admins-model.js").length - 1, 1);
  const load = /import\("\.\/admins-model\.js\?v=([0-9a-f]{16})"\)/.exec(denied);
  assert.ok(load, "the model is dynamically imported by its 16-hex version");
  assert.equal(load[1], await hashOf(join(frame, "admins-model.js")));
  const reveal = denied.indexOf('sheet.removeAttribute("hidden")');
  const rethrow = denied.indexOf("throw error;");
  assert.ok(reveal >= 0 && reveal < load.index);
  assert.ok(rethrow >= 0 && rethrow < load.index);
  assert.match(denied, /const lines = t\.denied\.text\.map\(\(text\) => el\("p", \{ text \}\)\);/);
  assert.match(denied, /await nameAdministrators\(lines\[0\], t\.denied\.named, T\.admins, ask\);/);
  // Mi perfil carries the model with its hash, like its other imports.
  assert.match(await readFile(join(frame, "profile.js"), "utf8"), /from "\.\/admins-model\.js\?v=[0-9a-f]{16}"/);
});
