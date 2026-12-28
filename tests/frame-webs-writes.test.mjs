// The Webs state owns reads, versions and writes. The built page, actual CSRF headers and the one-time key
// are exercised against the real server in webs-ui.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWebs } from "../public/_frame/v1/webs-state.js";
import { addressOf, placeOf, grouped, stateOf, newWebProblem, newWebBody, slugOf, uploadQuery, uploadProblem, nextLabel, matching, problemOf, marksOver, rulesChanged } from "../public/_frame/v1/webs-model.js";
import { packSite, MAX_UPLOAD } from "../public/_frame/v1/webs-pack.js";
import { parseArchive } from "../src/webs-archive.mjs";

const web = { name: "Página de ejemplo", slug: "demo", source: { type: "upload" } };
const v1 = { label: "v1", state: "descartada" }, v2 = { label: "v2", state: "propuesta" };
const can = { can_read: true, can_decide: true };
const decide = (app) => app.decide(app.current(), app.chosen(), "aprobada", "  Texto  ", "propuesta");
async function setup({ query = "?web=demo", caps = can, answers = [], detail, entries = [web] } = {}) {
  const reads = [], writes = [];
  const read = async (path) => {
    reads.push(path);
    if (path === "/api/webs") return { webs: entries, capabilities: caps };
    if (path === "/api/webs/demo") return { web, versions: structuredClone([v2, v1]), capabilities: caps };
    if (path === "/api/webs/down") throw Object.assign(new Error(), { status: 503 });
    if (path === "/api/webs/removed") throw Object.assign(new Error(), { status: 404 });
    if (path.endsWith("/versions/v2") && detail) return detail();
    return { version: path.endsWith("v2") ? v2 : v1, decisions: [], capabilities: caps };
  };
  const send = async (...args) => { writes.push(args); const answer = answers.shift(); if (!answer) throw new Error("offline"); return answer; };
  const app = createWebs({ read, send, session: async () => ({ user: {} }), address: {
    search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; },
  } });
  await app.start();
  return { app, reads, writes, query: () => query };
}

test("a link from Clientes opens the latest version, keeping unrelated search terms", async () => {
  const { app, reads, writes } = await setup();
  assert.equal(app.chosen().label, "v2");
  assert.ok(reads.includes("/api/webs/demo/versions/v2"));
  assert.equal(writes.length, 0);
  assert.equal(addressOf("?a=1&web=old", { web: "demo", version: "v2", compare: "v1" }), "?a=1&web=demo&version=v2&con=v1");
  assert.deepEqual(placeOf("?web=demo&version=v1&con=v2"), { kind: "web", web: "demo", version: "v1", compare: "v2" });
  assert.equal(placeOf("?webs=admin").kind, "admin");
  assert.equal(placeOf("?web=../other").kind, "list");
  const missing = await setup({ query: "?web=not-mine" });
  assert.equal(missing.app.current(), undefined);
  assert.ok(!missing.reads.includes("/api/webs/not-mine"));
});

test("permissions must be explicit, including on a later read", async () => {
  for (const caps of [{}, { can_read: false }, { can_read: 1 }]) {
    const { app, reads } = await setup({ caps });
    assert.equal(app.state.kind, "denied");
    assert.deepEqual(reads, ["/api/webs"]);
  }
  for (const caps of [{ can_read: true }, { can_read: true, can_decide: 1 }]) {
    const { app, writes } = await setup({ caps });
    assert.equal(await decide(app), "denied");
    assert.equal(writes.length, 0);
    assert.ok(!app.state.caps.can_admin);
    assert.ok(!app.current().caps.can_upload);
  }
  const { app } = await setup({ detail: async () => { throw Object.assign(new Error(), { status: 403 }); } });
  await new Promise(setImmediate);
  assert.equal(app.current(), undefined);
});

test("an unread site is not empty, lost access removes it, and what waits for somebody goes first", async () => {
  const { app } = await setup({ entries: [web, { ...web, slug: "removed" }, { ...web, slug: "down" }] });
  assert.deepEqual(app.state.webs.map(stateOf), ["propuesta", "unread"]);
  // «cambios» is no state of the server (nexo-webs-v1): a version that said it could not be read.
  const rows = [...app.state.webs, { versions: [v1] }, { versions: [] }, { versions: [{ label: "v1", state: "cambios" }] }];
  assert.deepEqual(grouped(rows).map((group) => [group.id, group.webs.length]), [["propuesta", 1], ["empty", 1], ["descartada", 1], ["unread", 2]]);
  assert.deepEqual(matching([web], "PAGINA"), [web]);
});

test("the confirmed decision, and only that one, changes the group", async () => {
  const { app, writes } = await setup({ answers: [{ status: 200, body: { version: { ...v2, state: "aprobada" }, decision: { id: 1, from_state: "propuesta", to_state: "aprobada", comment: "Texto" } } }] });
  const result = decide(app);
  assert.equal(app.chosen().state, "propuesta");
  assert.equal(await result, undefined);
  assert.deepEqual(writes[0].slice(0, 2), ["/api/webs/demo/versions/v2/decisions", { state: "aprobada", expected_state: "propuesta", comment: "Texto" }]);
  assert.equal(stateOf(app.current()), "aprobada");
  assert.equal(app.chosen().decisions.at(-1).comment, "Texto");
});

test("a refusal, conflict, failed or uncertain save never repeats the write", async () => {
  // `signed`: the code of the server of Webs. Without it, a failure is of what is between, and it may have been saved.
  for (const [status, code, signed] of [[403, "denied"], [409, "changed"], [503, "down", "webs_unavailable"], [502, "unknown"], [504, "unknown"], [200, "unknown"], [null, "unknown"]]) {
    const { app, writes } = await setup({ answers: status ? [{ status, body: signed ? { error: { code: signed } } : status === 504 ? null : {} }] : [] });
    assert.equal(await decide(app), code);
    assert.equal(app.chosen().state, "propuesta");
    assert.equal(writes.length, 1);
  }
});

test("a late answer cannot change the site that is now open", async () => {
  const hold = Promise.withResolvers();
  const { app } = await setup({ detail: () => hold.promise });
  app.open({ web: "demo", version: "v1" });
  hold.resolve({ version: { ...v2, state: "aprobada" }, capabilities: can, decisions: [{ id: 1, from_state: "propuesta", to_state: "aprobada", comment: "Texto" }] });
  await new Promise(setImmediate);
  assert.equal(app.chosen().label, "v1");
  assert.ok(app.current().caps.can_decide);
  assert.equal(stateOf(app.current()), "aprobada", "and what it says is not lost: the list says it of its last version");
});

test("slugs, sources, version labels and admin changes keep the Webs contract", () => {
  const form = { name: " Café en grano ", slug: slugOf(" Café en grano "), source: "upload" };
  assert.equal(newWebProblem(form), null);
  assert.deepEqual(newWebBody(form), { name: "Café en grano", slug: "cafe-en-grano", project_id: null, source: { type: "upload" } });
  assert.equal(newWebProblem({ ...form, slug: "admin" }), "slug");
  assert.equal(newWebProblem({ ...form, source: "github", repository: "not-a-url" }), "repository");
  assert.equal(nextLabel([v2, v1]), "v3");
  assert.ok(nextLabel([{ label: "a".repeat(79) + "9" }]).length <= 80);
  const fields = { files: [{}], source: "commit", label: "v1", ref: "A".repeat(40) };
  assert.equal(uploadProblem(fields, [v1]), "exists");
  assert.equal(uploadProblem({ ...fields, ref: "a" }, []), "ref");
  // The page has asked by then whether the session is open: this 401 is of Webs alone, and it can be tried again.
  assert.equal(problemOf(401).kind, "down");
  assert.equal(uploadQuery(fields).get("source_ref"), "a".repeat(40));
  assert.equal(uploadQuery({ ...fields, source: "upload", note: " Una\nfrase " }).get("source_ref"), "Una frase");
  assert.deepEqual(rulesChanged({ permissions: { read: { all_internal: true } } }, { permissions: { read: { roles: ["studio"] } } }).changes,
    [{ who: "*", what: "read", on: false }, { who: "studio", what: "read", on: true }]);
});

test("a folder packed in the browser is accepted by the real archive reader", async () => {
  const file = (name, data) => Object.assign(new File([data], name.split("/").at(-1)), { webkitRelativePath: "dist/" + name });
  const path = "art/" + "a".repeat(95) + ".svg";
  const packed = await packSite([file("index.html", "demo"), file(path, "<svg/>"), file(".git/hidden.js", "hidden"), file("__MACOSX/index.html", "hidden"), file("ignore.tmp", "other")]);
  assert.deepEqual([packed.files, packed.left], [2, 3], "every file of the folder is counted, also the hidden ones");
  const { files } = await parseArchive(Buffer.from(await packed.body.arrayBuffer()));
  assert.deepEqual([...files.keys()], ["index.html", path]);
  for (const [chosen, kind] of [[[file("page.html", "")], "index"], [[{ name: "dist.tgz", size: MAX_UPLOAD + 1 }], "big"], [[{ name: "dist.zip" }], "zip"]])
    await assert.rejects(packSite(chosen), { kind });
});

test("what somebody marked goes over what another person saved before, and touches nothing else", () => {
  const rule = (all_internal, roles, user_ids = []) => ({ all_internal, roles, user_ids });
  const before = { publish: rule(false, ["studio", "accounts"], ["a"]), decide: rule(true, ["management"]) };
  const marked = { publish: rule(false, ["accounts", "paid"], ["a", "b"]), decide: rule(true, ["management"]) };
  const now = { publish: rule(true, ["design", "accounts", "studio"], ["c"]), decide: rule(false, ["accounts", "management"]) };
  assert.deepEqual(marksOver(before, marked, now), { publish: rule(true, ["design", "accounts", "paid"], ["c", "b"]), decide: now.decide });
  // Another order is another rule for the server, and it would take away every key.
  assert.deepEqual(marksOver(before, before, now), now);
});
