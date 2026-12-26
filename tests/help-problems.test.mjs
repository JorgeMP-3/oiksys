// The problems of Ayuda, as the module `issues` gives them: its four states, its pages of twenty, the moments when one of
// its reads fails, and its own sentences. What Incidencias said before, said here too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHelp } from "../public/_frame/v1/help-state.js";
import { groupOf, guidesFor, hasOf, meantBy } from "../public/_frame/v1/help-model.js";
import T from "../public/_frame/v1/es-help.js";

const REPO = "ejemplo/portal", failing = (status) => Object.assign(new Error("no"), { status });
const problem = (number, state = "open") => ({ repo: REPO, number, title: `Problema ${number}`, state, updatedAt: "2026-12-20T10:00:00Z" });
const administration = (over = {}) => ({ users: [{ id: "ana", label: "Ana", active: true, createRepos: [REPO], grants: [], revision: 1 }], repositories: [REPO], pending: [], requests: [], activity: [], ...over });

/** The module, in memory: what it has, twenty by twenty, and `broken`, what does not answer now. */
function page({ items = [], admin = null, search = "", write = () => ({ status: 200, body: {} }), createRepos = [REPO] } = {}) {
  const broken = new Map(), asked = [], place = { search }, module = { items, admin, createRepos };
  const read = async (url) => {
    const { pathname, searchParams } = new URL(url, "http://example.invalid"), path = pathname.replace("/api/issues/", "");
    asked.push(path);
    const key = path === "issues" ? `issues ${searchParams.get("offset")}` : path;
    if (broken.has(key)) throw failing(broken.get(key));
    if (path === "me") return { id: "ana", label: "Ana", admin: Boolean(module.admin), createRepos: module.createRepos, grants: module.items.map(({ repo, number }) => ({ repo, number })) };
    if (path === "issues") { const from = Number(searchParams.get("offset")); return { items: module.items.slice(from, from + 20), nextOffset: from + 20 < module.items.length ? from + 20 : null }; }
    if (path === "admin") return module.admin;
    if (path === "/api/admin/people") return { users: [{ id: "ana", display_name: "Ana" }, { id: "luis", display_name: "Luis" }, { id: "fuera", display_name: "De fuera", is_guest: true }] };
    return { ...module.items.find((item) => item.number === Number(searchParams.get("number"))), body: "Texto" };
  };
  const help = createHelp({ read, send: async (url, body) => write(url, body), offered: ["guides", "problems"], uuid: () => "one",
    address: { search: () => place.search, push: (query) => { place.search = query; }, replace: (query) => { place.search = query; } }, drafts: { get: () => null, set() {} } });
  return { help, module, broken, asked, place };
}
const numbers = (help) => help.state().list.items.map((item) => item.number);

test("one that moved, or that cannot be read, is never said to be solved", () => {
  assert.deepEqual(["open", "closed", "moved", "unavailable", "something-new"].map(groupOf), ["open", "closed", "other", "other", "other"]);
  assert.deepEqual([T.problems.states.moved, T.problems.states.unavailable], ["Movido", "No disponible"]);
  assert.equal(T.problems.groups.other, "Otros");
});

test("reading again by itself keeps the pages that were open", async () => {
  const { help, module, broken } = page({ items: Array.from({ length: 45 }, (_, i) => problem(i + 1)) });
  await help.load();
  await help.more();
  assert.equal(numbers(help).length, 40);
  module.items[30] = problem(31, "closed");
  await help.load({ quiet: true });
  assert.deepEqual([numbers(help).length, help.state().list.next, help.state().list.items[30].state], [40, 40, "closed"], "all that was in view, and as it is now");
  broken.set("issues 20", 503);
  await help.load({ quiet: true });
  assert.deepEqual([numbers(help).length, help.state().list.part], [40, true], "a page that does not come does not take the rest away");
  broken.clear();
  // «Ver más» pressed while it reads again: neither of the two undoes the other.
  await Promise.all([help.load({ quiet: true }), help.more()]);
  assert.deepEqual([numbers(help).length, help.state().list.next], [45, null]);
});

test("while there are more to read, the number says «al menos»", async () => {
  const { help, module } = page({ items: Array.from({ length: 21 }, (_, i) => problem(i + 1)) });
  await help.load();
  assert.equal(help.count(), "al menos 20");
  await help.more();
  assert.equal(help.count(), 21);
  module.items = [];
  await help.load({ quiet: true });
  assert.equal(help.count(), 0);
});

test("a list that could not be read is not an empty one", async () => {
  const { help, broken } = page({ items: [problem(1)] });
  broken.set("issues 0", 503);
  await help.load();
  assert.deepEqual([help.state().list.kind, help.state().list.unread], ["ready", true], "who may tell one still may");
  broken.clear();
  await help.load();
  assert.deepEqual([numbers(help), help.state().list.unread ?? false, help.state().list.part ?? false], [[1], false, false]);
});

test("the part of who administers says that it could not be read, and is asked for again", async () => {
  const { help, broken } = page({ admin: administration() });
  broken.set("admin", 503);
  await help.load();
  assert.deepEqual([help.state().admin, help.state().adminDown], [null, true]);
  broken.clear();
  broken.set("/api/admin/people", 503);
  await help.loadAdmin();
  assert.deepEqual([help.state().adminDown, help.state().admin.users.length, help.state().team], [false, 1, null], "a team that did not come is not an empty team");
  broken.clear();
  await help.loadAdmin();
  assert.deepEqual(help.state().team.map((one) => one.id), ["ana", "luis"]);
});

test("the module's own sentence is said, and a code never is", async () => {
  let answer = { status: 502, body: { error: "GitHub no ha respondido. Vuelve a intentarlo en unos minutos." } };
  const { help } = page({ items: [problem(1)], admin: administration(), write: () => answer });
  await help.load();
  help.tell({ title: "Algo" });
  await help.submit("");
  assert.deepEqual([help.state().form.problem, help.state().form.said], ["failed", "GitHub no ha respondido. Vuelve a intentarlo en unos minutos."]);
  help.write({ title: "Algo más" });
  assert.equal(help.state().form.said, null, "and it leaves when something changes");
  await help.drop("one@example.com");
  assert.equal(help.state().problem.said, "GitHub no ha respondido. Vuelve a intentarlo en unos minutos.");
  answer = { status: 503, body: { error: "unavailable" } };
  await help.submit("");
  await help.drop("one@example.com");
  assert.deepEqual([help.state().form.said, help.state().problem.said ?? null], [null, null]);
});

test("what was told says which one it is", async () => {
  const { help } = page({ write: () => ({ status: 201, body: { repo: REPO, number: 12 } }) });
  await help.load();
  help.tell({ title: "No guarda" });
  await help.submit("");
  assert.equal(help.state().done.title, "portal #12 · No guarda");
});

test("who loses the permission while writing stops having the button", async () => {
  const { help, module } = page({ write: () => ({ status: 403, body: { error: "Sin permiso." } }) });
  await help.load();
  assert.equal(help.mayTell(), true);
  help.tell({ title: "Algo" });
  module.createRepos = [];
  await help.submit("");
  assert.deepEqual([help.state().form.problem, help.state().form.title, help.mayTell()], ["denied", "Algo", false]);
  const { help: out, broken } = page();
  broken.set("me", 403);
  await out.load();
  assert.deepEqual([out.state().list.kind, out.mayTell()], ["denied", false]);
});

test("after a long while away nothing stays that could not be read again, but what is being written", async () => {
  for (const [what, status, sure, left] of [["me", 503, true, "down"], ["issues 0", 503, true, "down"], ["me", 403, false, "denied"], ["me", 503, false, "ready"], ["issues 0", 503, false, "ready"]]) {
    const { help, broken } = page({ items: [problem(1)], admin: administration(), search: `?ver=problemas&abrir=${REPO}/1` });
    await help.load();
    help.tell();
    help.write({ title: "No guarda" });
    broken.set(what, status).set("issue", status);
    await help.fresh(sure);
    const { list, admin, team, item, form } = help.state(), stays = left === "ready";
    assert.deepEqual([list.kind, list.items.length, Boolean(admin), Boolean(team), form.title], [left, stays ? 1 : 0, stays, stays, "No guarda"], `${what} ${status} ${sure}`);
    if (sure) assert.deepEqual([item.kind, item.title], ["down", undefined]);
  }
  // What only who administers sees goes too when it alone cannot be read, and what was just done names nobody.
  const { help, broken } = page({ items: [problem(1)], admin: administration({ requests: [] }) });
  await help.load();
  await help.share("ana", problem(1), "Ana");
  assert.equal(help.state().done.title, "Ana");
  broken.set("admin", 503);
  await help.fresh();
  assert.deepEqual([Boolean(help.state().admin), help.state().adminDown, help.state().done.title], [true, true, "Ana"]);
  await help.fresh(true);
  assert.deepEqual([help.state().admin, help.state().adminDown, help.state().done], [null, true, null]);
});

test("whoever stops administering the problems is left without what only who administers sees", async () => {
  const { help, module } = page({ items: [problem(1)], admin: administration(), search: "?ver=problemas&abrir=actividad" });
  await help.load();
  assert.equal(help.administers(), "ready");
  module.admin = null;
  await help.fresh();
  assert.deepEqual([help.administers(), help.state().admin, help.state().team, numbers(help)], ["denied", null, null, [1]]);
});

test("the pages of who administers never stay loading for who does not", async () => {
  const { help } = page({ search: "?ver=problemas&abrir=actividad" });
  assert.equal(help.administers(), "loading");
  await help.load();
  assert.equal(help.administers(), "denied");
  const { help: down, broken } = page({ admin: administration() });
  broken.set("admin", 503);
  await down.load();
  assert.equal(down.administers(), "down");
  broken.clear();
  await down.loadAdmin();
  assert.equal(down.administers(), "ready");
  const { help: closed, broken: all } = page();
  all.set("me", 503);
  await closed.load();
  assert.equal(closed.administers(), "down");
});

test("«#admin» still leads to what who administers has to do", () => {
  assert.deepEqual(meantBy("#admin"), { ver: "problemas", abrir: null, at: "admin" });
});

test("an answer and a recording with the same name are two guides", () => {
  const about = { guides: [{ id: "plane", group: "plane", title: "Encuentra tu proyecto", about: "", steps: [] }], tools: { plane: "Plane" } };
  const all = guidesFor(about, hasOf({ notes: ["connect_plane"] }, about)).flatMap((group) => group.items);
  assert.equal(new Set(all.map((guide) => guide.id)).size, all.length);
  assert.equal(all.find((guide) => guide.id === meantBy("#v-plane").abrir).title, "Encuentra tu proyecto", "the address of before opens what it opened");
});
