import assert from "node:assert/strict";
import test from "node:test";
import { bff, ANA } from "../test-support/tools.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { accessOf, authorIn, blocks, canRead, failure, inbox, nameOf, pagerSteps, project, ref, said, shown, splitBody } from "../public/_frame/v1/issues-model.js";

const PLANE = "empresa-ejemplo/plane", PORTAL = "empresa-ejemplo/portal";
const TEXTS = { down: "No responde.", failed: "No se pudo." };

test("the model: failures, sentences, filter, pager, foot of the body and Markdown as blocks", () => {
  assert.deepEqual([401, 403, 0, undefined, 500, 503, 400, 409, 422].map(failure), ["down", "denied", "down", "down", "down", "down", "failed", "failed", "failed"]);
  // Only a sentence of the module is shown; a code or nothing gets the page's own text.
  assert.equal(said(422, { error: "El título es obligatorio." }, TEXTS), "El título es obligatorio.");
  assert.deepEqual([said(503, { error: "unavailable" }, TEXTS), said(0, {}, TEXTS), said(400, { error: "bad_request" }, TEXTS), said(400, { error: { code: "x y" } }, TEXTS), said(502, null, TEXTS)],
    ["No responde.", "No responde.", "No se pudo.", "No se pudo.", "No responde."]);
  const names = { [PLANE]: "Plane" };
  assert.deepEqual([project(PLANE, names), project("a/otro", names), project(undefined, names), project("toString", names), ref({ repo: PLANE, number: 10 }, names)], ["Plane", "otro", "", "", "Plane #10"]);
  const items = [{ number: 1, state: "open" }, { number: 2, state: "closed" }, { number: 3, state: "unavailable" }];
  assert.deepEqual([shown(items, "open").map((i) => i.number), shown(items, "all").map((i) => i.number), shown(undefined, "all")], [[1], [1, 2, 3], []]);
  assert.deepEqual([pagerSteps(0, null), pagerSteps(0, 20), pagerSteps(20, 40), pagerSteps(10, null), pagerSteps(0, undefined)], [[], [["next", 20]], [["previous", 0], ["next", 40]], [["previous", 0]], []]);
  assert.deepEqual(splitBody("Qué pasa\n\n---\nCreada desde https://x por Ana Ruiz · 00000000-0000-4000-8000-000000000001."), { text: "Qué pasa", author: "Ana Ruiz", authorId: "00000000-0000-4000-8000-000000000001" });
  assert.deepEqual(splitBody("Otra\n---\nCreada desde x por ana@example.com."), { text: "Otra", author: "ana@example.com", authorId: null });
  assert.deepEqual([splitBody("Sin pie"), splitBody(null)], [{ text: "Sin pie", author: null, authorId: null }, { text: "", author: null, authorId: null }]);
  assert.deepEqual(blocks("Hola\nmundo\n\n## Pasos\n1. uno\n2. dos\n- a\n```\n<b>x</b>\n```\nfin"),
    [{ type: "p", text: "Hola\nmundo" }, { type: "h", text: "Pasos" }, { type: "ol", items: ["uno", "dos", "a"] }, { type: "code", text: "<b>x</b>" }, { type: "p", text: "fin" }]);
});

test("the model of whoever administers: reading, to be shared, access, names and who it is shared with", () => {
  const grant = { repo: PLANE, number: 4 };
  assert.deepEqual([canRead({ admin: true, grants: [] }, grant), canRead({ admin: false, grants: [grant] }, grant), canRead({ admin: false, grants: [{ repo: PLANE, number: 5 }] }, grant), canRead(null, grant)], [true, true, false, false]);
  const admin = { users: [{ id: "a", label: "Ana", active: true, createRepos: [PLANE], grants: [{ repo: PLANE, number: 1 }] }, { id: "b", label: "Luis", active: true, createRepos: [], grants: [] }, { id: "c", label: "Eva", active: false, createRepos: [PLANE], grants: [] }],
    activity: [{ action: "issue.created", actor: "b", repo: PLANE, number: 3 }, { action: "issue.created", actor: "b", repo: PLANE, number: 3 }, { action: "issue.created", actor: "a", repo: PLANE, number: 1 },
      { action: "issue.created", actor: "fuera", repo: PLANE, number: 9 }, { action: "issue.grant", actor: "a", target: "b", repo: PLANE, number: 8 }] };
  // Once per author and incidence; not what its author already reads, nor of who is no longer there.
  assert.deepEqual(inbox(admin).map((entry) => [entry.actor, entry.number]), [["b", 3]]);
  assert.deepEqual(admin.users.map(accessOf), ["create", "read", "none"]);
  assert.deepEqual([nameOf("a", admin), nameOf("z", admin, [{ id: "z", display_name: "Zoe" }]), nameOf("nadie", admin), nameOf("a", null)], ["Ana", "Zoe", "nadie", "a"]);
  assert.deepEqual([authorIn(admin, { author: "Otra", authorId: "b" })?.id, authorIn(admin, { author: "Ana", authorId: null })?.id, authorIn(admin, { author: "Nadie", authorId: null }), authorIn(admin, { author: null }), authorIn(null, { author: "Ana" })], ["b", "a", null, null, null]);
});

test("/next/incidencias/ asks for a session and leads to the problems of Ayuda, with what the person wrote behind", async (t) => {
  assert.equal(PAGES.incidencias, "/next/incidencias/");
  const on = await bff(t, { buildPages: true });
  const cookie = await on.signIn(ANA);
  const noSession = await on.request("/next/incidencias/", undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fincidencias%2F"]);
  const served = await on.request("/next/incidencias/?repo=x", cookie, { redirect: "manual" });
  assert.deepEqual([served.status, served.headers.get("location")], [302, "/next/guias/?repo=x&ver=problemas"]);
  for (const name of ["help.js", "help-view.js", "help-state.js"]) assert.doesNotMatch(await (await on.request("/_frame/v1/" + name, cookie)).text(), /innerHTML|insertAdjacentHTML|outerHTML/, "the text goes in as text");
  // The usual address leads here, with whatever the person wrote after it.
  const usual = await on.request("/incidencias/?repo=x", cookie, { redirect: "manual" });
  assert.deepEqual([usual.status, usual.headers.get("location")], [302, "/next/incidencias/?repo=x"]);
});
