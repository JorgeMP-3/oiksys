// What «Tu empresa» remembers (public/_frame/v1/company-state.js), with the server pretended.
import test from "node:test";
import assert from "node:assert/strict";
import { createCompany } from "../public/_frame/v1/company-state.js";

const COMPANY = { name: "Empresa Ejemplo", logo: { id: "first", src: "/x.svg", width: 2, height: 1, on: "any" }, colour: null, noun: null, roles: { admin: { label: "Administrador", menu: ["home"] }, studio: { label: "Estudio", menu: ["home"] } }, off: [] };
function start({ saves = [], reads = [] } = {}) {
  const kept = new Map(), sent = [], body = (over = {}) => ({ revision: 1, company: COMPANY, last: null, versions: [], people: [], entries: [], ...over });
  let saved = 0;
  const company = createCompany({ wait: 0, uuid: () => "r1", saved: () => saved++, address: { search: () => "", push: () => {} }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) },
    read: async () => { const next = reads.shift(); if (next instanceof Error) throw next; return next ?? body(); },
    send: async (url, value, method) => { if (url.endsWith("/preview")) return { status: 200, body: { id: "p1" } }; sent.push([method, url, value]); const next = saves.shift(); if (next instanceof Error) throw next; return next; } });
  return { company, sent, kept, body, saved: () => saved };
}

test("a change waits to be saved, is kept in the tab, and saving sends only what a logo is", async () => {
  const s = start({ saves: [{ status: 200, body: { revision: 2, company: { ...COMPANY, name: "Sol" }, versions: [{ id: 1, parts: ["name"] }], people: [], entries: [] } }] });
  await s.company.start();
  assert.deepEqual(s.company.parts(), []);
  await s.company.save();
  assert.equal(s.sent.length, 0, "nothing to save");
  s.company.change({ name: "Sol" });
  assert.deepEqual(s.company.parts(), ["name"]);
  assert.equal(JSON.parse(s.kept.get("company")).draft.name, "Sol");
  await s.company.save();
  assert.deepEqual(s.sent, [["PUT", "/api/company/v1", { revision: 1, request_id: "r1", company: { ...COMPANY, name: "Sol", logo: { id: "first" } } }]]);
  assert.equal(s.saved(), 1);
  assert.deepEqual([s.company.parts(), s.company.state().done.undo, s.kept.size], [[], 1, 0]);
});

test("what is not right is not sent: it opens where it is", async () => {
  const s = start();
  await s.company.start();
  s.company.changeRole("studio", { label: "" });
  await s.company.save();
  assert.equal(s.sent.length, 0);
  assert.deepEqual([s.company.state().view, s.company.state().role, s.company.state().shown.problem], ["roles", "studio", "missing"]);
});

test("somebody was first: their company is the one that counts, and what was written stays", async () => {
  const s = start({ saves: [{ status: 409, body: { error: { code: "version_conflict", by: "Luis Pardo" } } }] });
  await s.company.start();
  s.company.change({ name: "Sol" });
  await s.company.save();
  const { problem, draft, saving } = s.company.state();
  assert.deepEqual([problem.kind, problem.who, draft.name, saving], ["changed", "Luis Pardo", "Sol", false]);
});

test("an answer that is lost is asked for, never sent again", async () => {
  const s = start({ saves: [new Error("lost"), new Error("lost")] });
  await s.company.start();
  s.company.change({ name: "Sol" });
  await s.company.save();
  assert.equal(s.company.state().problem.kind, "unknown");
  await s.company.check();
  assert.equal(s.company.state().problem.kind, "lost");
  assert.deepEqual([s.sent.length, s.company.state().draft.name], [1, "Sol"]);
});

test("whoever does not administer, and a server that does not answer, are said apart", async () => {
  for (const [status, kind] of [[403, "denied"], [503, "down"]]) {
    const s = start({ reads: [Object.assign(new Error(), { status })] });
    await s.company.start();
    assert.equal(s.company.state().kind, kind);
  }
});
