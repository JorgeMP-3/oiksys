// What the page of the company remembers (public/_frame/v1/company-state.js), with the server pretended.
import test from "node:test";
import assert from "node:assert/strict";
import { createCompany } from "../public/_frame/v1/company-state.js";

const COMPANY = { name: "Empresa Ejemplo", logo: { id: "first", width: 2, height: 1 }, noun: null, menus: { admin: null, studio: ["home"] } };
function start({ saves = [], reads = [], kept = new Map() } = {}) {
  const sent = [], later = [], body = (over = {}) => ({ revision: 1, company: COMPANY, last: null, versions: [], roles: [{ id: "admin", entries: [] }], sign_in: "yes", ...over });
  let loaded = 0;
  const next = (list, otherwise) => { const one = list.shift(); if (one instanceof Error) throw one; return one ?? otherwise; };
  const company = createCompany({ uuid: () => "r1", soon: (run) => later.push(run), saved: () => loaded++, kept: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) },
    read: async () => next(reads, body()), send: async (url, value, method) => { sent.push([method, url, value]); return next(saves); } });
  return { company, sent, later, kept, body, loaded: () => loaded };
}
const conflict = { status: 409, body: { error: { code: "version_conflict", by: "Luis Pardo" } } };

test("a change waits in the tab, and once it is saved the page is loaded again and says it, with the way back", async () => {
  const s = start({ saves: [{ status: 200, body: { revision: 2, company: { ...COMPANY, name: "Sol" } } }] });
  await s.company.start();
  await s.company.save();
  assert.equal(s.sent.length, 0, "nothing to save");
  s.company.change({ name: "Sol" });
  assert.equal(JSON.parse(s.kept.get("company")).draft.name, "Sol");
  await s.company.save();
  assert.deepEqual(s.sent, [["PUT", "/api/company/v1", { revision: 1, request_id: "r1", company: { ...COMPANY, name: "Sol", logo: { id: "first" } } }]]);
  assert.equal(s.loaded(), 1);
  const after = start({ kept: s.kept, reads: [s.body({ revision: 2, company: { ...COMPANY, name: "Sol" } })] });
  await after.company.start();
  assert.deepEqual([after.company.state().done.undo, after.company.parts(), after.kept.size], [1, [], 0]);
});

test("a new logo goes as its picture, and what is not right is not sent", async () => {
  const s = start({ saves: [{ status: 200, body: { revision: 2, company: COMPANY } }] });
  await s.company.start();
  s.company.change({ name: "", logo: { id: "new-1", png: "AAAA", on: "dark", width: 4, height: 2 } });
  await s.company.save();
  assert.deepEqual([s.sent.length, s.company.state().shown], [0, { part: "name", problem: "missing" }]);
  s.company.change({ name: "Sol" });
  await s.company.save();
  assert.deepEqual(s.sent[0][2].company.logo, { png: "AAAA", on: "dark" });
});

test("somebody was first: what they changed is there, what was written stays, and both are said", async () => {
  const theirs = { ...COMPANY, name: "Suya", menus: { ...COMPANY.menus, studio: ["home", "clients"] } };
  const s = start({ saves: [conflict, { status: 200, body: { revision: 3, company: COMPANY } }], reads: [undefined, { revision: 2, company: theirs, last: { by: "Luis Pardo" }, versions: [], roles: [], sign_in: "yes" }] });
  await s.company.start();
  s.company.change({ name: "Mía", noun: { singular: "obra", plural: "obras", gender: "f" } });
  await s.company.save();
  const { problem, draft, saving } = s.company.state();
  assert.deepEqual(problem, { kind: "changed", who: "Luis Pardo", theirs: ["name", "menus"], both: ["name"] });
  assert.deepEqual([draft.name, draft.menus.studio, saving], ["Mía", ["home", "clients"], false]);
  await s.company.save();
  assert.equal(s.sent[1][2].revision, 2, "saving again is of what was read");
});

test("a draft of before somebody else saved comes back joined with what there is, never over it", async () => {
  const kept = new Map([["company", JSON.stringify({ base: COMPANY, revision: 1, draft: { ...COMPANY, name: "Mía" } })]]);
  const s = start({ kept, reads: [{ revision: 2, company: { ...COMPANY, noun: { singular: "obra", plural: "obras", gender: "f" } }, last: { by: "" }, versions: [], roles: [], sign_in: null }] });
  await s.company.start();
  assert.deepEqual([s.company.state().draft.noun.plural, s.company.parts(), s.company.state().problem.theirs], ["obras", ["name"], ["noun"]]);
});

test("an answer that is lost is asked for, never sent again", async () => {
  const s = start({ saves: [new Error("lost")], reads: [undefined, undefined, { revision: 2, company: { ...COMPANY, name: "L’Olivera" }, versions: [] }] });
  await s.company.start();
  s.company.change({ name: "L'Olivera " });
  await s.company.save();
  assert.equal(s.company.state().problem.kind, "unknown");
  await s.company.check();
  assert.equal(s.company.state().problem.kind, "notSaved");
  s.company.state().problem.action = "save";
  await s.company.check();
  assert.deepEqual([s.sent.length, s.loaded()], [1, 1]);
});

test("a name that the accounts do not have yet is asked for once more, and the draft stays", async () => {
  const s = start({ reads: [undefined, undefined].map((_, i) => ({ revision: 1, company: COMPANY, last: null, versions: [], roles: [], sign_in: i ? "yes" : "later" })) });
  await s.company.start();
  assert.equal(s.company.state().server.sign_in, "later");
  s.company.change({ name: "L'Olivera" });
  await s.later[0]();
  assert.deepEqual([s.company.state().server.sign_in, s.company.state().draft.name, s.later.length], ["yes", "L'Olivera", 1]);
});

test("what the server says of a part goes to its place, and the rest is said as it is", async () => {
  const s = start({ saves: [{ status: 422, body: { error: { code: "company_invalid", part: "noun", problem: "invalid" } } }, { status: 503, body: { error: { code: "pages_unavailable" } } }, { status: 422, body: { error: { code: "logo_invalid" } } }] });
  await s.company.start();
  s.company.change({ name: "Sol" });
  await s.company.save();
  assert.deepEqual(s.company.state().shown, { part: "noun", problem: "invalid" });
  for (const kind of ["pages", "logo"]) { await s.company.save(); assert.equal(s.company.state().problem.kind, kind); }
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const other = start({ reads: [Object.assign(new Error(), { status })] });
    await other.company.start();
    assert.equal(other.company.state().kind, kind);
  }
});
