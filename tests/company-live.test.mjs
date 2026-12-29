// The company in use (src/company.mjs): when the pages change, and what is told to the accounts. The writing of the pages is
// pretended here; tests/bff-oidc.test.mjs writes them.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { companyService, SERVER } from "../src/company.mjs";
import { MATRIX } from "../src/installation-roles.mjs";

async function portal(t, { db, accounts = null, write, patience } = {}) {
  const root = await tempDir(t, "company-live-"), turns = [], written = [], removed = [];
  db ??= await testDb(t);
  await mkdir(join(root, "dist"));
  const company = companyService({ db, matrix: MATRIX, dist: join(root, "dist"), accounts, patience, log: () => {}, turned: live => turns.push(live.company.name),
    write: write ?? (async ({ company: { name } }) => { const dist = join(root, "w" + written.length); await mkdir(dist); written.push(name); return { dist, remove: async () => removed.push(name) }; }) });
  await company.open();
  const request = { actor: { id: "one", display_name: "Olmo" }, authorized: async () => true, catalogue: async () => ({ roles: [{ entries: [{ id: "home" }] }] }) };
  const save = async (patch, id = "r" + Math.random()) => { const now = await company.read(request); return company.save({ revision: now.revision, request_id: id, company: { ...now.company, ...patch } }, request); };
  return { company, db, request, save, turns, written, removed };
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
  const accounts = gateway([null, failed("iam_unavailable"), failed("iam_unavailable"), null, failed("iam_rejected")]), p = await portal(t, { accounts });
  assert.equal(p.company.shown().sign_in, "yes");
  await p.save({ name: "Luego" });
  assert.equal(p.company.shown().sign_in, "later");
  await p.company.catchUp();
  await p.company.catchUp();
  await p.company.catchUp();
  assert.deepEqual([p.company.shown().sign_in, accounts.sent.filter(([, name]) => name === "Luego").length], ["yes", 3]);
  await p.save({ name: "Rechazado" });
  await p.company.catchUp();
  assert.deepEqual([p.company.shown().sign_in, accounts.sent.filter(([, name]) => name === "Rechazado").length], ["never", 1], "a name that is refused is not sent for ever");
  const older = { ...gateway(), namesCompany: false }, q = await portal(t, { accounts: older });
  assert.equal(q.company.shown().sign_in, "yes", "it has the name of the folder");
  await q.save({ name: "Otra" });
  assert.deepEqual([q.company.shown().sign_in, older.sent], ["never", []]);
  assert.equal((await portal(t)).company.shown().sign_in, null);
});

test("whoever saves does not wait for accounts that hang", async t => {
  let answer;
  const p = await portal(t, { patience: 20, accounts: { namesCompany: true, send: () => new Promise(resolve => { answer = resolve; }) } });
  await p.save({ name: "Espera" });
  assert.equal(p.company.shown().sign_in, "later");
  answer({});
  await new Promise(setImmediate);
  assert.equal(p.company.shown().sign_in, "yes");
});

test("what the server changes is seen by a portal that is running", async t => {
  const p = await portal(t), { company } = await p.company.store.current();
  await p.company.store.perform("put", { revision: 1, request_id: "server", company: { ...company, name: "Del servidor" } }, { ...p.request, actor: SERVER });
  await p.company.catchUp();
  assert.deepEqual([p.turns.at(-1), p.company.live().id], ["Del servidor", 2]);
});
