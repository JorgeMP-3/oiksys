// The company in use (src/company.mjs): when the pages change, and what is told to the accounts. The writing of the pages is
// pretended here; tests/bff-oidc.test.mjs writes them.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { setImmediate as soon } from "node:timers/promises";
import { companyService, SERVER } from "../src/company.mjs";
import { MATRIX } from "../src/installation-roles.mjs";

async function portal(t, { db, accounts = null, write, built, prepare = async () => {} } = {}) {
  const root = await tempDir(t, "company-live-"), turns = [], written = [], removed = [], said = [], clock = { at: Date.parse("2026-12-29T10:00:00Z") };
  db ??= await testDb(t);
  await mkdir(join(root, "dist"));
  if (built) await writeFile(join(root, "dist", "client-noun.json"), JSON.stringify(built));
  await prepare(db);
  const company = companyService({ db, matrix: MATRIX, dist: join(root, "dist"), accounts, now: () => clock.at, log: (...words) => said.push(words.join(" ")), turned: live => turns.push(live.company.name),
    write: write ?? (async ({ company: { name } }) => { const dist = join(root, "w" + written.length); await mkdir(dist); written.push(name); return { dist, remove: async () => removed.push(name) }; }) });
  await company.open();
  const request = { actor: { id: "one", display_name: "Olmo" }, authorized: async () => true, catalogue: async () => ({ roles: [{ entries: [{ id: "home" }] }] }) };
  const save = async (patch, id = "r" + Math.random()) => { const now = await company.read(request); return company.save({ revision: now.revision, request_id: id, company: { ...now.company, ...patch } }, request); };
  return { company, db, request, save, turns, written, removed, said, clock };
}
const gateway = (answers = []) => { const sent = []; return { namesCompany: true, sent, send: async (order, data) => { sent.push([order, data.name]); const next = answers.shift(); if (next) throw next; return {}; } }; };
const failed = code => Object.assign(new Error(code), { code });

test("a menu needs no pages, and a name does; what cannot be written is not saved", async t => {
  const p = await portal(t), base = p.company.live().dist, role = Object.keys((await p.company.read(p.request)).company.menus)[0];
  await p.save({ menus: { ...(await p.company.read(p.request)).company.menus, [role]: ["home"] } });
  assert.deepEqual([p.written, p.company.live().dist, p.company.live().id], [[], base, 2]);
  await p.save({ name: "Con páginas" });
  assert.deepEqual([p.written, p.company.live().company.name], [["Con páginas"], "Con páginas"]);
  const broken = await portal(t, { db: p.db, write: async () => { throw new Error("no room"); } });
  await assert.rejects(broken.save({ name: "Sin páginas" }), error => error.status === 503 && error.error.code === "pages_unavailable");
  assert.equal((await p.company.read(p.request)).company.name, "Con páginas");
});

test("a save that loses the race takes its pages away and changes nothing", async t => {
  const p = await portal(t), late = await portal(t, { db: p.db, write: async () => { await p.save({ name: "Primera" }); return { dist: p.company.live().dist, remove: async () => late.removed.push("late") }; } });
  await assert.rejects(late.save({ name: "Segunda" }), { status: 409 });
  assert.deepEqual([late.removed, (await p.company.read(p.request)).company.name], [["late"], "Primera"]);
});

test("the accounts are told the name once, later when they did not answer, and never when they do not take it", async t => {
  const accounts = gateway([null, failed("iam_unavailable"), failed("iam_unavailable"), null, failed("iam_rejected")]), p = await portal(t, { accounts }), times = name => accounts.sent.filter(([, one]) => one === name).length;
  const look = async after => { p.clock.at += after; await p.company.catchUp(); await soon(); };
  await soon();
  assert.equal(p.company.shown().sign_in, "yes");
  await p.save({ name: "Luego" });
  await soon();
  assert.equal(p.company.shown().sign_in, "later");
  // Each failure waits twice the one before: three seconds, and then six.
  const sent = [];
  for (const after of [1000, 2000, 3000, 3000, 60_000]) { await look(after); sent.push(times("Luego")); }
  assert.deepEqual([sent, p.company.shown().sign_in], [[1, 2, 2, 3, 3], "yes"]);
  await p.save({ name: "Rechazado" });
  await look(60_000);
  assert.deepEqual([p.company.shown().sign_in, times("Rechazado")], ["never", 1], "a name that is refused is not sent for ever");
  const older = { ...gateway(), namesCompany: false }, q = await portal(t, { accounts: older });
  assert.equal(q.company.shown().sign_in, "yes", "it has the name of the folder");
  await q.save({ name: "Otra" });
  assert.deepEqual([q.company.shown().sign_in, older.sent], ["never", []]);
  assert.equal((await portal(t)).company.shown().sign_in, null);
});

test("nobody waits for accounts that take the order and do not answer, and the last name is the last that they get", async t => {
  const sent = [], p = await portal(t, { accounts: { namesCompany: true, send: (order, { name }) => new Promise(answer => sent.push([name, answer])) } }), names = () => sent.map(([name]) => name);
  const first = p.company.live().company.name;
  // None of this would end if somebody waited.
  await p.save({ name: "Una" });
  await p.save({ name: "Dos" });
  for (let n = 0; n < 3; n++) { p.clock.at += 60_000; await p.company.catchUp(); }
  assert.deepEqual([names(), p.company.shown().sign_in], [[first], "later"], "one order at a time");
  sent[0][1]({});
  await soon();
  assert.deepEqual([names(), p.company.shown().sign_in], [[first, "Dos"], "later"]);
  sent[1][1]({});
  await soon();
  assert.equal(p.company.shown().sign_in, "yes");
});

test("a look for changes that cannot write its pages holds nobody back, and waits longer each time", async t => {
  let tries = 0, hold = () => {};
  const held = new Promise(resolve => { hold = resolve; });
  const p = await portal(t, { write: async ({ company: { name } }) => { if (name !== "No se puede") return { dist: root, remove: async () => {} }; tries++; if (tries === 1) await held; throw new Error("no room"); } }), root = p.company.base.dist;
  const { company } = await p.company.store.current(), put = (revision, name) => p.company.store.perform("put", { revision, request_id: "server" + revision, company: { ...company, name } }, { ...p.request, actor: SERVER });
  await put(1, "No se puede");
  const look = p.company.catchUp();
  assert.equal(p.company.catchUp(), look, "one look at a time");
  while (!tries) await soon();
  await p.save({ name: "Sin esperar" });
  assert.equal(p.company.live().company.name, "Sin esperar", "the look is still writing");
  hold();
  await assert.rejects(look);
  await p.company.catchUp();
  assert.deepEqual([p.company.live().company.name, tries], ["Sin esperar", 1], "what the look found late does not come back");
  await put(3, "No se puede");
  for (const after of [0, 1000, 2000, 3000, 3000]) { p.clock.at += after; await p.company.catchUp().catch(() => {}); }
  assert.equal(tries, 4);
});

test("only the pages of the last ones stay for who was reading them", async t => {
  const p = await portal(t);
  for (const name of ["Una", "Dos", "Tres", "Cuatro", "Cinco"]) await p.save({ name });
  assert.deepEqual([p.removed, p.company.live().company.name], [["Una", "Dos"], "Cinco"]);
});

test("the portal opens with rows that cannot be read, says which, and the company can be saved again", async t => {
  const db = await testDb(t), first = await portal(t, { db }), set = (key, value) => db.run("UPDATE settings SET value=$2 WHERE key=$1", [key, value]), own = first.company.live().company.name;
  await first.save({ name: "Antes" });
  await first.save({ name: "De ahora" });
  const rows = await db.query("SELECT * FROM settings WHERE key LIKE 'company.%'"), now = JSON.parse(rows.find(row => row.key === "company.current").value), current = "company.current", previous = "company.previous";
  const changed = change => () => set(current, JSON.stringify({ ...now, ...change })), gone = key => () => db.run("DELETE FROM settings WHERE key=$1", [key]);
  const missing = "0".repeat(64);
  // What was done to the rows, the name it opens with, how many versions there are to go back to and what the log says.
  for (const [what, spoil, name, versions, said] of [
    ["nothing", () => {}, "De ahora", 2, ""],
    ["current is not JSON", () => set(current, "{"), own, 2, current],
    ["current is null", () => set(current, "null"), own, 2, current],
    ["current is not there", gone(current), own, 2, current],
    ["current has no menus", changed({ company: { ...now.company, menus: undefined } }), own, 2, current],
    ["current has a name that no page takes", changed({ company: { ...now.company, name: "<b>" } }), own, 2, current],
    ["its folder cannot be read", changed({ folder: 7 }), "De ahora", 2, ""],
    ["its logo is not kept", changed({ company: { ...now.company, logo: { id: missing } } }), "De ahora", 2, "company.logo." + missing],
    ["previous is not JSON", () => set(previous, "{"), "De ahora", 0, previous],
    ["previous is not there", gone(previous), "De ahora", 0, previous],
    ["one of previous is not a version", () => set(previous, JSON.stringify([null, ...JSON.parse(rows.find(row => row.key === previous).value)])), "De ahora", 2, previous],
    ["neither can be read", async () => { await set(current, "{"); await set(previous, "{"); }, own, 0, current + ", " + previous]]) {
    const p = await portal(t, { db, prepare: async () => { await db.run("DELETE FROM settings"); for (const row of rows) await db.run("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,$4)", [row.key, row.value, row.updated_by, row.updated_at]); await spoil(); } });
    const read = await p.company.read(p.request);
    assert.deepEqual([p.company.live().company.name, read.company.name, read.versions.length, p.company.live().id === read.revision], [name, name, versions, true], what);
    assert.equal(p.said.join(" ").endsWith(said) && Boolean(said) === p.said.length > 0, true, what + ": " + p.said);
    if (versions) assert.ok(read.versions.every(one => one.until && one.changed.length), what);
    await p.save({ name: "Corregida" });
    assert.deepEqual([p.company.live().company.name, (await p.company.read(p.request)).versions.length], ["Corregida", versions + 1], what);
    assert.equal((await portal(t, { db })).said.length, 0, what + ": it is mended");
  }
});

test("a word changed in the site folder after the pages were built is in all of them when the portal opens", async t => {
  const works = { singular: "obra", plural: "obras", gender: "f" }, words = p => { const { noun, company } = p.company.live(); return [noun, company.noun]; };
  const p = await portal(t, { built: works });
  assert.deepEqual([p.written.length, words(p), p.company.live().id, p.said], [1, [null, null], 1, []], "the company says «cliente» now");
  await p.company.catchUp();
  await p.save({ menus: (await p.company.read(p.request)).company.menus });
  assert.equal(p.written.length, 1, "once");
  // The word they were built with needs no other pages.
  await p.save({ noun: works });
  assert.deepEqual([p.written.length, words(p), p.company.live().dist], [1, [works, works], p.company.base.dist]);
  // It opens also when they cannot be written, with the ones it has, and goes on trying.
  let room = false;
  const q = await portal(t, { built: works, write: async () => { if (!room) throw new Error("no room"); return { dist: p.company.base.dist, remove: async () => {} }; } });
  assert.deepEqual([words(q), q.said], [[works, null], ["The company in use could not be shown: no room"]]);
  room = true;
  await q.company.catchUp();
  assert.deepEqual(words(q)[0], works, "not before its time");
  q.clock.at += 3000;
  await q.company.catchUp();
  assert.deepEqual(words(q), [null, null]);
});

test("what the server changes is seen by a portal that is running", async t => {
  const p = await portal(t), { company } = await p.company.store.current();
  await p.company.store.perform("put", { revision: 1, request_id: "server", company: { ...company, name: "Del servidor" } }, { ...p.request, actor: SERVER });
  await p.company.catchUp();
  assert.deepEqual([p.turns.at(-1), p.company.live().id], ["Del servidor", 2]);
});
