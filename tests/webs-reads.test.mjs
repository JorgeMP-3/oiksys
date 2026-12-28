// Webs while its reads arrive, fail or change: the list never waits for one web, what could not be read is said, and a
// permission that has gone takes its button with it. The writes and the versions are in tests/frame-webs-writes.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { websGuidePage } from "../src/render-frame-sheets.mjs";
import W from "../public/_frame/v1/es-webs.js";
import T from "../public/_frame/v1/es.js";
import { createWebs } from "../public/_frame/v1/webs-state.js";
import { grouped, stateOf, unsure, uploadProblem, waiting } from "../public/_frame/v1/webs-model.js";

const version = { label: "v1", state: "propuesta" }, ALL = { can_read: true, can_add: true, can_admin: true, can_decide: true, can_upload: true, can_publish: true };
const names = ["quick", "slow", "third"].map((slug) => ({ id: slug, slug, name: slug, project_id: null }));
const failing = (status) => Object.assign(new Error("no"), { status }), turn = () => new Promise(setImmediate);

function setup({ query = "", held = {}, caps = { value: ALL }, session = async () => ({ user: { projects: [] } }), send = async () => ({ status: 200, body: {} }) } = {}) {
  const asked = [];
  const read = async (url) => {
    asked.push(url);
    const slug = /^\/api\/webs\/([a-z]+)$/.exec(url)?.[1];
    if (held[url] ?? held[slug]) await (held[url] ?? held[slug]).promise;
    if (caps.fails) throw failing(caps.fails);
    if (url === "/api/webs") return { webs: names, capabilities: caps.value };
    if (url === "/api/webs/admin") return { revision: 1, permissions: {}, storage: { used_bytes: 1, warning_bytes: 2 }, audit: [] };
    if (slug) return { versions: [{ ...version }], capabilities: caps.value };
    return { version: { ...version }, decisions: [], capabilities: caps.value };
  };
  const webs = createWebs({ read, session, send, together: 20, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  return { webs, asked };
}
const slugs = (webs) => grouped(webs.state.webs).map(({ id, webs: items }) => [id, items.map((web) => web.slug)]);

test("one web that takes long does not keep the others waiting, and takes its place without moving them", async () => {
  const slow = Promise.withResolvers(), { webs } = setup({ held: { slow } });
  await webs.start();
  assert.equal(webs.state.kind, "ready");
  assert.deepEqual(slugs(webs), [["propuesta", ["quick", "third"]], ["late", ["slow"]]]);
  assert.equal(webs.state.webs[1].reading, true);
  slow.resolve();
  await turn();
  assert.deepEqual([webs.state.webs[1].reading, webs.state.webs[1].versions.length], [false, 1]);
  assert.deepEqual(slugs(webs)[1], ["late", ["slow"]], "nothing moves under a finger");
  webs.open({ web: "quick" });
  assert.deepEqual(slugs(webs), [["propuesta", ["quick", "slow", "third"]]], "and it goes with its own when the person does something");
});

test("whoever asks to see those that took long gets the ones that have been read, without opening any", async () => {
  const slow = Promise.withResolvers(), third = Promise.withResolvers(), { webs } = setup({ held: { slow, third } });
  await webs.start();
  slow.resolve();
  await turn();
  webs.settle();
  assert.deepEqual([slugs(webs), webs.current()], [[["propuesta", ["quick", "slow"]], ["late", ["third"]]], undefined]);
});

test("the webs that others create meanwhile move no row on coming back: they wait at the end until the person does something", async () => {
  const { webs, server } = meanwhile(), add = (slug) => { server.names = [{ id: slug, slug, name: slug, project_id: null }, ...server.names]; };
  await webs.start();
  const own = ["propuesta", ["quick", "slow"]];
  assert.deepEqual(slugs(webs), [own]);
  for (const [sure, ...slugs] of [[false, "fourth"], [true, "fifth", "sixth"]]) { slugs.forEach(add); await webs.fresh(sure); await turn(); }
  assert.deepEqual(slugs(webs), [own, ["new", ["fourth", "fifth", "sixth"]]], "each one under those that were there");
  const said = () => { const { held, more } = waiting(webs.state.webs); return [held.map((web) => web.slug), more]; };
  assert.deepEqual(said(), [["sixth", "fifth", "fourth"], true]);
  webs.settle();
  assert.deepEqual([slugs(webs), said()], [[["propuesta", ["sixth", "fifth", "fourth", "quick", "slow"]]], [[], true]], "and then they go as in the server, from the newest");
});

test("the web that the person creates, or asks for with «Comprobar», goes to its place at once", async () => {
  const { webs, server } = meanwhile(), sixth = { id: "sixth", slug: "sixth", name: "sixth", project_id: null };
  await webs.start();
  server.names = [sixth, ...server.names];
  assert.equal(await webs.checkNew(sixth), undefined);
  webs.created({ ...sixth, id: "seventh", slug: "seventh", name: "seventh" });
  await turn();
  assert.deepEqual(slugs(webs), [["propuesta", ["seventh", "sixth", "quick", "slow"]]]);
});

test("«más» is said only when another web already waits for this person", async () => {
  const web = (late, state = "propuesta", can_decide = true) => ({ late, caps: { can_decide }, versions: [{ state }] });
  const said = (...webs) => { const { held, more } = waiting(webs); return W.held(held.length, more); };
  assert.equal(said(web("new"), web(false, "aprobada"), web(false, "propuesta", false)), "Hay 1 web que espera tu decisión");
  assert.equal(said(web(true), web(false)), "Hay 1 web más que espera tu decisión");
  assert.equal(said(web(true), web("new"), web(true, "aprobada")), "Hay 2 webs que esperan tu decisión");
  assert.equal(said(web(true), web("new"), web(false)), "Hay 2 webs más que esperan tu decisión");
});

test("the web of the address is asked for first, and opens when it arrives", async () => {
  const third = Promise.withResolvers(), { webs, asked } = setup({ query: "?web=third", held: { third } });
  await webs.start();
  assert.equal(asked.filter((url) => /^\/api\/webs\/(?!admin)/.test(url))[0], "/api/webs/third");
  assert.deepEqual([webs.current().reading, webs.chosen()], [true, undefined]);
  third.resolve();
  await turn();
  assert.equal(webs.chosen().label, "v1");
  assert.ok(asked.includes("/api/webs/third/versions/v1"), "with what was said of it");
});

test("a late one that may no longer be read leaves the list", async () => {
  const slow = Promise.withResolvers(), { webs } = setup({ held: { slow } });
  await webs.start();
  slow.reject(failing(404));
  await turn();
  assert.deepEqual(webs.state.webs.map((web) => web.slug), ["quick", "third"]);
});

test("the space and the clients of the person do not keep the list waiting, and are not «failed» while they come", async () => {
  const admin = Promise.withResolvers(), mine = Promise.withResolvers();
  const { webs } = setup({ held: { "/api/webs/admin": admin }, session: () => mine.promise });
  await webs.start();
  assert.deepEqual([webs.state.kind, webs.state.admin, webs.state.projects], ["ready", undefined, undefined]);
  admin.resolve();
  mine.resolve({ user: { projects: [{ id: "p", name: "Cliente" }] } });
  await turn();
  assert.deepEqual([webs.state.admin.revision, webs.state.projects.length], [1, 1]);
});

test("the clients that could not be read are not «no clients», and are asked for again", async () => {
  let down = true;
  const { webs } = setup({ session: async () => { if (down) throw failing(503); return { user: { projects: [{ id: "p", name: "Cliente" }] } }; } });
  await webs.start();
  assert.equal(webs.state.projects, null);
  down = false;
  await webs.readProjects();
  assert.equal(webs.state.projects.length, 1);
});

test("what is refused takes its button with it, and in doubt it is a no", async () => {
  for (const [now, left] of [[{ value: { can_read: true, can_decide: true } }, true], [{ fails: 503 }, false]]) {
    const caps = { value: ALL }, { webs } = setup({ query: "?web=quick", caps, send: async () => ({ status: 403, body: {} }) });
    await webs.start();
    assert.equal(webs.state.caps.can_add && webs.current().caps.can_upload, true);
    Object.assign(caps, now);
    assert.equal((await webs.write("/api/webs", {}, "POST", null)).problem, "denied");
    assert.equal(webs.state.caps.can_add, false);
    assert.equal((await webs.write("/api/webs/quick/publish-token", {}, "POST", webs.current())).problem, "denied");
    assert.deepEqual([webs.current().caps.can_upload, webs.current().caps.can_publish, webs.current().caps.can_decide], [false, false, left]);
  }
});

// The list was read when the page loaded: meanwhile, somebody else uploads and decides.
function meanwhile({ query = "", versions = ["v2", "v1"], ...own } = {}) {
  const server = { versions: versions.map((label) => ({ label, state: "propuesta" })), names: names.slice(0, 2), fails: 0, held: null }, asked = [], writes = [];
  const read = async (url) => {
    asked.push(url);
    if (url === "/api/webs") { if (server.down) throw failing(server.down); return { webs: server.names, capabilities: own.caps ?? ALL }; }
    const [, , , , , label] = url.split("/");
    if (label) return { version: { ...server.versions.find((one) => one.label === label) }, decisions: [], capabilities: ALL };
    if (url === "/api/webs/admin") return null;
    const answer = { versions: structuredClone(server.versions), capabilities: ALL };
    if (server.fails) throw failing(server.fails);
    await server.held?.promise;
    return answer;
  };
  const send = async (url, body) => { writes.push(url); return !url.endsWith("/decisions") ? { status: 403, body: {} } : { status: 200, body: { version: { label: url.split("/")[5], state: body.state }, decision: { id: 1, from_state: body.expected_state, to_state: body.state, comment: body.comment } } }; };
  const ingest = async (url) => { writes.push(url); return { status: 201, body: { version: { label: new URL(url, "http://localhost").searchParams.get("label"), state: "propuesta" } } }; };
  const webs = createWebs({ read, session: async () => ({ user: { projects: [] } }), send, ingest, together: 20, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  const times = (url) => asked.filter((one) => one === url).length, decide = () => webs.decide(webs.current(), webs.chosen(), "aprobada", "Texto", "propuesta");
  // The browser's own Back: the address has changed already.
  const go = (to) => { query = to; webs.moved(); };
  return { webs, server, times, writes, decide, go, upload: (label) => server.versions.unshift({ label, state: "propuesta" }) };
}

test("a web opened from the list shows the version uploaded since, and nothing is decided until it is known", async () => {
  const { webs, server, writes, decide, upload } = meanwhile();
  await webs.start();
  for (const label of ["v3", "v4"]) {
    upload(label);
    const held = server.held = Promise.withResolvers();
    webs.open({ web: "quick" });
    await turn();
    assert.notEqual(webs.chosen().label, label);
    assert.ok(webs.current().checking);
    assert.equal(await decide(), "denied");
    held.resolve();
    await turn();
    assert.deepEqual([webs.chosen().label, webs.current().checking, webs.chosen().decisions], [label, null, []]);
    webs.open();
  }
  webs.open({ web: "quick" });
  await turn();
  assert.equal(await decide(), undefined);
  assert.deepEqual(writes, ["/api/webs/quick/versions/v4/decisions"]);
});

test("the versions are read once with the page, again on coming in or asking for the last one, and not between known versions", async () => {
  const { webs, times, upload } = meanwhile({ query: "?web=quick" }), url = "/api/webs/quick";
  await webs.start();
  await turn();
  assert.equal(times(url), 1);
  const first = webs.chosen();
  webs.open({ web: "quick", version: "v1" });
  webs.open({ web: "quick", version: "v2", compare: "v1" });
  await turn();
  assert.deepEqual([times(url), webs.chosen()], [1, first]);
  upload("v3");
  webs.open({ web: "quick" });
  await turn();
  assert.deepEqual([times(url), webs.chosen().label, webs.current().versions[1]], [2, "v3", first], "the others are the same, with what was read of them");
  // An address that names a version keeps it, and knows that there is a newer one.
  webs.open();
  upload("v4");
  webs.open({ web: "quick", version: "v2" });
  await turn();
  assert.deepEqual([times(url), webs.chosen(), webs.current().versions.map((one) => one.label)], [3, first, ["v4", "v3", "v2", "v1"]]);
});

// Whoever has a web open for hours, or its form, while somebody else uploads: the page says that there is a newer one before anything
// is sent. The version they were looking at stays in front, and whoever knows that there is another one may still decide on it.
test("nothing is decided on a version without having been told that there is a newer one", async () => {
  const told = ({ webs }) => [webs.chosen().label, webs.current().versions[0].label, webs.state.place.version, webs.current().caps.can_decide];
  for (const query of ["?web=quick", "?web=quick&version=v2"]) for (const how of ["deciding", "coming back", "a refusal"]) {
    const own = meanwhile({ query }), { webs, writes, decide, upload } = own;
    await webs.start();
    await turn();
    const first = webs.chosen();
    upload("v3");
    if (how === "deciding") assert.equal(await decide(), "newer");
    if (how === "coming back") await webs.fresh();
    if (how === "a refusal") assert.equal((await webs.write("/api/webs/quick/publish-token", {}, "POST", webs.current())).problem, "denied");
    assert.deepEqual([told(own), webs.chosen(), writes.filter((url) => url.endsWith("/decisions"))], [["v2", "v3", "v2", true], first, []], `${query}, ${how}`);
    assert.equal(await decide(), undefined);
    assert.equal(writes.at(-1), "/api/webs/quick/versions/v2/decisions");
    // «Verla» goes to the last one.
    webs.open({ web: "quick" });
    await turn();
    assert.equal(webs.chosen().label, "v3");
  }
});

test("if it cannot be known whether there is a newer version nothing is sent, and it can be tried again; cancelled meanwhile, nothing is sent either", async () => {
  const { webs, server, writes, decide } = meanwhile({ query: "?web=quick" });
  await webs.start();
  await turn();
  server.fails = 503;
  assert.deepEqual([await decide(), writes, webs.chosen().label, webs.current().caps.can_decide], ["down", [], "v2", true]);
  await webs.fresh();
  assert.equal(webs.chosen()?.label, "v2", "coming back without a network takes nothing away");
  server.fails = 0;
  server.held = Promise.withResolvers();
  let open = true;
  const cancelled = webs.decide(webs.current(), webs.chosen(), "aprobada", "Texto", "propuesta", { still: () => open });
  open = false;
  server.held.resolve();
  assert.deepEqual([await cancelled, writes], ["cancelled", []]);
  assert.equal(await decide(), undefined);
  assert.equal(writes.length, 1);
});

// The list, the web or both: the form is over the page, and what it holds is from before leaving.
test("with a form open, Webs fails on coming back after long: nothing is sent until it can be read, and that is not said to be a no", async () => {
  for (const what of [["down"], ["fails"], ["down", "fails"]]) for (const then of ["the same", "a newer one", "a no"]) {
    const { webs, server, writes, upload } = meanwhile({ query: "?web=quick" }), set = (status) => { for (const one of what) server[one] = status; };
    await webs.start();
    await turn();
    const web = webs.current(), version = webs.chosen(), fields = { label: "v3", source: "upload", note: "", files: [1] };
    const press = async () => [await webs.decide(web, version, "aprobada", "Texto", "propuesta", { last: "v2" }), uploadProblem(fields, web.versions) ?? await webs.upload(web, fields)];
    set(503);
    await webs.fresh(true);
    assert.deepEqual([webs.settled(web, version), await press(), writes], [true, ["down", "down"], []], `${what}, still down`);
    set(then === "a no" ? 403 : 0);
    if (then === "a newer one") upload("v3");
    const [said, sent] = { "the same": [[undefined, undefined], ["decisions", "ingest"]], "a newer one": [["newer", "exists"], []], "a no": [["gone", "gone"], []] }[then];
    assert.deepEqual([await press(), writes.map((url) => /(decisions|ingest)/.exec(url)[0])], [said, sent], `${what}, ${then}`);
    if (then === "the same") assert.deepEqual([webs.state.kind, version.state, web.versions.map(({ label }) => label)], ["ready", "aprobada", ["v3", "v2", "v1"]]);
  }
});

test("an upload cancelled while Webs is read again is not sent", async () => {
  const { webs, server, writes } = meanwhile({ query: "?web=quick" });
  await webs.start();
  await turn();
  const web = webs.current();
  server.down = 503;
  await webs.fresh(true);
  server.down = 0;
  server.held = Promise.withResolvers();
  let open = true;
  const cancelled = webs.upload(web, { label: "v3", source: "upload", note: "" }, undefined, { still: () => open });
  open = false;
  server.held.resolve();
  assert.deepEqual([await cancelled, writes], ["cancelled", []]);
});

test("coming back reads which webs there are; after long, what cannot be read again does not stay", async () => {
  const { webs, server, times } = meanwhile({ query: "?web=quick" }), slugs = () => webs.state.webs.map((web) => web.slug).sort();
  await webs.start();
  await turn();
  server.names = [names[0], names[2]];
  await webs.fresh();
  await turn();
  assert.deepEqual([slugs(), times("/api/webs/slow"), webs.state.webs.find((web) => web.slug === "third").versions.length], [["quick", "third"], 1, 2]);
  server.names = names.slice(1);
  await webs.fresh();
  assert.deepEqual([slugs(), webs.current()], [["slow", "third"], undefined], "one that was taken from them goes, also if it is open");
  server.down = 503;
  await webs.fresh();
  assert.equal(webs.state.kind, "ready");
  await webs.fresh(true);
  assert.deepEqual([webs.state.kind, slugs()], ["down", []]);
  server.down = 0;
  await webs.fresh();
  assert.deepEqual([webs.state.kind, slugs()], ["ready", ["slow", "third"]]);
  server.down = 403;
  await webs.fresh();
  assert.equal(webs.state.kind, "denied");
});

// The decision was saved, or it never arrived, and nobody answered.
test("what became of a decision without an answer is said, and it is never somebody else's", async () => {
  for (const arrived of [true, false]) for (const next of ["check", "aprobada", "descartada"]) {
    const now = { state: "propuesta", decisions: [] }, version = () => ({ label: "v2", state: now.state });
    let lost = true, down = false, late;
    const act = (to_state, comment) => { now.decisions.push({ id: now.decisions.length + 1, from_state: now.state, to_state, comment }); now.state = to_state; };
    const read = async (path) => {
      if (down) throw failing(503);
      return path === "/api/webs" ? { webs: names.slice(0, 1), capabilities: ALL } : path === "/api/webs/quick" ? { versions: [version()], capabilities: ALL } : { version: version(), decisions: structuredClone(now.decisions), capabilities: ALL };
    };
    const send = async (_, { state, comment, expected_state: expected }) => {
      const mine = lost;
      lost = false;
      if (mine && (!arrived || next !== "check")) { late = () => act(state, comment); return { status: 502, body: null }; }
      if (expected !== now.state) return { status: 409, body: { error: { code: "state_conflict" } } };
      act(state, comment);
      return mine ? { status: 502, body: null } : { status: 200, body: { version: version(), decision: now.decisions.at(-1) } };
    };
    const webs = createWebs({ read, send, session: async () => ({ user: { projects: [] } }), together: 20, address: { search: () => "?web=quick", push() {}, replace() {} } });
    await webs.start();
    await turn();
    const web = webs.current(), said = webs.chosen();
    assert.equal(await webs.decide(web, said, "aprobada", "Adelante", "propuesta"), "unknown");
    if (next === "check") {
      down = true;
      assert.equal(await webs.check(web, said), "unknown");
      down = false;
      assert.deepEqual([await webs.check(web, said), webs.state.done?.action], arrived ? [undefined, "aprobada"] : ["notSaved", undefined]);
      continue;
    }
    // Nothing else is decided until it is known, and what is saved after somebody looked is not somebody else's either.
    assert.equal(await webs.decide(web, said, next, "Otra vez", "propuesta"), "denied");
    assert.equal(await webs.check(web, said), "notSaved");
    if (arrived) late();
    assert.equal(await webs.decide(web, said, next, "Otra vez", "propuesta"), undefined, `${arrived}, ${next}`);
    assert.deepEqual([webs.state.done.action, now.state, now.decisions.length], [next, next, arrived && next === "descartada" ? 2 : 1]);
  }
});

/** A server that saves, and whose answers may not come: `down`, no read answers; `held`, they wait with what there was; `lost`, no write does. */
function unheard() {
  const now = { down: false, lost: true, saves: true, webs: names.slice(0, 1), versions: [{ label: "v1", state: "propuesta", source: { type: "upload" }, decisions: [] }] };
  const value = ({ decisions, ...version }) => structuredClone(version), find = (path) => now.versions.find(({ label }) => label === path.split("/")[5]);
  const read = async (path) => { const { held } = now, body = said(path); await held?.promise; return body; };
  const said = (path) => {
    if (now.down === true || now.down === "decisions" && path.includes("/versions/")) throw failing(503);
    if (path === "/api/webs") return { webs: structuredClone(now.webs), capabilities: ALL };
    if (path === "/api/webs/admin") return { revision: 1, permissions: {}, storage: { used_bytes: 1, warning_bytes: 2 }, audit: [] };
    return path.includes("/versions/") ? { version: value(find(path)), decisions: structuredClone(find(path).decisions), capabilities: ALL } : { versions: path === "/api/webs/quick" ? now.versions.map(value) : [], capabilities: ALL };
  };
  const answer = (body) => { if (now.lost) throw new Error("offline"); return { status: 200, body }; };
  const send = async (path, body) => {
    if (path.endsWith("/publish-token")) return answer(body ? { publish_token: "invented" } : { revoked: true });
    const web = path === "/api/webs" && { id: body.slug, slug: body.slug, name: body.name, project_id: null };
    if (web) { if (now.saves) now.webs.push(web); return answer({ web }); }
    const version = find(path), decision = { id: version.decisions.length + 1, from_state: version.state, to_state: body.state, comment: body.comment };
    if (now.saves) { version.decisions.push(decision); version.state = body.state; }
    return answer({ version: value(version), decision });
  };
  const ingest = async (path) => {
    const query = new URLSearchParams(path.split("?")[1]), version = { label: query.get("label"), state: "propuesta", source: { type: query.get("source_type"), ...(query.has("source_ref") ? { ref: query.get("source_ref") } : {}) }, decisions: [] };
    if (now.versions.some(({ label }) => label === version.label)) return { ...answer({ error: { code: "version_exists" } }), status: 409 };
    if (now.saves) now.versions.unshift(version);
    return answer({ version: value(version) });
  };
  let query = "?web=quick";
  const webs = createWebs({ read, send, ingest, session: async () => ({ user: { projects: [] } }), together: 20, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  return { webs, now, opened: async () => { await webs.start(); await turn(); await turn(); } };
}

test("whoever closes without knowing whether their decision was saved goes on being told so until it can be read", async () => {
  for (const saves of [true, false]) {
    const { webs, now, opened } = unheard();
    await opened();
    const web = webs.current(), version = webs.chosen(), says = () => [stateOf(web), unsure(version), version.sent?.open === true, webs.settled(web, version)];
    Object.assign(now, { saves, down: "decisions" });
    assert.equal(await webs.decide(web, version, "aprobada", "Adelante", "propuesta"), "unknown");
    assert.deepEqual(says(), ["unsure", true, true, false]);
    now.down = true;
    // Whatever they do, while nothing can be read it is not «Espera decisión», and nothing is offered.
    for (const act of [() => webs.check(web, version), () => webs.detail(web, version), () => webs.fresh(), () => webs.open(), () => webs.open({ web: "quick" })]) {
      await act();
      await turn();
      assert.deepEqual([version.sent?.open, unsure(version), webs.settled(web, version)], [true, true, false], String(act));
    }
    assert.equal(await webs.check(web, version), "unknown");
    // The state alone is read: it is said, and still not whether it was theirs.
    now.down = "decisions";
    await webs.fresh();
    await turn();
    assert.deepEqual([version.state, unsure(version), version.sent.open, webs.settled(web, version)], [saves ? "aprobada" : "propuesta", false, true, false]);
    now.down = false;
    if (saves) assert.equal(await webs.check(web, version), undefined); else await webs.fresh();
    await turn();
    await turn();
    assert.deepEqual([...says(), version.decisions.length], [saves ? "aprobada" : "propuesta", false, false, true, saves ? 1 : 0]);
  }
});

test("a read that had been asked for before does not say that a decision or an upload was not saved", async () => {
  const { webs, now, opened } = unheard(), fields = { label: "v2", source: "upload", note: "" };
  await opened();
  const web = webs.current(), version = webs.chosen(), held = now.held = Promise.withResolvers(), before = [webs.detail(web, version), webs.fresh()];
  now.held = null;
  assert.deepEqual([await webs.decide(web, version, "aprobada", "Adelante", "propuesta"), await webs.upload(web, fields, null)], ["unknown", "unknown"]);
  // What is asked for from now on fails: only what was already on its way arrives.
  now.down = true;
  held.resolve();
  await Promise.all(before);
  await turn();
  assert.deepEqual([version.sent.open, unsure(version), web.lost.length], [true, true, 1]);
  now.down = false;
  await webs.fresh();
  await turn();
  await turn();
  assert.deepEqual([version.sent, version.state, web.lost, web.versions.map(({ label }) => label)], [undefined, "aprobada", [], ["v2", "v1"]]);
});

test("an upload, a new web and a key whose answer was lost are said until they can be read, and are never somebody else's", async () => {
  for (const saves of [true, false]) {
    const { webs, now, opened } = unheard(), fields = { label: "v2", source: "upload", note: "La portada" }, body = { slug: "casa", name: "Casa" };
    await opened();
    const web = webs.current(), labels = () => web.all.map(({ label }) => label);
    now.saves = saves;
    assert.deepEqual([await webs.upload(web, fields, null), (await webs.create(body)).problem], ["unknown", "unknown"]);
    now.down = true;
    await webs.fresh();
    assert.deepEqual([await webs.checkUpload(web, fields), await webs.checkNew(body)], ["unknown", "unknown"]);
    assert.deepEqual([web.lost.map(({ label }) => label), webs.state.lost.map(({ name }) => name)], [["v2"], ["Casa"]]);
    now.down = false;
    assert.deepEqual([await webs.checkUpload(web, fields), await webs.checkNew(body)], saves ? [undefined, undefined] : ["notSaved", "notSaved"]);
    assert.deepEqual([web.lost, webs.state.lost, labels(), webs.state.webs.some(({ slug }) => slug === "casa")], [[], [], saves ? ["v2", "v1"] : ["v1"], saves]);
    if (saves) continue;
    // Another person was there first, with the same name for something else.
    now.versions.unshift({ label: "v2", state: "propuesta", source: { type: "upload", ref: "Otra cosa" }, decisions: [] });
    now.webs.push({ id: "x", slug: "casa", name: "La casa", project_id: null });
    assert.deepEqual([await webs.checkUpload(web, fields), await webs.checkNew(body)], ["notSaved", "notSaved"]);
  }
  const { webs, now, opened } = unheard();
  await opened();
  const web = webs.current();
  assert.equal((await webs.key(web, "POST")).problem, "unknown");
  await webs.fresh();
  assert.equal(web.keyLost, true, "no read says which key there is");
  now.lost = false;
  assert.deepEqual([(await webs.key(web, "DELETE")).problem, web.keyLost], [undefined, false]);
});

// The first one arrives when the page has already said that it was not saved, and the server keeps it.
test("a file that is sent with the name of another that got no answer is never said to be the one that was uploaded", async () => {
  for (const lost of [false, true]) for (const same of [true, false]) {
    const { webs, now, opened } = unheard(), fields = { label: "v2", source: "upload", note: "La portada" }, first = new Blob(["primera"]), second = same ? first : new Blob(["segunda"]);
    await opened();
    const web = webs.current();
    now.saves = false; // Not yet.
    assert.deepEqual([await webs.upload(web, fields, first), await webs.checkUpload(web, fields)], ["unknown", "notSaved"]);
    now.versions.unshift({ label: "v2", state: "propuesta", source: { type: "upload", ref: "La portada" }, decisions: [] });
    now.lost = lost;
    assert.equal(await webs.upload(web, fields, second), lost ? "unknown" : "exists");
    assert.equal(await webs.checkUpload(web, fields), same ? undefined : "exists", `the ${same ? "same" : "corrected"} file, ${lost ? "without" : "with"} an answer`);
  }
});

test("whoever uploaded a version reads on coming back that somebody discarded it, and why", async () => {
  const { webs, now, opened } = unheard();
  await opened();
  const version = webs.chosen();
  now.versions[0].decisions.push({ id: 1, from_state: "propuesta", to_state: "descartada", comment: "Falta el pie" });
  now.versions[0].state = "descartada";
  await webs.fresh();
  await turn();
  await turn();
  assert.deepEqual([webs.chosen() === version, stateOf(webs.current()), version.decisions.at(-1).comment, version.doubt], [true, "descartada", "Falta el pie", 0]);
});

test("a first read that had begun before the web was opened does not say which is the last version", async () => {
  const { webs, server, times, writes, decide, upload } = meanwhile(), url = "/api/webs/quick", first = server.held = Promise.withResolvers();
  await webs.start();
  assert.deepEqual([webs.state.kind, webs.state.webs[0].reading], ["ready", true]);
  // The first read already has v2. Now somebody uploads v3, and only then is the web opened.
  upload("v3");
  const second = server.held = Promise.withResolvers();
  webs.open({ web: "quick" });
  first.resolve();
  await turn();
  assert.deepEqual([webs.chosen().label, Boolean(webs.current().checking), times(url)], ["v2", true, 2]);
  assert.equal(await decide(), "denied");
  second.resolve();
  await turn();
  assert.deepEqual([webs.chosen().label, webs.current().checking], ["v3", null]);
  assert.equal(await decide(), undefined);
  assert.deepEqual(writes, ["/api/webs/quick/versions/v3/decisions"]);
});

test("the same when somebody goes back to a web while the list is still loading, and not when the page was opened in it", async () => {
  for (const [query, reads, last] of [["?webs=admin", 2, "v3"], ["?web=quick", 1, "v2"]]) {
    const { webs, server, times, upload, go } = meanwhile({ query }), held = server.held = Promise.withResolvers(), started = webs.start();
    await turn();
    upload("v3");
    server.held = null;
    if (query !== "?web=quick") go("?web=quick");
    held.resolve();
    await started;
    await turn();
    assert.deepEqual([times("/api/webs/quick"), webs.chosen().label, webs.current().checking ?? null], [reads, last, null]);
  }
});

// The versions and the one that is open are read at once. The server looks at one of them, somebody else approves it and takes a
// permission away, and it looks at the other one. The answers can come in any order.
for (const first of ["the versions", "the version"]) for (const last of ["the older", "the newer"]) test(`with ${first} read before somebody else approves, and ${last} answer coming last, what is left is what there is`, async () => {
  const list = "/api/webs/quick", now = { state: "propuesta", decisions: [], capabilities: ALL }, waiting = new Map();
  const look = (url) => {
    const { state, decisions, capabilities } = structuredClone(now);
    if (url === "/api/webs") return { webs: names.slice(0, 1), capabilities: ALL };
    return url === list ? { versions: [{ label: "v2", state }], capabilities } : { version: { label: "v2", state }, decisions, capabilities };
  };
  let query = "", hold = false;
  const read = (url) => (hold ? new Promise((come) => waiting.set(url, come)) : Promise.resolve(look(url)));
  const webs = createWebs({ read, session: async () => ({ user: { projects: [] } }), together: 20, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });
  await webs.start();
  hold = true;
  webs.open({ web: "quick" });
  hold = false;
  const urls = [list, list + "/versions/v2"], older = first === "the versions" ? urls[0] : urls[1], newer = urls.find((url) => url !== older), before = look(older);
  assert.deepEqual([...waiting.keys()].sort(), urls);
  const said = [{ id: 1, from_state: "propuesta", to_state: "aprobada", comment: "Adelante" }];
  Object.assign(now, { state: "aprobada", decisions: said, capabilities: { ...ALL, can_upload: false } });
  const after = look(newer), come = [() => waiting.get(older)(before), () => waiting.get(newer)(after)];
  for (const one of last === "the newer" ? come : come.reverse()) { one(); await turn(); }
  await turn();
  const { state, decisions } = webs.chosen(), { checking, caps } = webs.current();
  assert.deepEqual([state, decisions, checking, caps.can_upload], ["aprobada", said, null, false]);
});

test("if the versions cannot be read again nothing is offered, and a web that may no longer be read goes", async () => {
  const { webs, server, decide } = meanwhile();
  await webs.start();
  server.fails = 503;
  webs.open({ web: "quick" });
  await turn();
  assert.deepEqual([webs.current().versions, webs.current().caps, webs.current().checking], [undefined, {}, null]);
  assert.equal(await decide(), "denied");
  // Coming in again asks again.
  server.fails = 0;
  webs.open();
  webs.open({ web: "quick" });
  await turn();
  assert.deepEqual([webs.chosen().label, webs.current().caps.can_decide], ["v2", true]);
  server.fails = 404;
  webs.open({ web: "slow" });
  await turn();
  assert.deepEqual([webs.current(), webs.state.webs.map((web) => web.slug)], [undefined, ["quick"]]);
});

test("an answer from before cannot take away the version that has just been uploaded", async () => {
  const { webs, server, upload } = meanwhile(), old = server.held = Promise.withResolvers();
  await Promise.all([webs.start(), turn().then(() => old.resolve())]);
  const late = server.held = Promise.withResolvers();
  webs.open({ web: "quick" });
  await turn();
  server.held = null;
  upload("v3");
  webs.uploaded(webs.current(), { label: "v3", state: "propuesta" });
  webs.open({ web: "quick", version: "v3" });
  await turn();
  late.resolve();
  await turn();
  assert.deepEqual([webs.chosen().label, webs.current().versions.map((one) => one.label), webs.current().checking], ["v3", ["v3", "v2", "v1"], null]);
});

test("a version that a list had already brought is not there twice when the upload answers", async () => {
  const { webs, upload } = meanwhile({ query: "?web=quick" });
  await webs.start();
  await turn();
  upload("v3");
  await webs.fresh();
  webs.uploaded(webs.current(), { label: "v3", state: "propuesta" });
  assert.deepEqual(webs.current().versions.map((one) => one.label), ["v3", "v2", "v1"]);
});

// Somebody approves, goes out before the answer comes, and comes back in: the version is read again. If somebody else has
// decided since, that is what there is.
for (const later of [null, "descartada"]) test(`the late answer of a decision does not repeat it${later ? ", nor takes away the one that came after" : ""}`, async () => {
  const now = { state: "propuesta", decisions: [] }, answer = Promise.withResolvers(), url = "/api/webs/quick";
  const act = (state, comment) => { now.decisions.push({ id: now.decisions.length + 1, from_state: now.state, to_state: state, comment }); now.state = state; };
  const read = async (path) => path === "/api/webs" ? { webs: names.slice(0, 1), capabilities: ALL }
    : path === url ? { versions: [{ label: "v2", state: now.state }], capabilities: ALL } : { version: { label: "v2", state: now.state }, decisions: structuredClone(now.decisions), capabilities: ALL };
  let query = "?web=quick";
  const webs = createWebs({ read, session: async () => ({ user: { projects: [] } }), together: 20, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } },
    send: async () => { act("aprobada", "Adelante"); await answer.promise; return { status: 200, body: { version: { label: "v2", state: "aprobada" }, decision: now.decisions[0] } }; } });
  await webs.start();
  await turn();
  const saved = webs.decide(webs.current(), webs.chosen(), "aprobada", "Adelante", "propuesta");
  await turn();
  webs.open();
  if (later) act(later, "Falta el teléfono");
  webs.open({ web: "quick" });
  await turn();
  answer.resolve();
  assert.equal(await saved, undefined);
  const { state, decisions } = webs.chosen();
  assert.deepEqual([state, decisions, webs.state.done?.action], [now.state, now.decisions, later ? undefined : "aprobada"]);
});

test("the space and the permissions are read with the page, on coming into them and after an upload, and an old answer does not stay", async () => {
  const held = {}, { webs, asked } = setup({ query: "?webs=admin", held }), url = "/api/webs/admin", times = () => asked.filter((one) => one === url).length;
  await webs.start();
  assert.deepEqual([times(), webs.state.renewing, webs.state.admin.revision], [1, false, 1], "an address that opens them does not ask twice");
  webs.open();
  assert.equal(times(), 1);
  const old = held[url] = Promise.withResolvers();
  webs.readAdmin();
  const slow = held[url] = Promise.withResolvers();
  webs.open({ admin: true });
  assert.deepEqual([times(), webs.state.renewing], [3, true]);
  old.resolve();
  await turn();
  assert.equal(webs.state.renewing, true, "the last one asked is the one that counts");
  slow.resolve();
  await turn();
  assert.deepEqual([webs.state.renewing, webs.state.admin.revision], [false, 1]);
  // They were saved while they were being read: the read is from before.
  webs.open();
  const before = held[url] = Promise.withResolvers();
  webs.open({ admin: true });
  webs.learnSettings({ ...webs.state.admin, revision: 2 });
  before.resolve();
  await turn();
  assert.deepEqual([webs.state.renewing, webs.state.admin.revision], [false, 2]);
});

test("Ayuda names what Webs has: each button and title it tells somebody to look for is one of its texts", async () => {
  const said = new Set(), add = (value) => { if (typeof value === "string") said.add(value); else for (const one of Object.values(value ?? {})) add(one); };
  for (const all of [W, T]) add(all);
  const guide = websGuidePage({ site: { installation: {} }, lockup: "" }).split("<main")[1].replace(/<[^>]+>/g, " "), sheet = await readFile("content/webs.json", "utf8");
  const named = [...new Set([guide, sheet].flatMap((text) => [...text.matchAll(/«([^»]+)»/g)].map(([, name]) => name)))];
  assert.ok(named.length >= 6, named.join(", "));
  assert.deepEqual(named.filter((name) => !said.has(name)), []);
});

test("what has just been done in a web is no longer said once it can no longer be seen", async () => {
  const caps = { value: ALL }, { webs } = setup({ query: "?web=quick", caps });
  await webs.start();
  const [quick, slow] = ["quick", "slow"].map((slug) => webs.state.webs.find((web) => web.slug === slug));
  webs.done("upload", "quick · v1", quick);
  caps.fails = 404;
  await webs.detail(slow, slow.versions[0]);
  assert.deepEqual([webs.lost(slow), webs.lost(quick), webs.state.done.title], [true, false, "quick · v1"]);
  await webs.detail(quick, quick.versions[0]);
  assert.deepEqual([webs.lost(quick), webs.state.done], [true, null]);
});
