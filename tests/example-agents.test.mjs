// The invented agents of the example company (deploy/example/agents.mjs): what they read is of today at any hour, never later than now, and a
// start with what was kept has it once. The pages are in tests/agent-reads-page.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { INVENTED_QUESTION, inventedAgents } from "../deploy/example/agents.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { ids } from "../deploy/example/directory.mjs";
import { ClientRegistry, newClientId } from "../src/clients.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { OWNER } from "../test-support/tools.mjs";

const madrid = (at, options) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", ...options }).format(at);

test("at any hour of the day the bakery was read today and the others before, and nothing in the future", async (t) => {
  const db = await testDb(t), registry = new ClientRegistry(db), clients = [];
  for (const [i, name] of ["Hotel Cala Surna", "Óptica Nortelia", "Panadería Calamiga"].entries()) clients.push(await registry.create(OWNER, { name, plane_project_id: null }, async () => true, () => newClientId(Buffer.alloc(16, i + 1))));
  for (const id of [ids.bea, ids.luis]) await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]);
  for (const now of ["2026-12-29T23:00:00.400Z", "2026-12-29T23:20:00Z", "2026-12-30T09:00:00Z", "2026-12-30T22:59:59Z"].map(Date.parse)) {
    const { wire, fill } = inventedAgents(() => now), before = (await db.query("SELECT coalesce(max(id), 0) AS id FROM oiksys_context_reads"))[0].id;
    await db.query("TRUNCATE oiksys_request_log, oiksys_request_messages, oiksys_requests");
    await fill(db, clients);
    const rows = await db.query("SELECT client_id, person_id, at FROM oiksys_context_reads WHERE id > $1", [before]), today = rows.filter((row) => madrid(Number(row.at)) === madrid(now));
    assert.deepEqual([today.length, new Set(today.map((row) => row.client_id + row.person_id))], [3, new Set([clients[2].id + ids.bea])], new Date(now).toISOString());
    assert.ok(rows.every((row) => Number(row.at) <= now));
    assert.ok(wire.connections.every((one) => [one.created_at, one.last_used_at, one.ended_at].every((at) => at === null || at * 1000 <= now)));
  }
});

test("Bea has what her agent read, Olga everybody's, and another start with what was kept has the same", async (t) => {
  const dataDir = await tempDir(t, "agents-");
  async function start() {
    const demo = await startExample({ port: 0, signIn: true, person: OWNER, dataDir, samples: false });
    const as = async (role) => {
      const cookies = (await fetch(`${demo.address}/next/?rol=${role}`, { redirect: "manual" })).headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
      return async (path, options = {}) => { const answer = await fetch(demo.address + path, { ...options, headers: { cookie: cookies, "content-type": "application/json", ...options.headers } }); return { status: answer.status, body: await answer.json() }; };
    };
    const bea = await as("accounts"), olga = await as("admin");
    const said = [await bea("/api/bff/v1/agent-reads"), await olga("/api/admin/agent-reads"), await olga("/api/bff/v1/agent-reads")].map(({ status, body }) => { assert.equal(status, 200); return body.lines.map((one) => [one.agent.program, one.client.name, one.known, one.questions]); });
    // Somebody writes, so that there is something to keep.
    const { csrf_token: csrf } = (await olga("/auth/session")).body;
    assert.equal((await olga("/api/admin/client-registry", { method: "POST", headers: { "x-csrf-token": csrf }, body: JSON.stringify({ name: "Otro " + said.length + Math.random().toString(36).slice(2, 6) }) })).status, 201);
    await demo.close();
    return said;
  }
  const first = await start();
  assert.deepEqual(first[0], [["Claude Code", "Panadería Calamiga", 3, 0], ["Claude Code", "Óptica Nortelia", 1, 1], ["Claude Code", "Hotel Cala Surna", 2, 0]]);
  assert.deepEqual(first[1].map(([program, client]) => `${program}, ${client}`), ["Claude Code, Panadería Calamiga", "ChatGPT, Hotel Cala Surna", "Claude Code, Óptica Nortelia", "Claude Code, Hotel Cala Surna", "Codex, Panadería Calamiga"]);
  assert.deepEqual(first[2], []);
  assert.deepEqual(await start(), first);
  const { readFile } = await import("node:fs/promises");
  assert.doesNotMatch(await readFile(dataDir + "/written.json", "utf8"), new RegExp(INVENTED_QUESTION));
});
