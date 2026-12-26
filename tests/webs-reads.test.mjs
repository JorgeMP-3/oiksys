// Webs while its reads arrive, fail or change: the list never waits for one web, what could not be read is said, and a
// permission that has gone takes its button with it. The writes and the versions are in tests/frame-webs-writes.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWebs } from "../public/_frame/v1/webs-state.js";
import { grouped } from "../public/_frame/v1/webs-model.js";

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
const slugs = (webs) => grouped(webs.state.webs, webs.state.caps).map(({ id, webs: items }) => [id, items.map((web) => web.slug)]);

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
