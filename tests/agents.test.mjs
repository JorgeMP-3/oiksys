// The agents each person has connected, seen and ended from the portal (oiksys.agent-connections.v1): who may see and end
// which, what stays in the record, and what is said when the connector does not answer.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { claudeBundle } from "../src/claude/bundle.mjs";
import { loadAgentsConfig } from "../src/config.mjs";
import { migrate } from "../src/db.mjs";
import { createBffServer } from "../src/server.mjs";
import { AGENTS, connector } from "../test-support/connected-agents.mjs";
import { backTo, migrationsFrom } from "../test-support/migrations.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const ISSUER = "https://id.test/", ORIGIN = "https://oiksys.example", { token: TOKEN, address: ADDRESS } = AGENTS;
const AREAS = { plane: "none", anuncios: "none", crm: "none", tableros: "none", context: "read", mcp: "read" };
const DOWNLOAD = "/api/bff/v1/agents/claude.mcpb";

async function company(t, { on = true } = {}) {
  const db = await testDb(t), wire = connector(), people = {};
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  for (const [name, type, role] of [["owner", "team"], ["marta", "team", "paid"], ["luis", "team", "admin"], ["nadie", "team"], ["guest", "client"]]) {
    const id = people[name] = randomUUID();
    await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,$3)", [id, name[0].toUpperCase() + name.slice(1), type === "client"]);
    await db.run("INSERT INTO local_membership (user_id,member_type) VALUES ($1,$2)", [id, type]);
    await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$2,0)", [ISSUER, id]);
    if (role) await db.run("INSERT INTO role_assignments (user_id,role,confirmed_by,updated_at) VALUES ($1,$2,$1,0)", [id, role]);
  }
  const config = { key: randomBytes(32), secret: "s".repeat(40), ownerIds: [people.owner], matrix, workspace: "demo", dist: await tempDir(t, "agents-"),
    membershipMode: "1", clientsPanel: "1", oidc: { signIn: false, client: { issuer: ISSUER } },
    agents: on ? AGENTS : null };
  const server = createBffServer(config, { db, fetchImpl: wire.fetch });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(done => server.close(done)); });
  const base = `http://127.0.0.1:${server.address().port}`, sessions = {};
  const session = async id => sessions[id] ??= await server.sessionStore.create({ provider: "oidc", issuer: ISSUER, subject: id, user: { id }, name: "Synthetic", mfa: true });
  const ask = async (who, path, { method = "GET", headers, body } = {}) => {
    const own = await session(people[who]);
    const response = await fetch(base + path, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { cookie: `__Host-nexo=${own.cookie}`, ...(body ? { "content-type": "application/json" } : {}),
      ...(method === "GET" ? {} : { origin: ORIGIN, "x-csrf-token": own.csrf }), ...headers } });
    if (response.headers.get("content-type") === "application/octet-stream") return response;
    return { status: response.status, body: await response.json() };
  };
  const connect = (who, own) => wire.connect(db, people[who], own);
  const record = async () => (await ask("owner", "/api/admin/audit")).body.entries.filter(entry => entry.kind === "agente")
    .map(entry => [entry.action, entry.actor.display_name, entry.program, entry.target.display_name]);
  return { db, wire, people, ask, connect, record, base };
}

test("each person of the team sees and ends their own agents, and nobody else's", async t => {
  const { ask, connect, record } = await company(t);
  const mine = await connect("marta"), other = await connect("luis", { program: "Codex" });
  const { status, body } = await ask("marta", "/api/bff/v1/agents");
  assert.equal(status, 200);
  // What the Core offers to every agent is there from the first day, and waits for its person's yes.
  const [{ reads }] = body.agents;
  assert.deepEqual(reads.map(read => [read.id, read.allowed]), [["oiksys-home.read@1", false], ["oiksys-home.leave@1", false]]);
  assert.deepEqual(body, { schema_version: "oiksys.bff-agents.v1", address: ADDRESS, may_connect: true, agents: [{ id: mine.id, program: "Claude Code", reads,
    verified: false, goes_to: null, areas: AREAS, allow_delete: false, created_at: 1_800_000_000, last_used_at: 1_800_000_100, connected: true, ended_at: null, ended_by: null }] });
  assert.deepEqual((await ask("nadie", "/api/bff/v1/agents")).body.agents, []);

  assert.equal((await ask("marta", "/api/bff/v1/agents/" + other.id, { method: "DELETE" })).status, 404);
  assert.equal(other.ended_at, null);
  const ended = await ask("marta", "/api/bff/v1/agents/" + mine.id, { method: "DELETE" });
  assert.deepEqual([ended.status, ended.body.agent.connected, ended.body.agent.ended_by], [200, false, "person"]);
  assert.deepEqual([mine.ended_by, (await ask("marta", "/api/bff/v1/agents/" + mine.id, { method: "DELETE" })).status], ["person", 200]);
  assert.deepEqual(await record(), [], "ending one's own is not an act of administration");
});

test("whoever administers sees everybody's, with whose each one is, and ends any: it stays in the record who did it", async t => {
  const { ask, connect, record, people } = await company(t);
  const one = await connect("marta"), two = await connect("luis", { program: "Codex" });
  const { body } = await ask("owner", "/api/admin/agents");
  assert.equal(body.schema_version, "oiksys.admin-agents.v1");
  assert.deepEqual(body.agents.map(agent => [agent.id, agent.person]), [[two.id, { id: people.luis, display_name: "Luis", active: true }], [one.id, { id: people.marta, display_name: "Marta", active: true }]]);
  assert.equal((await ask("marta", "/api/admin/agents")).status, 403);
  assert.equal((await ask("marta", "/api/admin/agents/" + two.id, { method: "DELETE" })).status, 403);
  assert.equal(two.ended_at, null);

  const ended = await ask("luis", "/api/admin/agents/" + one.id, { method: "DELETE" });
  assert.deepEqual([ended.status, ended.body.agent.ended_by, one.ended_by], [200, "administrator", "administrator"]);
  assert.deepEqual(await record(), [["agent_ended", "Luis", "Claude Code", "Marta"]]);
  // Again, by somebody else: it had already ended, and who did it does not change.
  assert.equal((await ask("owner", "/api/admin/agents/" + one.id, { method: "DELETE" })).status, 200);
  assert.deepEqual(await record(), [["agent_ended", "Luis", "Claude Code", "Marta"]]);
  assert.equal((await ask("owner", "/api/admin/agents/" + randomUUID(), { method: "DELETE" })).status, 404);
});

test("a guest, somebody removed and somebody who no longer administers get nothing", async t => {
  const { ask, connect, db, people } = await company(t), one = await connect("marta");
  for (const path of ["/api/bff/v1/agents", "/api/admin/agents"]) assert.equal((await ask("guest", path)).status, 403);
  assert.equal((await ask("guest", "/api/admin/agents/" + one.id, { method: "DELETE" })).status, 403);
  assert.equal((await ask("guest", "/auth/session")).body.capabilities.agents, undefined);
  assert.equal((await ask("marta", "/auth/session")).body.capabilities.agents, true);
  assert.equal((await ask("luis", "/api/admin/agents")).status, 200);
  await db.run("UPDATE role_assignments SET role='paid' WHERE user_id=$1", [people.luis]);
  assert.equal((await ask("luis", "/api/admin/agents/" + one.id, { method: "DELETE" })).status, 403);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [people.luis]);
  assert.equal((await ask("luis", "/api/bff/v1/agents")).status, 401);
  assert.equal(one.ended_at, null);
});

test("a write needs its origin and its CSRF, and nothing else is accepted", async t => {
  const { ask, connect, base } = await company(t), one = await connect("marta"), path = "/api/bff/v1/agents/" + one.id;
  assert.equal((await ask("marta", path, { method: "DELETE", headers: { origin: "https://elsewhere.example" } })).status, 403);
  assert.equal((await ask("marta", path, { method: "DELETE", headers: { "x-csrf-token": "x" } })).status, 403);
  assert.equal((await fetch(base + path, { method: "DELETE" })).status, 401);
  assert.equal((await ask("marta", path + "?a=1", { method: "DELETE" })).status, 400);
  assert.equal((await ask("marta", path)).status, 405);
  assert.equal((await ask("marta", "/api/bff/v1/agents", { method: "DELETE" })).status, 405);
  assert.equal((await ask("marta", "/api/bff/v1/agents/people", { method: "DELETE" })).status, 404);
  assert.equal(one.ended_at, null);
});

test("an agent whose person lost the access is shown as ended, whatever the connector says", async t => {
  const { ask, connect, db, people } = await company(t);
  await connect("marta");
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [people.marta]);
  const shown = async () => (await ask("owner", "/api/admin/agents")).body.agents.map(agent => [agent.connected, agent.ended_by, agent.person.active]);
  assert.deepEqual(await shown(), [[false, "access", false]]);
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [people.marta]);
  assert.deepEqual(await shown(), [[false, "access", true]], "activating them again brings none back");
  await connect("marta", { agents_generation: null });
  assert.deepEqual((await shown())[1], [false, "access", true]);
});

test("when the connector does not answer, or answers something else, it is not known: never an empty list", async t => {
  const { ask, wire, connect, record } = await company(t), one = await connect("marta");
  const json = (status, body) => new Response(JSON.stringify(body), { status });
  const list = connections => json(200, { schema_version: "oiksys.agent-connections.v1", connections });
  for (const answer of [() => "down", () => json(401, { error: { code: "invalid_service" } }), () => json(404, { error: { code: "not_found" } }), () => json(503, {}),
    () => new Response("<html>", { status: 200 }), () => json(200, { connections: [] }), () => list(undefined), () => list([{ ...one, id: "x" }]),
    () => list([{ ...one, ended_by: "person" }]), () => new Response(null, { status: 302, headers: { location: "http://elsewhere.invalid/" } })]) {
    wire.fails = answer;
    for (const [who, path] of [["marta", "/api/bff/v1/agents"], ["owner", "/api/admin/agents"]]) {
      const { status, body } = await ask(who, path);
      assert.deepEqual([status, body.agents], [503, undefined]);
    }
  }
  // Somebody else's connection in the list of a person is not theirs to see.
  wire.fails = (method, path) => path.startsWith("people/") ? list([{ ...one, person_id: randomUUID() }]) : null;
  assert.equal((await ask("marta", "/api/bff/v1/agents")).status, 503);
  // Neither is it said to be done what is not known to be done; who asked for it stays.
  wire.fails = method => method === "POST" ? "down" : null;
  assert.equal((await ask("marta", "/api/bff/v1/agents/" + one.id, { method: "DELETE" })).status, 503);
  assert.equal((await ask("luis", "/api/admin/agents/" + one.id, { method: "DELETE" })).status, 503);
  assert.deepEqual(await record(), [["agent_end_requested", "Luis", "Claude Code", "Marta"]]);
});

test("an answer lost half way: it is asked again once, and the record says who ended it", async t => {
  const { ask, wire, connect, record } = await company(t), one = await connect("marta"), two = await connect("marta", { program: "Codex" });
  let lost = 1;
  wire.fails = method => method === "POST" && lost-- > 0 ? "lost" : null;
  assert.equal((await ask("luis", "/api/admin/agents/" + one.id, { method: "DELETE" })).status, 200);
  assert.deepEqual(await record(), [["agent_ended", "Luis", "Claude Code", "Marta"]]);
  // Both answers lost: it did end, and nobody knows yet. The next one who looks confirms it, and it is still Luis who did it.
  lost = 2;
  assert.equal((await ask("luis", "/api/admin/agents/" + two.id, { method: "DELETE" })).status, 503);
  assert.equal(two.ended_by, "administrator");
  assert.deepEqual((await record())[0], ["agent_end_requested", "Luis", "Codex", "Marta"]);
  assert.equal((await ask("owner", "/api/admin/agents/" + two.id, { method: "DELETE" })).status, 200);
  assert.deepEqual(await record(), [["agent_ended", "Luis", "Codex", "Marta"], ["agent_ended", "Luis", "Claude Code", "Marta"]]);
});

test("the Claude bundle has the company address and no access, even when the agent list is unavailable", async t => {
  const { base, ask, wire } = await company(t);
  wire.fails = () => "down";
  assert.equal((await fetch(base + DOWNLOAD)).status, 401);
  assert.equal((await ask("guest", DOWNLOAD)).status, 403);
  assert.equal((await ask("marta", DOWNLOAD + "?address=elsewhere")).status, 400);
  assert.equal((await ask("marta", DOWNLOAD, { method: "DELETE" })).status, 405);
  const downloads = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(i % 2 ? "luis" : "marta", DOWNLOAD)));
  const files = await Promise.all(downloads.map(async response => {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-disposition"), 'attachment; filename="claude.mcpb"');
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response.bytes();
  }));
  const zip = unzipSync(files[0]), manifest = JSON.parse(strFromU8(zip["manifest.json"]));
  assert.deepEqual(Object.keys(zip).sort(), ["LICENSE", "company.json", "manifest.json", "sdk-LICENSE", "server.cjs", "zod-LICENSE"]);
  const marks = new Set();
  for (const file of files) {
    const contents = unzipSync(file), config = JSON.parse(strFromU8(contents["company.json"]));
    assert.deepEqual(Object.keys(config), ["address", "installation"]);
    assert.equal(config.address, ADDRESS);
    assert.match(config.installation, /^[0-9a-f-]{36}$/);
    marks.add(config.installation);
    assert.deepEqual(contents["manifest.json"], zip["manifest.json"]);
    assert.deepEqual(contents["server.cjs"], zip["server.cjs"]);
  }
  assert.equal(marks.size, files.length);
  assert.equal(manifest.display_name, "Empresa Ejemplo");
  assert.deepEqual(manifest.compatibility.platforms, ["darwin", "win32"]);
  assert.equal(manifest.server.entry_point, "server.cjs");
  const address = "https://door.example:9443/mcp", other = unzipSync(await claudeBundle(address, "Otra Agencia"));
  const second = JSON.parse(strFromU8(other["manifest.json"]));
  assert.notEqual(second.name, manifest.name);
  assert.equal(second.display_name, "Otra Agencia");
  assert.deepEqual(other["server.cjs"], zip["server.cjs"]);
  assert.equal(JSON.parse(strFromU8(other["company.json"])).address, address);
});

test("taking the permission away from a person, or from their role, is what stops them from connecting", async t => {
  const { ask, db, people } = await company(t);
  const may = async who => (await ask(who, "/api/bff/v1/agents")).body.may_connect;
  assert.deepEqual([await may("owner"), await may("marta"), await may("luis"), await may("nadie")], [true, true, true, true]);
  const read = async () => (await ask("owner", "/api/admin/permisos")).body;
  const put = async changes => ask("owner", "/api/admin/permisos", { method: "PUT", body: { version: (await read()).version, changes: changes.map(c => ({ app: "mcp", action: "leer", ...c })) } });
  // The panel shows what each role starts with, and takes it away as it takes away any other: with null.
  assert.deepEqual([(await read()).templates.paid, (await read()).team_default], [{ mcp: { leer: "*" } }, { mcp: { leer: "*" } }]);
  assert.equal((await put([{ kind: "rol", role: "paid", clients: null }, { kind: "persona", user_id: people.nadie, clients: [] }])).status, 200);
  assert.deepEqual((await read()).templates.paid, { mcp: { leer: [] } });
  assert.deepEqual([await may("owner"), await may("marta"), await may("luis"), await may("nadie")], [true, false, true, false]);
  for (const who of ["marta", "nadie"]) assert.equal((await ask(who, DOWNLOAD)).status, 403);
  await put([{ kind: "rol", role: "paid", clients: "*" }, { kind: "persona", user_id: people.nadie, clients: null }]);
  assert.deepEqual([await may("marta"), await may("nadie")], [true, true]);
  // One that cannot be read is a no, and not what the role starts with.
  await db.run("UPDATE permisos_rol SET clients='[1]' WHERE role='paid' AND app='mcp'");
  assert.equal(await may("marta"), false);
  assert.equal((await ask("marta", DOWNLOAD)).status, 403);
});

test("with the door closed the routes do not exist and nothing says there are agents", async t => {
  const { ask, base } = await company(t, { on: false });
  assert.equal((await fetch(base + DOWNLOAD)).status, 404);
  for (const path of ["/api/bff/v1/agents", "/api/admin/agents", "/api/admin/agents/" + randomUUID()]) assert.equal((await fetch(base + path)).status, 404);
  assert.equal((await ask("owner", "/auth/session")).body.capabilities.agents, undefined);
});

test("the settings go together, and are off until connecting an agent is on", async t => {
  const dir = await tempDir(t, "agents-config-"), file = join(dir, "token"), origin = "http://connector:8000";
  await writeFile(file, TOKEN + "\n", { mode: 0o600 });
  const env = { OIKSYS_AGENTS_ORIGIN: origin, OIKSYS_AGENTS_TOKEN_FILE: file };
  assert.equal(await loadAgentsConfig({}, { ready: true }), null);
  assert.equal(await loadAgentsConfig(env, { ready: false }), null);
  assert.deepEqual(await loadAgentsConfig(env, { ready: true }), { origin, token: TOKEN, address: "https://mcp.oiksys.example/mcp" });
  for (const wrong of [{ OIKSYS_AGENTS_ORIGIN: origin }, { OIKSYS_AGENTS_TOKEN_FILE: file }, { ...env, OIKSYS_AGENTS_ORIGIN: origin + "/x" }, { ...env, OIKSYS_AGENTS_ORIGIN: "connector" }])
    await assert.rejects(loadAgentsConfig(wrong, { ready: true }));
  await writeFile(file, "short");
  await assert.rejects(loadAgentsConfig(env, { ready: true }), /credential/);
});

test("the record cannot be rewritten, and a role that had lost the permission to read does not get it back", async t => {
  const db = await testDb(t);
  await backTo(db, 38);
  const audit = (role, value) => db.run(`INSERT INTO permisos_audit (actor_id,scope,role,app,action,previous_clients,new_clients,changed_at)
    VALUES ('someone','rol',$1,'mcp','leer',NULL,$2,5)`, [role, value]);
  await audit("paid", '"*"'); await audit("paid", null); await audit("studio", null); await audit("studio", '"*"');
  await db.run("INSERT INTO permisos_rol VALUES ('studio','mcp','leer','\"*\"','someone',5)");
  assert.deepEqual(await migrate(db), await migrationsFrom(38));
  assert.deepEqual(await db.query("SELECT role, clients FROM permisos_rol ORDER BY role"), [{ role: "paid", clients: "[]" }, { role: "studio", clients: '"*"' }]);
  await db.run("INSERT INTO agent_audit (actor_id,person_id,connection_id,program,action,at) VALUES ('a','b',$1,'Codex','agent_end_requested',1)", [randomUUID()]);
  await assert.rejects(db.run("DELETE FROM agent_audit"));
  await assert.rejects(db.run("UPDATE agent_audit SET actor_id='other'"));
});
