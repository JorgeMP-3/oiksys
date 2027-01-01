// The first few things done on a new client, without a browser.
import assert from "node:assert/strict";
import test from "node:test";
import { createFirst, firstTitle, sharingOf } from "../public/_frame/v1/client-first.js";
import { AGENTS } from "../public/_frame/v1/agents-model.js";

const client = { id: "cl_" + "a".repeat(26), name: "Café de la Plazuela" };
const schema_version = "oiksys.client-sharing.v1";
const nora = { id: "00000000-0000-4000-8000-000000000003", display_name: "Nora Vidal", role: null, all: false, inherited: true, sees: false, editable: true, opens: [], in_plane_project: false };
const zoe = { ...nora, id: "00000000-0000-4000-8000-000000000002", display_name: "Zoe Mesa", all: true, sees: true, editable: false };
const shared = { schema_version, client, people: [nora, zoe], version: 3, created_by_me_at: null };
const wait = () => new Promise(resolve => setImmediate(resolve));
const read = async url => url === AGENTS ? null : shared;
const session = async () => ({ capabilities: { agents: true } });

test("the first line supplies the title of a first note, ending at a word", () => {
  assert.equal(firstTitle(" \n Los miércoles no abre.\r\nPoner el cartel"), "Los miércoles no abre.");
  assert.equal(firstTitle("1234 ".repeat(11) + "cinco lunes"), "1234 ".repeat(11) + "cinco");
  assert.equal(firstTitle("1234 ".repeat(11) + "semanas y media"), "1234 ".repeat(11).trimEnd());
  assert.equal(firstTitle("Llama\tantes  \nOtra cosa"), "Llama antes");
  assert.equal(firstTitle("x".repeat(61)), "");
});

test("incomplete or misplaced reads never say who sees the new client", async () => {
  for (const body of [null, {}, { ...shared, people: null }, { ...shared, people: [{ ...zoe, editable: true }] }, { ...shared, people: [null] },
    { ...shared, people: [{ ...nora, opens: null }] }, { ...shared, people: [{ ...nora, opens: [{ id: "crm" }] }] },
    { ...shared, people: [{ ...nora, in_plane_project: undefined }] }]) {
    assert.equal(sharingOf(body, client), null);
  }
  assert.equal(sharingOf(shared, { ...client, name: "Renamed" }), null);
  const calls = [], view = createFirst({ read: async url => calls.push(url), session, manages: false, draw() {} });
  const state = view.seen(client);
  await wait();
  assert.deepEqual(calls, [AGENTS]);
  assert.equal(state.sharing, null);
});

test("the first note is available without asking for agents when the session does not offer them", async () => {
  for (const own of [async () => ({ capabilities: {} }), async () => ({ capabilities: { agents: false } }), async () => { throw new Error("offline"); }]) {
    const calls = [], view = createFirst({ read: async url => { calls.push(url); return shared; }, session: own, manages: true, draw() {} });
    const state = view.seen(client);
    await wait();
    view.refresh();
    await wait();
    assert.deepEqual(calls, Array(2).fill(`/api/bff/v1/clients/${client.id}/sharing`));
    assert.deepEqual(state.agent, {});
    assert.equal(state.sharing.version, shared.version);
  }
});

test("the new client takes a double press once, keeps everybody with all clients still and undoes only what just changed", async () => {
  let now = 0;
  const calls = [], view = createFirst({ read, session, now: () => now, manages: true, draw() {}, send: async (url, body, method) => {
    calls.push({ url, body, method });
    return { status: 200, body: { schema_version, version: 3 + calls.length } };
  } });
  const state = view.seen(client);
  await wait();
  assert.deepEqual(state.sharing.people, [zoe, nora]);
  await view.change(state, zoe);
  assert.equal(calls.length, 0);
  await Promise.all([view.change(state, nora), view.change(state, nora)]);
  const after = state.sharing.people[1];
  assert.ok(after.sees);
  await view.change(state, after);
  const give = { version: 3, user_id: nora.id, display_name: nora.display_name, client_name: client.name, role: null, give: true, inherit: false };
  assert.deepEqual(calls, [{ url: "/api/bff/v1/clients/" + client.id + "/sharing", method: "PUT", body: give }]);
  now = 600;
  await state.notice.undo();
  assert.deepEqual(calls[1].body, { ...give, version: 4, give: false, inherit: true });
  assert.deepEqual(state.sharing.people, [zoe, nora]);
  view.seen(null);
  now = 1200;
  await state.notice.undo();
  assert.equal(calls.length, 2);
});

test("a stale decision reads again instead of changing a face on trust", async () => {
  const view = createFirst({ read, session, manages: true, draw() {}, send: async () => ({ status: 409 }) });
  const state = view.seen(client);
  await wait();
  await view.change(state, nora);
  assert.equal(state.notice.issue, "changed");
  assert.equal(state.sharing.people[1].sees, false);
});
