// The company in PostgreSQL (src/company-store.mjs) and its logo (src/company-logo.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { crc32 } from "node:zlib";
import { PNG } from "pngjs";
import { testDb } from "../test-support/pg.mjs";
import { CompanyStore, SERVER } from "../src/company-store.mjs";
import { companyLogo, keptLogo } from "../src/company-logo.mjs";

const drawn = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><path d="M0 0h40v10z"/></svg>';
const folder = (over = {}, svg = drawn) => ({ company: { name: "Empresa Ejemplo", logo: svg ? keptLogo(svg).logo : null, noun: null, menus: { admin: null, night: ["home"] }, ...over }, svg });
const actor = { id: "one", display_name: "Olmo" }, other = { id: "two", display_name: "Alba" };
const entries = ["home", "plan", "clients"].map(id => ({ id }));
const call = (store, action, sent, { who = actor, allow = true, has = entries } = {}) => store.perform(action, sent, { actor: who, authorized: async () => allow, catalogue: async () => ({ roles: [{ id: "admin", entries: has }] }) });
async function put(store, patch, options = {}) {
  const { company, revision } = await call(store, "get", null, options);
  return call(store, "put", { revision, request_id: "r" + revision, company: { ...company, ...patch } }, options);
}
const image = PNG.sync.write({ data: Buffer.from([255, 0, 0, 255, 1, 2, 3, 0]), width: 2, height: 1 });
const upload = (data, on = "light") => ({ png: data.toString("base64"), on });
const pictureOf = svg => PNG.sync.read(Buffer.from(/base64,([^"]+)/.exec(svg)[1], "base64")).data;

test("only the visible pixels of a logo survive, with every chunk checked before it is decoded", () => {
  const hidden = Buffer.from("tEXtTitle\0Discard this"), chunk = Buffer.alloc(hidden.length + 8);
  chunk.writeUInt32BE(hidden.length - 4);
  hidden.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(hidden), hidden.length + 4);
  const bytes = Buffer.concat([image.subarray(0, 33), chunk, image.subarray(33)]), { svg, logo } = companyLogo(upload(bytes));
  assert.deepEqual(pictureOf(svg), Buffer.from([255, 0, 0, 255, 0, 0, 0, 0]));
  assert.equal(Buffer.from(/base64,([^"]+)/.exec(svg)[1], "base64").includes(hidden), false);
  assert.deepEqual([logo.width, logo.height, logo.on, svg.includes("<rect")], [2, 1, "light", false]);
  assert.match(companyLogo(upload(image, "dark")).svg, /<rect [^>]*fill="#141519"/, "a pale one brings its ground");
  bytes[45] ^= 1;
  for (const bad of [bytes, image.subarray(0, -1), Buffer.from("<svg/>"), PNG.sync.write({ data: Buffer.alloc(641 * 4), width: 641, height: 1 })]) assert.equal(companyLogo(upload(bad)), null);
  for (const on of ["", '"><script>', null]) assert.equal(companyLogo(upload(image, on)), null);
});

test("two portals save once, the second one learns who was first, and the same press again gets its answer", async t => {
  const db = await testDb(t), stores = [new CompanyStore(db, folder()), new CompanyStore(db, folder())];
  const writes = [actor, other].map(who => ({ revision: 1, request_id: "one", company: { ...folder().company, name: who.display_name } }));
  const results = await Promise.allSettled(stores.map((store, i) => call(store, "put", writes[i], { who: [actor, other][i] })));
  const winner = results.findIndex(one => one.status === "fulfilled"), saved = results[winner].value;
  assert.deepEqual(results[1 - winner].reason.error, { code: "version_conflict", by: saved.company.name });
  const back = await call(stores[0], "put", { version: 1, revision: 2, request_id: "back" });
  assert.deepEqual([back.company, back.versions[1].changed, back.versions[1].by], [folder().company, ["name"], saved.company.name]);
  const { again, ...receipt } = await call(stores[1], "put", writes[winner], { who: [actor, other][winner] });
  assert.deepEqual([again, receipt], [true, saved]);
  assert.equal((await call(stores[1], "get")).revision, 3);
  await assert.rejects(call(stores[0], "put", { version: 9, revision: 3, request_id: "x" }), { status: 404 });
});

test("a change is taken whole or not at all, and only from who may make it", async t => {
  const db = await testDb(t), store = new CompanyStore(db, folder());
  for (const action of ["get", "check", "put"]) await assert.rejects(call(store, action, {}, { allow: false }), { status: 403 });
  for (const [patch, error] of [[{ name: "<x>" }, { code: "company_invalid", part: "name", problem: "invalid" }], [{ noun: { singular: "Obra", plural: "obras", gender: "f" } }, { code: "company_invalid", part: "noun", problem: "invalid" }],
    [{ logo: { id: "unknown" } }, { code: "logo_invalid" }], [{ logo: null }, { code: "logo_invalid" }], [{ logo: { svg: drawn + " " } }, { code: "logo_invalid" }], [{ menus: { admin: null } }, { code: "invalid_request" }],
    [{ menus: { admin: ["home", "administration"], night: null } }, { code: "invalid_request" }], [{ menus: { admin: ["plan", "plan"], night: null } }, { code: "invalid_request" }]])
    await assert.rejects(put(store, patch), error2 => { assert.deepEqual([error2.status, error2.error], [422, error]); return true; });
  await call(store, "check", { revision: 1, request_id: "c", company: { ...folder().company, name: "Solo mirar" } });
  assert.deepEqual((await store.current()).company, folder().company);
  const { company } = await put(store, { name: " Pérez  & Hijos, S.L. ", menus: { admin: ["plan", "home"], night: null } });
  assert.deepEqual([company.name, company.menus], ["Pérez & Hijos, S.L.", { admin: ["home", "plan"], night: null }]);
});

test("the logos of the kept versions stay, and the others go", async t => {
  const db = await testDb(t), store = new CompanyStore(db, folder()), logos = async () => (await db.query("SELECT key FROM settings WHERE key LIKE 'company.logo.%'")).length;
  const saved = await put(store, { logo: upload(image) });
  assert.equal((await store.current()).svg, companyLogo(upload(image)).svg);
  assert.equal(await logos(), 2, "the one of the folder too: the folder can change");
  await put(store, { logo: { svg: drawn.replace("h40", "h30") } }, { who: SERVER });
  for (let n = 0; n < 17; n++) await put(store, { name: "Empresa " + n });
  assert.equal((await call(store, "get")).versions.length, 19);
  const back = await call(store, "put", { version: 2, revision: 20, request_id: "back" });
  assert.deepEqual(back.company.logo, saved.company.logo);
  assert.equal((await store.current()).svg, companyLogo(upload(image)).svg);
  for (let n = 0; n < 20; n++) await put(store, { name: "Otra " + n });
  assert.equal(await logos(), 1);
});

test("an update that brings or retires a role keeps what each release had", async t => {
  const db = await testDb(t), old = new CompanyStore(db, folder());
  await put(old, { menus: { admin: ["home", "plan"], night: ["home", "clients"] } });
  const { company } = folder(), next = new CompanyStore(db, folder({ menus: { admin: null, day: ["home"] } }));
  assert.deepEqual((await next.current()).company.menus, { admin: ["home", "plan"], day: ["home"] });
  await put(next, { name: "Con otra" });
  assert.deepEqual((await old.current()).company, { ...company, name: "Con otra", menus: { admin: ["home", "plan"], night: ["home", "clients"] } });
  // An application that is off today does not lose its place.
  assert.deepEqual((await put(old, { name: "Sin plan" }, { has: [{ id: "home" }] })).company.menus.admin, ["home", "plan"]);
});

test("what somebody changes in the folder with the release of before goes in once, and takes nothing else with it", async t => {
  const db = await testDb(t);
  assert.equal(await new CompanyStore(db, folder({ name: "De la carpeta" })).takeFolder(), false, "without a version, the folder is what there is");
  await put(new CompanyStore(db, folder()), { name: "De la página", noun: { singular: "obra", plural: "obras", gender: "f" } });
  assert.equal(await new CompanyStore(db, folder()).takeFolder(), false);
  const svg = drawn.replace("h40", "h30"), later = new CompanyStore(db, folder({ name: "Del servidor" }, svg));
  assert.equal(await later.takeFolder(), true);
  assert.equal(await later.takeFolder(), false);
  const { id, company, svg: kept } = await later.current(), answer = await call(later, "get");
  assert.deepEqual([id, company.name, company.noun.plural, kept, answer.last.by, answer.last.parts], [3, "Del servidor", "obras", svg, null, ["name", "logo"]]);
  const back = await call(later, "put", { version: 2, revision: 3, request_id: "back" });
  assert.equal(back.company.name, "De la página");
  assert.equal((await later.current()).svg, drawn);
});
