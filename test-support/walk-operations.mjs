import assert from "node:assert/strict";
import { cards, rows } from "./operation-rows.mjs";

const agents = "/api/bff/v1/agents";
export function ok({ status, body }) {
  assert.ok([200, 201].includes(status), JSON.stringify({ status, body }));
  return body;
}

export function refused({ status, body }) {
  assert.ok([403, 404, 409].includes(status), JSON.stringify({ status, body }));
  assert.ok(["not_found", "forbidden", "admin_required", "connection_over", "refused", "agent_only_reads", "not_theirs_to_write", "program_off"].includes(body.error?.code), JSON.stringify(body));
  assert.deepEqual(Object.keys(body.error), ["code"]);
  // A hint about a missing choice or a refusal is public. No item or proposal travels with it.
  for (const key of Object.keys(body)) assert.ok(["error", "reason", "app", "purpose"].includes(key), key);
}

export async function permission(owner, user_id, key, clients) {
  const path = "/api/admin/permisos", { version } = ok(await owner(path)), [app, action] = key.split(":");
  ok(await owner(path, "PUT", { version, changes: [{ kind: "persona", user_id, app, action, clients }] }));
}
async function turn(owner, program, enabled) {
  const path = "/api/admin/config", { version } = ok(await owner(path));
  ok(await owner(path, "PUT", { version, values: { ["agent_program." + program]: enabled } }));
}
export async function choices(api, agent) {
  const profile = ok(await api(agents)).agents.find(one => one.id === agent.id);
  return [...profile.reads, ...(profile.proposals ?? [])].map(line => ({
    ...line, url: agents + "/" + agent.id + (profile.reads.includes(line) ? "/reads/" : "/proposals/") + line.stamp,
  }));
}
export async function allow(api, agent, ...ids) {
  const lines = await choices(api, agent);
  for (const id of ids) {
    const line = lines.find(one => one.id === id);
    assert.ok(line, "Missing choice " + id);
    if (!line.allowed) ok(await api(line.url, "PUT"));
  }
}

// A refusal must leave even an existing draft intact. Audit entries and counters are independent of the work.
const work = ["proposals", "proposal_parts", "requests", "request_messages", "proposed_texts", "context_versions", "left_waiting", "private_pages"];
const snapshot = "SELECT " + work.map(name => "(SELECT jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)) FROM oiksys_" + name + " r) AS " + name).join(", ");
async function unchanged(f, run) {
  const before = await f.db.query(snapshot), outside = f.outside?.();
  const result = await run();
  assert.deepEqual(await f.db.query(snapshot), before, "A refusal changed stored work");
  assert.deepEqual(f.outside?.(), outside, "A refusal changed the application");
  return result;
}

async function during(change, restore, run) {
  await change();
  try { return await run(); } finally { await restore(); }
}

// At the return from the application the real portal still has to check the connection.
// For a portal-wide read, end it at the second lookup with the invented connector.
async function interrupt(t, f, cut, ask, expect = refused) {
  const { agent, wire } = f, fetch = globalThis.fetch, saved = wire.fails;
  let reached = false, calls = 0;
  const end = () => {
    reached = true;
    Object.assign(agent, { ended_at: 1_800_000_400, ended_by: "person" });
  };
  if (cut === "in queue" || cut === "after access") {
    // The portal learns of a cut from its connection list even if a call is already in a transaction.
    // Stop queued work before it can read or write. For a final check, let access succeed first.
    const { ContextStore } = await import("../src/context.mjs"), original = ContextStore.prototype.holder;
    t.mock.method(ContextStore.prototype, "holder", async function (tx, given) {
      if (given.connection_id !== agent.id || reached) return original.call(this, tx, given);
      const person = cut === "after access" && await original.call(this, tx, given);
      end();
      await this.cuts.read(async () => wire.connections);
      return person || original.call(this, tx, given);
    });
  } else if (cut === "last check" || cut === "connection lookup") wire.fails = (method, path) => {
    if (path === "people/" + agent.person_id && ++calls === (cut === "last check" ? 2 : 1)) end();
    return saved(method, path);
  };
  else t.mock.method(globalThis, "fetch", async (url, options) => {
    const response = await fetch(url, options);
    if (new URL(url).pathname === cut && response.ok) end();
    return response;
  });
  try {
    const answer = await ask();
    assert.ok(reached, "The call did not reach " + cut);
    expect(answer);
  } finally {
    wire.fails = saved;
    t.mock.restoreAll();
  }
}

export function prepared(id, body) {
  assert.equal(body.result, "prepared");
  assert.equal(body.operation, id);
  assert.ok(body.id);
}

// Each fixture opens its installation once. A group has exactly its rows, including those
// reached only through search or home. Each case is its own subtest so a failure leaves the rest visible.
export async function walk(t, group, f, examples) {
  const expected = [...rows.values()].filter(r => r.group === group);
  assert.deepEqual(Object.keys(examples).sort(), expected.map(r => r.id).sort(), "Missing or obsolete walk");
  const guest = f.guest ?? await f.wire.connect(f.db, (await import("./tools.mjs")).GUEST);
  guest.areas.mcp = "write";
  for (const r of expected) await t.test(r.id, async t => {
    const example = examples[r.id], agent = example.agent ?? f.agent, api = example.api ?? f.api;
    const ask = () => example.ask(agent);
    const check = (name, run) => t.test(name, async t => unchanged(f, () => run(t)));
    if (r.line.includes("@")) await t.test("not granted", async () => {
      const line = (await choices(api, agent)).find(one => one.id === r.line);
      assert.ok(line?.allowed, r.line);
      // A withdrawal itself can detach an old grant from a draft. Compare only the refused call.
      await during(async () => ok(await api(line.url, "DELETE")), async () => ok(await api(line.url, "PUT")),
        () => unchanged(f, async () => refused(await ask())));
    });
    else if (example.ungranted) await check("not granted", example.ungranted);
    const set = clients => permission(f.owner, agent.person_id, r.permission, clients);
    await t.test("permission removed", () => during(() => set([]), () => set(example.restore ?? "*"),
      () => unchanged(f, async () => (example.lost ?? refused)(await (example.askLost ?? ask)()))));
    if (!r.client.startsWith("No,")) await check("hidden client", example.hidden);
    await check("colleague", example.colleague);
    await check("guest", async () => (example.guest ?? refused)(await example.ask(guest)));
    if (r.program && r.program !== "installation") await t.test("company off", () =>
      during(() => turn(f.owner, r.program, false), () => turn(f.owner, r.program, true),
        () => unchanged(f, async () => (example.off ?? (answer => {
          refused(answer);
          assert.equal(answer.body.error.code, "program_off");
        }))(await ask()))));
    if (r.cut) await t.test("connection ends during answer", async t => {
      const fresh = await f.wire.connect(f.db, agent.person_id, { areas: agent.areas });
      if (r.line.includes("@")) {
        const lines = (await choices(api, agent)).filter(line => line.allowed && (line.id === r.line ||
          line.id.startsWith(r.program + ".") && cards.get(line.id)?.tipo === "lectura"));
        await allow(api, fresh, ...lines.map(line => line.id));
      }
      const call = example.prepareCut ? await example.prepareCut(fresh) : () => example.ask(fresh);
      await unchanged(f, () => interrupt(t, { ...f, agent: fresh }, r.cut, call, example.cut));
    });
    await t.test("allowed", async () => {
      const body = ok(await ask());
      if (cards.get(r.id)?.tipo === "accion") {
        prepared(r.id, body);
        assert.ok(ok(await api("/api/bff/v1/proposals")).proposals.some(p => p.id === body.id && p.state === "prepared"));
      } else assert.equal(typeof example.allowed, "function", r.id);
      await example.allowed?.(body);
    });
  });
}
