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

/** The module, in memory: what it has, twenty by twenty; `broken`, what does not answer now, `slow`, what takes long, and `held`, what waits one by one. */
function page({ items = [], admin = null, search = "", write = () => ({ status: 200, body: {} }), createRepos = [REPO], slow = new Map(), held = () => null } = {}) {
  const broken = new Map(), asked = [], place = { search }, module = { items, admin, createRepos };
  const read = async (url) => {
    const { pathname, searchParams } = new URL(url, "http://example.invalid"), path = pathname.replace("/api/issues/", "");
    asked.push(path);
    // What it answers is what there is when it is asked, however long it takes to arrive.
    const key = path === "issues" ? `issues ${searchParams.get("offset")}` : path, { admin: known } = module;
    await (slow.get(key) ?? held(path));
    if (broken.has(key)) throw failing(broken.get(key));
    if (path === "me") return { id: "ana", label: "Ana", admin: Boolean(module.admin), createRepos: module.createRepos, grants: module.items.map(({ repo, number }) => ({ repo, number })) };
    if (path === "issues") { const from = Number(searchParams.get("offset")); return { items: module.items.slice(from, from + 20), nextOffset: from + 20 < module.items.length ? from + 20 : null }; }
    if (path === "admin") return known;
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
  let answer = { status: 400, body: { error: "Revisa el título y la descripción." } };
  const { help } = page({ items: [problem(1)], admin: administration({ pending: [{ email: "one@example.com", createRepos: [], grants: [] }] }), write: () => answer });
  await help.load();
  help.tell({ title: "Algo" });
  await help.submit("");
  assert.deepEqual([help.state().form.problem, help.state().form.said], ["failed", "Revisa el título y la descripción."]);
  help.write({ title: "Algo más" });
  assert.equal(help.state().form.said, null, "and it leaves when something changes");
  await help.drop("one@example.com");
  assert.equal(help.state().problem.said, "Revisa el título y la descripción.");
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

test("what was said of the last thing goes with the next one, and stays where it leads", async () => {
  const { help } = page({ items: [problem(1), problem(2)], admin: administration(), write: () => ({ status: 201, body: { repo: REPO, number: 1 } }) });
  await help.load();
  const told = async (view) => { help.go({ ver: view, abrir: null }); help.tell(); help.write({ title: "No guarda" }); await help.submit(""); return help.state().done?.action; }, said = () => help.state().done?.action ?? null;
  assert.equal(await told(null), "tell", "it leads to the problems, and says it there");
  assert.equal(help.state().view, "problems");
  help.go({ abrir: `${REPO}/1` });
  assert.equal(said(), null, "another one is open: it would be over it");
  await told("problemas");
  help.go({ buscar: "x" }, { replace: true });
  assert.equal(said(), "tell", "looking for something is not leaving it");
  help.go({ ver: null });
  assert.equal(said(), null, "another view");
  await told("problemas");
  help.moved();
  assert.equal(said(), null, "going back");
  await help.share("ana", problem(1), "Ana");
  help.go({ abrir: "persona-ana" }, { told: true });
  assert.equal(said(), "share", "it leads there");
  help.go({ abrir: null });
  assert.equal(said(), "share", "closing it opens nothing");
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

test("what somebody else changes in the permissions is not undone by saving others", async () => {
  const ANA = { id: "ana", label: "Ana", active: true, createRepos: [REPO], grants: [], revision: 1 }, OTHER = "ejemplo/plane", sent = [];
  let help, module, refuse = false;
  // The module: it takes only what was decided over the last revision.
  const write = (url, body) => {
    sent.push(body);
    const { users } = module.admin, user = users.find((one) => one.id === body.id);
    if (refuse) return { status: 503, body: { error: "unavailable" } };
    if (body.revision !== user.revision) return { status: 409, body: { error: "Los permisos han cambiado. Recarga el panel." } };
    module.admin = { ...module.admin, users: [{ ...user, active: body.active, createRepos: body.createRepos, revision: user.revision + 1 }] };
    return { status: 200, body: {} };
  };
  const elsewhere = (change) => { const [user] = module.admin.users; module.admin = { ...module.admin, users: [{ ...user, ...change, revision: user.revision + 1 }] }; };
  const now = () => { const [{ active, createRepos }] = module.admin.users; return { active, createRepos }; }, shown = () => [help.ticked("ana"), help.ticked("ana", REPO), help.ticked("ana", OTHER)];
  const start = async () => { ({ help, module } = page({ admin: administration({ users: [ANA], repositories: [REPO, OTHER] }), search: "?ver=problemas&abrir=persona-ana", write })); await help.load(); };
  // Read again meanwhile: what the other took away is seen, and what is changed here stays.
  await start();
  help.pick("ana", true, OTHER);
  elsewhere({ active: false });
  await help.load({ quiet: true });
  assert.deepEqual(shown(), [false, true, true]);
  assert.equal(await help.allow("ana"), true);
  assert.deepEqual([now(), shown(), help.state().picked], [{ active: false, createRepos: [REPO, OTHER] }, [false, true, true], null]);
  // Not read again yet: the module says no, and the next time it goes over what there is.
  await start();
  help.pick("ana", false, REPO);
  elsewhere({ active: false });
  const seen = [], stop = help.subscribe(() => help.state().problem && seen.push(shown()));
  assert.equal(await help.allow("ana"), false);
  stop();
  assert.deepEqual(seen, [[false, false, false]], "it is said to look at them once they are the ones there are now");
  assert.deepEqual([help.state().problem.kind, shown(), now()], ["changed", [false, false, false], { active: false, createRepos: [REPO] }]);
  await help.allow("ana");
  assert.deepEqual(now(), { active: false, createRepos: [] });
  // Ticked and unticked again, it is as it was: what somebody else does with it is seen.
  await start();
  help.pick("ana", false);
  help.pick("ana", true);
  elsewhere({ active: false });
  await help.load({ quiet: true });
  assert.equal(help.ticked("ana"), false);
  // A failure takes nothing of it, and leaving the person does.
  help.pick("ana", true, OTHER);
  refuse = true;
  await help.allow("ana");
  assert.deepEqual(shown(), [false, true, true]);
  help.go({ abrir: null });
  assert.equal(help.state().picked, null);
});

test("the answer of one person is never said as if it were of the next, and holds nothing back there", async () => {
  const person = (id, label) => ({ id, label, active: true, createRepos: [REPO], grants: [], revision: 1 }), CHANGED = { status: 409, body: { error: "Los permisos han cambiado. Recarga el panel." } }, YES = { status: 200, body: {} };
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
  /** On the page of Ana, with what is sent waiting until it is answered, and the reads that `slow` names until they are let go. */
  const start = async () => {
    const sent = [], slow = new Map(), made = page({ items: [problem(1), problem(2)], admin: administration({ users: [person("ana", "Ana"), person("luis", "Luis")] }), search: "?ver=problemas&abrir=persona-ana", slow, write: (url, body) => new Promise((answer) => sent.push({ body, answer })) });
    await made.help.load();
    return { ...made, sent, slow };
  };
  const said = ({ problem: beside, done }) => [beside?.kind ?? null, done && [done.title, done.problem?.kind ?? null]];

  // It says no, and while the page reads what there is now they go to somebody else.
  let { help, sent, slow } = await start(), free;
  help.pick("ana", false);
  const first = help.allow("ana");
  slow.set("admin", new Promise((go) => { free = go; }));
  sent[0].answer(CHANGED);
  await settle();
  help.go({ abrir: "persona-luis" });
  assert.equal(help.state().busy, null, "the button of the next one is not waiting for the one before");
  help.pick("luis", false);
  slow.clear();
  const second = help.allow("luis");
  free();
  assert.equal(await first, false);
  assert.deepEqual([said(help.state()), help.state().busy], [[null, ["Ana", "changed"]], "person"], "it says whose it is, and the other one is still being saved");
  // What was sent is of each of them, and only what was changed in their own page.
  assert.deepEqual(sent.map(({ body }) => [body.id, body.label, body.active, body.revision]), [["ana", "Ana", false, 1], ["luis", "Luis", false, 1]]);
  sent[1].answer(YES);
  assert.equal(await second, true);
  assert.deepEqual([said(help.state()), help.state().busy], [[null, ["Luis", null]], null]);

  // Whoever stays, or is back there when it comes, reads it beside the button.
  for (const away of [false, true]) {
    ({ help, sent } = await start());
    help.pick("ana", false);
    const saving = help.allow("ana");
    if (away) { help.go({ abrir: "persona-luis" }); help.go({ abrir: "persona-ana" }); }
    sent[0].answer(CHANGED);
    await saving;
    assert.deepEqual(said(help.state()), ["changed", null]);
    help.go({ abrir: "persona-luis" });
    assert.deepEqual(said(help.state()), [null, null], "and it does not go with them to the next one");
  }

  // Of a problem that is shared, or given to read: the yes and the no say of whom and which, once they are elsewhere.
  for (const [does, opened, there, away] of [
    [(help) => help.share("ana", problem(1), "Ana"), `${REPO}/1`, "Ana", "Ana · portal #1"],
    [(help) => help.grant("ana", problem(1), true), "persona-ana", "portal #1", "Ana · portal #1"],
    [(help) => help.grant("ana", problem(1), false), "persona-ana", "portal #1", "Ana · portal #1"],
  ]) for (const next of [opened, `${REPO}/2`, "persona-luis"]) for (const answer of [YES, CHANGED, { status: 503, body: null }]) {
    ({ help, sent } = await start());
    help.go({ abrir: opened });
    const doing = does(help), kind = answer === YES ? null : answer === CHANGED ? "changed" : "unknown";
    help.go({ abrir: next });
    sent[0].answer(answer);
    await doing;
    assert.deepEqual(said(help.state()), next === opened ? (kind ? [kind, null] : [null, [there, null]]) : [null, [away, kind]], `${opened} ${next} ${kind}`);
  }

  // What there is now cannot be read: nobody is told to look at it until it is, there or wherever they are.
  for (const next of ["persona-ana", "persona-luis"]) {
    const one = await start(), unread = () => { const { problem, done } = one.help.state(); return (problem ?? done.problem).unread; };
    one.help.pick("ana", false);
    const saving = one.help.allow("ana");
    one.help.go({ abrir: next });
    one.broken.set("admin", 503);
    one.sent[0].answer(CHANGED);
    await saving;
    assert.deepEqual([unread(), one.help.state().adminDown], [true, true]);
    await one.help.loadAdmin();
    assert.equal(unread(), true);
    one.broken.clear();
    one.module.admin = administration({ users: [{ ...person("ana", "Ana"), createRepos: [], revision: 2 }, person("luis", "Luis")] });
    await one.help.loadAdmin();
    assert.deepEqual([unread(), said(one.help.state()), one.help.ticked("ana", REPO)], [false, next === "persona-ana" ? ["changed", null] : [null, ["Ana", "changed"]], false]);
  }

  // Adding somebody leads to their page, but takes nobody out of what they are changing meanwhile.
  for (const next of [null, "persona-luis"]) {
    ({ help, sent } = await start());
    help.go({ abrir: null });
    const adding = help.add({ id: "eva", display_name: "Eva" });
    if (next) { help.go({ abrir: next }); help.pick("luis", false); }
    sent[0].answer(YES);
    await adding;
    assert.deepEqual([help.state().open, help.state().picked?.id ?? null, said(help.state())], [next ?? "persona-eva", next && "luis", [null, ["Eva", null]]]);
  }

  // The reading after the no says that they do not administer any more: nobody is named to them.
  for (const next of ["persona-ana", "persona-luis"]) {
    const one = await start();
    one.help.pick("ana", false);
    const saving = one.help.allow("ana");
    one.help.go({ abrir: next });
    one.broken.set("admin", 403);
    one.sent[0].answer(CHANGED);
    await saving;
    assert.deepEqual([said(one.help.state()), one.help.administers()], [[null, null], "denied"]);
  }
});

test("neither a yes nor a reading that comes late covers what is newer", async () => {
  const [ONE, TWO, THREE] = [REPO, "ejemplo/plane", "ejemplo/web"], ANA = { id: "ana", label: "Ana", active: true, createRepos: [ONE], grants: [], revision: 1 };
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
  /** The module saves at once what is over the last revision, and its answer waits in `answers`. */
  const start = async () => {
    const answers = [], slow = new Map(), made = page({ admin: administration({ users: [ANA], repositories: [ONE, TWO, THREE] }), search: "?ver=problemas&abrir=persona-ana", slow, write: (url, { active, createRepos, revision }) => {
      const { admin } = made.module, [user] = admin.users, agreed = revision === user.revision;
      if (agreed) made.module.admin = { ...admin, users: [{ ...user, active, createRepos, revision: revision + 1 }] };
      return new Promise((arrives) => answers.push(() => arrives(agreed ? { status: 200, body: {} } : { status: 409, body: { error: "Los permisos han cambiado. Recarga el panel." } })));
    } });
    await made.help.load();
    const hold = () => { let free; slow.set("admin", new Promise((go) => { free = go; })); return () => { slow.delete("admin"); free(); }; };
    return { ...made, answers, slow, hold, shown: () => [made.help.ticked("ana"), ...[ONE, TWO, THREE].filter((repo) => made.help.ticked("ana", repo))], saved: () => { const [{ active, createRepos }] = made.module.admin.users; return [active, ...createRepos]; } };
  };

  // Saved twice, and the first yes comes last, while they are already changing something else.
  const twice = await start(), { help } = twice;
  help.pick("ana", false);
  const first = help.allow("ana");
  help.go({ abrir: null });
  await help.load({ quiet: true });
  help.go({ abrir: "persona-ana" });
  help.pick("ana", true, TWO);
  const second = help.allow("ana");
  twice.answers[1]();
  assert.equal(await second, true);
  help.pick("ana", true, THREE);
  const free = twice.hold();
  twice.answers[0]();
  await settle();
  assert.deepEqual(twice.shown(), [false, ONE, TWO, THREE], "nothing of what was saved after it goes from the screen");
  const third = help.allow("ana");
  free();
  twice.answers[2]();
  assert.deepEqual([await first, await third, twice.saved(), twice.shown()], [true, true, [false, ONE, TWO, THREE], [false, ONE, TWO, THREE]], "nor from what is saved");

  // A reading that was asked for before saving arrives after it, whether it could be read again or not.
  for (const down of [false, true]) {
    const late = await start(), release = late.hold(), old = late.help.loadAdmin();
    late.slow.delete("admin");
    late.help.pick("ana", false);
    late.help.pick("ana", true, TWO);
    if (down) late.broken.set("admin", 503);
    const saving = late.help.allow("ana");
    late.answers[0]();
    await saving;
    late.broken.clear();
    release();
    await old;
    assert.deepEqual([late.shown(), late.help.state().adminDown], [[false, ONE, TWO], down]);
  }

  // A no asks for what there is now. A reading that was asked for before that, and comes later, does not take its place.
  const crossed = await start(), go = crossed.hold(), before = crossed.help.loadAdmin();
  crossed.slow.delete("admin");
  crossed.module.admin = { ...crossed.module.admin, users: [{ ...ANA, active: false, revision: 2 }] };
  crossed.help.pick("ana", true, TWO);
  const refused = crossed.help.allow("ana");
  crossed.answers[0]();
  assert.equal(await refused, false);
  go();
  await before;
  assert.deepEqual([crossed.shown(), crossed.help.state().problem.kind], [[false, ONE, TWO], "changed"]);
});

/** On the page of Ana, whose revision is 1. The module saves at once what is over the last one. Each answer and each reading of who administers waits until it is let go. */
async function crossing() {
  const [ONE, TWO] = [REPO, "ejemplo/plane"], ana = () => made.module.admin.users[0], writes = [], reads = [];
  const saved = new Map([[1, { id: "ana", label: "Ana", active: true, createRepos: [ONE], grants: [], revision: 1 }]]);
  const change = (over) => { const user = { ...ana(), ...over, revision: ana().revision + 1 }; saved.set(user.revision, user); made.module.admin = { ...made.module.admin, users: [user] }; };
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(setImmediate); };
  let waits = false, reaches = true;
  const made = page({ admin: administration({ users: [saved.get(1)], repositories: [ONE, TWO] }), search: "?ver=problemas&abrir=persona-ana",
    held: (path) => (waits && path === "admin" ? new Promise((resolve, reject) => { const { revision } = ana(); reads.push({ revision, bring: async () => { resolve(); await settle(); }, fail: async () => { reject(failing(503)); await settle(); } }); }) : null),
    write: (url, { id, label, revision, repo, number, allow, ...boxes }) => new Promise((resolve, reject) => {
      const agreed = reaches && revision === ana().revision, rest = ana().grants.filter((one) => one.number !== number);
      if (agreed) change(url.endsWith("/grant") ? { grants: allow ? [...rest, { repo, number }] : rest } : boxes);
      writes.push({ agreed, revision, bring: async () => { resolve(agreed ? { status: 200, body: {} } : { status: 409, body: { error: "Los permisos han cambiado. Recarga el panel." } }); await settle(); }, lose: async () => { reject(new Error("timeout")); await settle(); }, fault: async () => { resolve({ status: 502, body: null }); await settle(); } });
    }) });
  await made.help.load();
  waits = true;
  const { help } = made;
  return { ...made, ONE, TWO, ana, saved, change, settle, writes, reads, seen: () => help.userOf("ana"),
    /** What is sent from now on arrives at the module, or does not. */
    arrives: (whether) => { reaches = whether; },
    /** What was asked is said, and it goes on by itself. */
    does: async (work) => { work(help); await settle(); },
    /** Out of the page of Ana and back, with what there is read meanwhile. */
    async back() { help.go({ abrir: null }); help.load({ quiet: true }); await settle(); await reads.pop().bring(); help.go({ abrir: "persona-ana" }); } };
}
const beside = (help) => { const { problem, done } = help.state(); return [problem && [problem.kind, Boolean(problem.earlier)], done && [done.action, done.title, Boolean(done.earlier)]]; };

test("a yes that comes late does not take away a reading that already has what it did", async () => {
  // Given to read, read, and taken away. The first yes comes last, and the reading it asks for fails.
  const one = await crossing(), { help } = one, seven = { repo: one.ONE, number: 7 };
  await one.does(() => help.grant("ana", seven, true));
  await one.back();
  assert.deepEqual([one.seen().revision, one.seen().grants], [2, [seven]]);
  await one.does(() => help.grant("ana", seven, false));
  await one.writes[1].bring();
  const [good] = one.reads.splice(0);
  await one.writes[0].bring();
  assert.deepEqual([one.seen().grants, beside(help)], [[], [null, ["revoke", "portal #7", false]]], "nobody is told that Ana can read what has just been taken away from her");
  await one.reads.pop().fail();
  assert.equal(help.state().adminDown, true);
  await good.bring();
  assert.deepEqual([one.seen(), help.state().adminDown], [one.ana(), false], "what is seen is the last that was read");
  await one.does(() => help.grant("ana", seven, true));
  assert.equal(one.writes[2].agreed, true, "and the next one goes over it");

  // The boxes of a person, twice. The good reading brings what somebody else changed after the two.
  for (const other of [false, true]) {
    const two = await crossing();
    two.help.pick("ana", false);
    await two.does(() => two.help.allow("ana"));
    await two.back();
    two.help.pick("ana", true, two.TWO);
    await two.does(() => two.help.allow("ana"));
    if (other) two.change({ active: true, createRepos: [two.ONE] });
    await two.writes[1].bring();
    const [last] = two.reads.splice(0);
    await two.writes[0].bring();
    await two.reads.pop().fail();
    await last.bring();
    assert.deepEqual([two.seen(), two.help.state().adminDown], [two.saved.get(other ? 4 : 3), false]);
    two.help.pick("ana", other ? false : true);
    await two.does(() => two.help.allow("ana"));
    assert.equal(two.writes[2].agreed, true);
  }
});

test("whatever the order of the answers, and whichever fail, a person is seen as they were last known", async () => {
  // Always the same ones: what fails here can be repeated with its number.
  for (let run = 1; run <= 400; run++) {
    let seed = run * 7919;
    const dice = (n) => (seed = (seed * 48271) % 2147483647) % n, one = await crossing(), { help } = one, told = [];
    let known = 1;
    const knows = (revision) => { known = Math.max(known, revision); };
    for (let step = 0; step < 24; step++) {
      const next = dice(8), any = (list) => list.splice(dice(list.length), 1)[0];
      if (next === 0) await one.does(() => help.loadAdmin());
      else if (next === 1) one.change({ active: !one.ana().active });
      else if (next === 2) { help.pick("ana", !help.ticked("ana", one.TWO), one.TWO); await one.does(() => help.allow("ana")); }
      else if (next === 3) await one.does(() => help.grant("ana", { repo: one.ONE, number: 7 }, !one.seen().grants.length));
      else if (next === 4) { help.go({ abrir: null }); help.go({ abrir: "persona-ana" }); }
      else if (next === 5 && one.writes.length) { const answer = any(one.writes); if (dice(4)) { if (answer.agreed) knows(answer.revision + 1); await answer.bring(); } else await answer.lose(); }
      else if (one.reads.length) { const reading = any(one.reads); if (dice(3)) { knows(reading.revision); await reading.bring(); } else await reading.fail(); }
      told.push(next);
      assert.equal(one.seen().revision, known, `run ${run}, after ${told}`);
      assert.deepEqual(one.seen(), one.saved.get(known), `run ${run}, after ${told}`);
    }
  }
});

test("of two savings of one person, each answer says which of them it is of", async () => {
  // The second goes before what the first did is read: it is refused, and the first yes comes after.
  const twice = async () => {
    const one = await crossing();
    one.help.pick("ana", false);
    await one.does(() => one.help.allow("ana"));
    one.help.go({ abrir: null });
    one.help.go({ abrir: "persona-ana" });
    one.help.pick("ana", true, one.TWO);
    await one.does(() => one.help.allow("ana"));
    return one;
  };
  const first = await twice();
  await first.writes[1].bring();
  await first.reads.pop().bring();
  assert.deepEqual(beside(first.help), [["changed", false], null]);
  await first.writes[0].bring();
  assert.deepEqual(beside(first.help), [["changed", false], ["person", "Ana", true]]);

  // It is not known whether the first arrived: what is said of the second stays where it is.
  const lost = await twice();
  await lost.writes[1].bring();
  await lost.reads.pop().bring();
  await lost.writes[0].lose();
  assert.deepEqual([beside(lost.help), lost.help.state().done.problem.kind], [[["changed", false], ["person", "Ana", true]], "unknown"]);

  // Somebody else had changed it before the first, and the second went over that: both are said.
  const other = await crossing();
  other.change({ active: false });
  other.help.pick("ana", true, other.TWO);
  await other.does(() => other.help.allow("ana"));
  await other.back();
  other.help.pick("ana", true);
  await other.does(() => other.help.allow("ana"));
  await other.writes[1].bring();
  await other.reads.pop().bring();
  await other.does(() => other.writes[0].bring());
  await other.reads.pop().bring();
  assert.deepEqual(beside(other.help), [["changed", true], ["person", "Ana", false]]);
  assert.equal(T.admin.ofEarlier(T.admin.changed), "Del cambio anterior: alguien ha cambiado estos permisos antes. Revisa cómo han quedado y guarda otra vez.");

  // Back in the page of Ana after pressing something of somebody else, hers is not «the one before».
  const between = await crossing();
  between.module.admin = { ...between.module.admin, users: [between.ana(), { ...between.ana(), id: "luis", label: "Luis" }] };
  await between.back();
  between.help.pick("ana", false);
  await between.does(() => between.help.allow("ana"));
  between.help.go({ abrir: "persona-luis" });
  between.does(() => between.help.allow("luis"));
  between.help.go({ abrir: "persona-ana" });
  await between.writes[0].bring();
  assert.deepEqual(beside(between.help), [null, ["person", "Ana", false]]);
});

test("a failure on the way back does not say that nothing was saved, nor that somebody else changed it", async () => {
  // How the answer is lost changes nothing: a failure of what is between, or none at all.
  for (const lost of ["fault", "lose"]) {
    const start = async (does = (help) => help.allow("ana")) => { const one = await crossing(); one.help.pick("ana", true, one.TWO); await one.does(does); await one.writes[0][lost](); return one; };
    const said = ({ help }) => { const { problem, done, picked } = help.state(); return [problem && [problem.kind, Boolean(problem.unread), Boolean(problem.mine)], done && done.action, picked?.boxes.size ?? 0]; };
    // It was saved: until it is read nobody knows, and then it is said, and there is nothing left to save.
    const read = await start();
    assert.deepEqual(said(read), [["unknown", false, false], null, 1]);
    await read.reads.pop().bring();
    assert.deepEqual([said(read), read.seen()], [[null, "person", 0], read.ana()]);

    // It cannot be read, and they save it again: the module refuses it because it has it already.
    const again = await start();
    await again.reads.pop().fail();
    assert.deepEqual([said(again), again.help.state().adminDown], [[["unknown", false, false], null, 1], true]);
    await again.does((help) => help.allow("ana"));
    await again.writes[1].bring();
    assert.equal(again.writes[1].agreed, false);
    await again.reads.pop().bring();
    assert.deepEqual([said(again), again.ana().revision], [[null, "person", 0], 2]);

    // The second time it was something else: it says that it was their own change, and what is left goes over it.
    for (const reads of [true, false]) {
      const more = await start();
      await more.reads.pop().fail();
      more.help.pick("ana", false);
      await more.does((help) => help.allow("ana"));
      await more.writes[1].bring();
      if (!reads) {
        await more.reads.pop().fail();
        assert.deepEqual(said(more), [["changed", true, true], null, 2], "it may be their own, and nobody else is said to have done it");
        more.does((help) => help.loadAdmin());
        await more.settle();
      }
      await more.reads.pop().bring();
      assert.deepEqual(said(more)[0], ["changed", false, true]);
      assert.deepEqual([more.help.ticked("ana"), more.help.ticked("ana", more.TWO)], [false, true]);
      await more.does((help) => help.allow("ana"));
      assert.deepEqual([more.writes[2].agreed, more.ana().active, more.ana().createRepos], [true, false, [more.ONE, more.TWO]]);
      await more.writes[2].bring();
      assert.deepEqual(said(more), [null, "person", 0]);
    }

    // Somebody else did change it, before or after: that is what is said.
    for (const after of [false, true]) {
      const one = await crossing();
      one.help.pick("ana", true, one.TWO);
      if (!after) one.change({ active: false });
      await one.does((help) => help.allow("ana"));
      if (after) one.change({ createRepos: [] });
      await one.writes[0][lost]();
      await one.reads.pop().bring();
      assert.deepEqual(said(one)[0], ["changed", false, false]);
    }

    // It never arrived: nobody knows, and the next time it is saved.
    const never = await crossing();
    never.arrives(false);
    never.help.pick("ana", true, never.TWO);
    await never.does((help) => help.allow("ana"));
    await never.writes[0][lost]();
    await never.reads.pop().bring();
    assert.deepEqual(said(never), [["unknown", false, false], null, 1]);
    never.arrives(true);
    await never.does((help) => help.allow("ana"));
    await never.writes[1].bring();
    await never.reads.pop().bring();
    assert.deepEqual([said(never), never.seen().createRepos], [[null, "person", 0], [never.ONE, never.TWO]]);

    // What they may read, too, and from the page of somebody else it says whose it is.
    for (const away of [false, true]) {
      const given = await crossing(), seven = { repo: given.ONE, number: 7 };
      await given.does((help) => help.grant("ana", seven, true));
      if (away) given.help.go({ abrir: null });
      await given.writes[0][lost]();
      const { done, problem: beside } = given.help.state();
      assert.equal((beside ?? done.problem).kind, "unknown");
      await given.reads.pop().bring();
      assert.deepEqual([given.help.state().problem, given.help.state().done], [null, { action: "grant", title: away ? "Ana · portal #7" : "portal #7" }]);
      assert.deepEqual(given.seen().grants, [seven]);
    }
  }
});

test("whoever is added, or taken off the list, is known to be when it is read, though the answer was lost", async () => {
  const old = { email: "antes@example.com", createRepos: [REPO], grants: [], motivo: "colision" };
  const made = page({ admin: administration({ pending: [old] }), write: (url, body) => {
    const { users } = made.module.admin;
    made.module.admin = url.endsWith("/pending") ? { ...made.module.admin, pending: [] } : { ...made.module.admin, users: [...users, { id: body.id, label: body.label, active: false, createRepos: [], grants: [], revision: 1 }] };
    return { status: 504, body: null };
  } }), { help } = made;
  await help.load();
  assert.equal(await help.drop(old.email), true);
  assert.deepEqual([help.state().problem, help.state().done], [null, { action: "drop", title: old.email }]);
  assert.equal(await help.add({ id: "eva", display_name: "Eva" }), true);
  assert.deepEqual([help.state().open, help.state().done], ["persona-eva", { action: "added", title: "Eva" }]);
});

test("what was being read before they went does not pass for what there is when they come back", async () => {
  for (const sure of [false, true]) {
    const one = await crossing(), { help } = one, shown = () => [help.state().admin && one.seen().active, help.state().adminDown];
    await one.does(() => help.loadAdmin());
    const [old] = one.reads.splice(0);
    one.change({ active: false });
    help.fresh(sure);
    await one.settle();
    await one.reads.pop().fail();
    assert.deepEqual(shown(), [sure ? null : true, true]);
    await old.bring();
    assert.deepEqual(shown(), [sure ? null : true, true], "it goes on saying that it could not be read");
    await one.does(() => help.loadAdmin());
    await one.reads.pop().bring();
    assert.deepEqual(shown(), [false, false]);
  }
});

test("of two readings that cross, the last one asked for says the rest, and whether it could be read", async () => {
  const one = await crossing(), { help, module } = one, last = () => [help.state().admin.activity.length, help.state().adminDown];
  await one.does(() => help.loadAdmin());
  module.admin = { ...module.admin, activity: [{ at: "2026-12-20T10:00:00Z", action: "issue.created", actor: "ana", repo: REPO, number: 7 }] };
  await one.does(() => help.loadAdmin());
  await one.does(() => help.loadAdmin());
  const [first, second, third] = one.reads;
  await second.bring();
  assert.deepEqual(last(), [1, false]);
  await first.bring();
  assert.deepEqual(last(), [1, false], "what happened is not taken back");
  await third.fail();
  assert.deepEqual(last(), [1, true]);
  // One that fails after a later one has come is not said: what is there is newer.
  await one.does(() => help.loadAdmin());
  await one.does(() => help.loadAdmin());
  const [older, newer] = one.reads.slice(-2);
  await newer.bring();
  await older.fail();
  assert.deepEqual(last(), [1, false]);
  // The module starts again from a copy, and its revisions are lower: one that is asked for after all that is what there is.
  one.change({ active: false });
  await one.does(() => help.loadAdmin());
  await one.reads.pop().bring();
  assert.equal(one.seen().revision, 2);
  module.admin = { ...module.admin, users: [one.saved.get(1)] };
  await one.does(() => help.loadAdmin());
  await one.reads.pop().bring();
  assert.deepEqual(one.seen(), one.saved.get(1));
});

test("what somebody else changed is said to be unread until a reading that has it comes", async () => {
  const start = async () => { const one = await crossing(); one.help.pick("ana", true, one.TWO); return one; };
  const told = ({ help }) => [help.state().problem.kind, Boolean(help.state().problem.unread), help.state().adminDown];
  // One that was on its way before the other changed it does not have it.
  const before = await start();
  await before.does(() => before.help.loadAdmin());
  before.change({ active: false });
  await before.does(() => before.help.allow("ana"));
  await before.writes[0].bring();
  await before.reads[1].fail();
  await before.reads[0].bring();
  assert.deepEqual([told(before), before.seen().revision], [["changed", true, true], 1]);
  await before.does(() => before.help.loadAdmin());
  await before.reads.pop().bring();
  assert.deepEqual([told(before), before.seen().revision], [["changed", false, false], 2]);

  // One that does have it comes before the one of the refusal fails.
  const after = await start();
  after.change({ active: false });
  await after.does(() => after.help.loadAdmin());
  await after.does(() => after.help.allow("ana"));
  await after.writes[0].bring();
  await after.reads[0].bring();
  await after.reads[1].fail();
  assert.deepEqual([told(after), after.seen().revision], [["changed", false, true], 2]);
});

test("a reading that was on its way brings no names to whoever does not administer any more", async () => {
  const one = await crossing(), names = () => [one.help.state().admin, one.help.state().team, one.help.administers()];
  await one.does(() => one.help.loadAdmin());
  one.broken.set("me", 403);
  await one.help.load({ quiet: true });
  await one.reads.pop().bring();
  assert.deepEqual(names(), [null, null, "denied"]);
  // Nor the names of the team.
  let free;
  const slow = new Map([["/api/admin/people", new Promise((go) => { free = go; })]]), two = page({ admin: administration(), slow }), loading = two.help.load();
  await new Promise((done) => setTimeout(done, 20));
  two.broken.set("admin", 403);
  await two.help.loadAdmin();
  free();
  await loading;
  assert.deepEqual([two.help.state().admin, two.help.state().team], [null, null]);
});

test("what was saved is what is seen, also when it cannot be read again", async () => {
  const before = (email) => ({ email, active: true, createRepos: [REPO], grants: [], motivo: "colision" });
  const { help, broken } = page({ admin: administration({ pending: [before("antes@example.com"), before("otra@example.com")] }), search: "?ver=problemas&abrir=persona-ana" });
  await help.load();
  help.pick("ana", false);
  broken.set("admin", 503);
  assert.equal(await help.allow("ana"), true);
  assert.deepEqual([help.ticked("ana"), help.state().picked, help.state().adminDown], [false, null, true]);
  // What they may read, whoever was added and whoever was taken off the list, too. The next one goes over it.
  assert.equal(await help.grant("ana", problem(1), true), true);
  assert.deepEqual([help.userOf("ana").grants, help.userOf("ana").revision], [[{ repo: REPO, number: 1 }], 3]);
  await help.grant("ana", problem(1), false);
  assert.deepEqual(help.userOf("ana").grants, []);
  help.go({ abrir: null });
  await help.add({ id: "eva", display_name: "Eva" });
  assert.deepEqual([help.state().open, help.userOf("eva").active, help.userOf("eva").revision], ["persona-eva", false, 1]);
  await help.drop("antes@example.com");
  assert.deepEqual(help.state().admin.pending.map(({ email }) => email), ["otra@example.com"]);
});

test("a problem goes as soon as it is not theirs to read, whatever the rest answers", async () => {
  const titles = (help) => JSON.stringify([help.state().list.items, help.state().item, help.state().done]);
  // Nothing at all is theirs any more; or this one alone, with the list or the page of it not answering.
  for (const [me, list] of [[403, null], [null, null], [null, 503]]) {
    const { help, module, broken } = page({ items: [problem(1), problem(2)], search: `?ver=problemas&abrir=${REPO}/1` });
    await help.load();
    await help.openItem();
    assert.match(titles(help), /Problema 1/);
    if (me) broken.set("me", me); else module.items = [problem(2)];
    if (list) broken.set("issues 0", list);
    await help.fresh();
    assert.equal(help.state().item.kind, "gone", `${me} ${list}`);
    assert.doesNotMatch(titles(help), /Problema 1/);
    assert.equal(/Problema 2/.test(titles(help)), !me, "the others stay");
    // It is theirs again: it comes back by itself.
    broken.clear();
    module.items = [problem(1)];
    await help.fresh();
    await new Promise(setImmediate);
    assert.deepEqual([help.state().item.kind, numbers(help)], ["ready", [1]]);
  }
});

test("an answer that was on its way does not bring back a problem that is not theirs any more", async () => {
  const { help, broken } = page({ items: [problem(1)], search: `?ver=problemas&abrir=${REPO}/1` });
  await help.load();
  const late = help.openItem();
  broken.set("me", 403);
  await help.fresh();
  await late;
  assert.equal(help.state().item.kind, "gone");
});

test("an open problem says that it could not be read when nothing answers, and does not wait for ever", async () => {
  const { help, broken } = page({ items: [problem(1)], search: `?ver=problemas&abrir=${REPO}/1` });
  broken.set("me", 503).set("issue", 503);
  await help.load();
  await new Promise(setImmediate);
  assert.deepEqual([help.state().list.kind, help.state().item.kind], ["down", "down"]);
});

test("a refusal of the administration is that they do not administer any more, and it names nobody after it", async () => {
  const { help, broken, module } = page({ items: [problem(1)], admin: administration(), search: "?ver=problemas&abrir=persona-ana", write: (url, body) => (body.active === false ? { status: 403, body: { error: "Operación no permitida." } } : { status: 200, body: {} }) });
  await help.load();
  await help.share("ana", problem(1), "Ana");
  broken.set("admin", 403);
  await help.fresh();
  const { admin, team, done } = help.state();
  assert.deepEqual([help.administers(), admin, team, done], ["denied", null, null, null]);
  // The same when it is what they were doing that is refused.
  broken.clear();
  await help.fresh();
  help.pick("ana", false);
  module.admin = null;
  await help.allow("ana");
  assert.deepEqual([help.administers(), help.state().picked, help.state().problem], ["denied", null, null]);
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
