// Who to ask for access: the model that reads the names of who administers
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
import { ADMINISTRATORS, administratorNames, asking, nameAdministrators, namedSentence, readAdministrators, whoAdministers } from "../public/_frame/v1/admins-model.js";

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

test("whom to ask is read once, only when a sentence needs it, and the general words stay without names", async () => {
  for (const [answer, last] of [["Ana o Luis", "Pídeselo a Ana o Luis."], [null, "Pídeselo a otra persona."]]) {
    let asked = 0, told = 0;
    const who = asking({ names: async () => { asked += 1; return answer; }, anyone: "otra persona", tell: () => { told += 1; } });
    assert.deepEqual([who("Nada que pedir."), asked], ["Nada que pedir.", 0]);
    assert.equal(who("Pídeselo a {who}."), "Pídeselo a otra persona.");
    await new Promise(setImmediate);
    assert.deepEqual([who("Pídeselo a {who}."), asked, told], [last, 1, answer ? 1 : 0]);
  }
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

test("built: the model with the name of the product in place, and «sin acceso» asks for it by its version", async (t) => {
  const dist = await tempDir(t, "frame-admins-");
  await build(dist);
  const frame = join(dist, "_frame/v1");
  const model = await import(pathToFileURL(join(frame, "admins-model.js")).href), built = (await import(pathToFileURL(join(frame, "es.js")).href)).default;
  const node = { textContent: built.standIn.denied.text };
  await model.nameAdministrators(node, built.standIn.denied.named, built.admins, answer(200, body("Ana", "Luis", "Marta", "Olga")));
  assert.equal(node.textContent, "Pídeselo a Ana, Luis, Marta u otra persona que administra OikSys y vuelve a entrar desde el menú.");
  // «Sin acceso» asks for the model once the frame has started, and it changes the sentence that is already there.
  const page = await readFile(join(frame, "page.js"), "utf8"), load = /import\("\.\/admins-model\.js\?v=([0-9a-f]{16})"\)/.exec(page);
  assert.ok(load, "the model is imported by its 16-hex version, and only where the sentence is");
  assert.equal(load[1], await hashOf(join(frame, "admins-model.js")));
  // Mi perfil carries the model with its hash, like its other imports.
  assert.match(await readFile(join(frame, "profile.js"), "utf8"), /from "\.\/admins-model\.js\?v=[0-9a-f]{16}"/);
});
