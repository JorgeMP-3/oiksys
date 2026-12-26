// What «Tu empresa» remembers (public/_frame/v1/company-state.js), with the server pretended.
import test from "node:test";
import assert from "node:assert/strict";
import { createCompany, ENTRY } from "../public/_frame/v1/company-state.js";

const COMPANY = { name: "Empresa Ejemplo", logo: { id: "first", src: "/x.svg", width: 2, height: 1, on: "any" }, colour: null, noun: null, roles: { admin: { label: "Administrador", menu: ["home"] }, studio: { label: "Estudio", menu: ["home"] } }, off: [] };
function start({ saves = [], reads = [] } = {}) {
  const kept = new Map(), sent = [], body = (over = {}) => ({ revision: 1, company: COMPANY, last: null, versions: [], people: [], entries: [], ...over });
  const clock = { now: 0 };
  let saved = 0, previews = 0;
  const company = createCompany({ wait: 0, now: () => clock.now, uuid: () => "r1", saved: () => saved++, address: { search: () => "", push: () => {} }, drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => (value ? kept.set(key, value) : kept.delete(key)) },
    read: async () => { const next = reads.shift(); if (next instanceof Error) throw next; return next ?? body(); },
    send: async (url, value, method) => { if (url.endsWith("/preview")) { previews++; return { status: 200, body: { id: `p${previews}` } }; } sent.push([method, url, value]); const next = saves.shift(); if (next instanceof Error) throw next; return next; } });
  return { company, sent, kept, reads, clock, body, saved: () => saved, previews: () => previews };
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

const conflict = { status: 409, body: { error: { code: "version_conflict", by: "Luis Pardo" } } };
test("somebody was first: their company is the one that counts, and what was written stays", async () => {
  const s = start({ saves: [conflict] });
  await s.company.start();
  s.company.change({ name: "Sol" });
  await s.company.save();
  const { problem, draft, saving } = s.company.state();
  assert.deepEqual([problem.kind, problem.who, draft.name, saving], ["changed", "Luis Pardo", "Sol", false]);
  assert.equal(s.saved(), 1, "what is around the page says the company of now");
  const back = start({ saves: [conflict] });
  await back.company.start();
  await back.company.back(1);
  assert.equal(back.company.state().problem.action, "back");
});

test("saving again after somebody else keeps what they changed, and says first what the two did", async () => {
  const s = start({ saves: [conflict, conflict] }), theirs = { ...COMPANY, name: "Luna", colour: "#14532d", off: ["crm"] };
  s.reads.push(s.body(), s.body({ revision: 2, company: theirs }), s.body({ revision: 3, company: { ...theirs, noun: { singular: "obra", plural: "obras", gender: "f" } } }));
  await s.company.start();
  s.company.change({ name: "Sol" });
  await s.company.save();
  assert.deepEqual([s.company.state().problem.parts, s.company.parts(), s.company.both()], [["name", "colour", "applications"], ["name"], [{ part: "name", who: "Luis Pardo" }]]);
  // Another change does not take away what is still to be read, nor does coming back to the page.
  s.company.changeRole("studio", { label: "Taller" });
  assert.deepEqual([s.company.state().problem, s.company.both().length, JSON.parse(s.kept.get("company")).both.length], [null, 1, 1]);
  await s.company.save();
  const [, , { revision, company }] = s.sent[1];
  assert.deepEqual([revision, company.name, company.colour, company.off], [2, "Sol", "#14532d", ["crm"]]);
  assert.deepEqual([s.company.both().length, s.company.state().draft.noun.singular], [1, "obra"], "a third person, and the first one is still to be read");
  s.company.keepTheirs(s.company.both()[0]);
  assert.deepEqual([s.company.state().draft.name, s.company.both(), s.company.parts()], ["Luna", [], ["roles"]]);
});

test("what was left half way goes over the company of today, with the role an upgrade brought", async () => {
  const roles = { ...COMPANY.roles, night: { label: "Noche", menu: null } }, s = start();
  s.reads.push(s.body({ company: { ...COMPANY, roles } }));
  s.kept.set("company", JSON.stringify({ base: COMPANY, draft: { ...COMPANY, name: "Sol" } }));
  await s.company.start();
  assert.deepEqual([s.company.state().draft.name, s.company.state().draft.roles.night.label, s.company.parts(), s.company.both()], ["Sol", "Noche", ["name"], []]);
  const old = start();
  old.kept.set("company", JSON.stringify({ revision: 1, draft: { ...COMPANY, name: "Sol" } }));
  await old.company.start();
  assert.deepEqual([old.company.parts(), old.kept.size], [[], 0], "of a tab from before this, nothing");
});

test("an answer that is lost and somebody else's change are not taken for a save", async () => {
  for (const [now, done, name] of [[{ ...COMPANY, name: "Sol" }, "save", "Sol"], [{ ...COMPANY, name: "Luna" }, undefined, "Sol"], [{ ...COMPANY, name: "Sol", colour: "#14532d" }, "save", "Sol"]]) {
    const s = start({ saves: [new Error("lost")] });
    s.reads.push(s.body(), s.body({ revision: 2, company: now, last: { by: "Luis Pardo" }, versions: [{ id: 1, parts: ["name"] }] }));
    await s.company.start();
    s.company.change({ name: "Sol" });
    await s.company.save();
    await s.company.check();
    assert.deepEqual([s.company.state().done?.action, s.company.state().draft.name, s.company.parts()], [done, name, done ? [] : ["name"]]);
    if (!done) assert.deepEqual([s.company.state().problem.who, s.company.both()], ["Luis Pardo", [{ part: "name", who: "Luis Pardo" }]]);
  }
});

test("a logo that is being tried is seen where it goes: at sign-in, and only there", async () => {
  const s = start(), as = () => s.company.state().as;
  await s.company.start();
  assert.equal(as(), "admin");
  s.company.change({ logo: null });
  assert.equal(as(), ENTRY);
  s.company.go("words");
  assert.equal(as(), "admin", "the word is not on the sign-in page");
  s.company.lookAs("studio");
  s.company.go("roles");
  assert.equal(as(), "studio");
});

test("a preview the server no longer has is asked for again, unless it was just made", async () => {
  const s = start(), wait = () => new Promise((done) => setTimeout(done, 5));
  await s.company.start();
  await wait();
  s.company.previewLost();
  assert.equal(s.company.state().previewDown, true);
  s.clock.now += 300_000;
  s.company.previewLost();
  await wait();
  assert.deepEqual([s.company.state().previewDown, s.previews()], [false, 2]);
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
