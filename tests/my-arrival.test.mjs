// Somebody's first days (docs/contracts/oiksys-bff-my-arrival-v1.md): who invited them, whom to ask, and who gave them each client that
// they see. Only of oneself, and only in the first seven days since they came in. The real portal over HTTP, with invented people.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { connector } from "../test-support/connected-agents.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company, DAY } = await import("../test-support/context-company.mjs");
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, [OWNER, ADMIN, NEW, OTHER, GUEST] = [1, 2, 3, 4, 5].map(U), PATH = "/api/bff/v1/my-arrival";

async function start(t, wire) {
  const c = await company(t, { wire, names: { [OWNER]: "Olga", [ADMIN]: "Marta", [NEW]: "Nuria", [OTHER]: "Luis", [GUEST]: "Visita" }, guests: [GUEST], roles: { [ADMIN]: "admin" } });
  const sent = new Map();
  /** What sending the mail of an invitation writes, and sending it again. */
  const invited = async (id, by, at) => {
    const invitation = sent.get(id) ?? U(900 + sent.size), action = sent.has(id) ? "resent" : "sent", n = sent.size;
    if (!sent.has(id)) await c.db.run(`INSERT INTO invitations (id,user_id,name,email,role,actor,state,operation_id,next_attempt,created,updated,subject,plane_requested)
      VALUES ($1,$2,'x',$3,'member',$4,'sent',$5,0,$6,$6,$7,false)`, [invitation, id, `p${n}@example.test`, by, U(800 + n), at, "s-" + id]);
    sent.set(id, invitation);
    await c.db.run("INSERT INTO invitation_audit (at,actor,invitation_id,action) VALUES ($1,$2,$3,$4)", [at, by, invitation, action]);
  };
  const read = async (id) => { const { status, body, stored } = await c.as(id, "GET", PATH); assert.deepEqual([status, stored, body.schema_version], [200, "private, no-store", "oiksys.bff-my-arrival.v1"]); return body.arrival; };
  return { ...c, invited, read };
}

test("the first morning in my_home belongs to this connection's person, until the same seventh day", async t => {
  const wire = connector(), f = await start(t, wire), { as, db, clock } = f, bakery = await f.client("Panadería"), hotel = await f.client("Hotel"), office = await f.client("La oficina");
  await f.invited(NEW, ADMIN, clock.now - 10 * DAY);
  for (const id of [OWNER, ADMIN]) await f.give(id, bakery, "clientes.leer", "context.leer", "context.editar", "context.confirmar");
  await f.give(NEW, [bakery, office], "clientes.leer", "context.leer");
  await f.give(OTHER, hotel, "clientes.leer", "context.leer");
  const own = await wire.connect(db, NEW), path = "/internal/app-reads/v1/home";
  const home = (person, agent) => f.agent(person, undefined, { path, connection: agent.id });
  const permit = async (person, agent, method = "PUT") => {
    const mine = (await as(person, "GET", "/api/bff/v1/agents")).body.agents.find(one => one.id === agent.id);
    const line = mine.reads.find(one => one.purpose.includes("Inicio"));
    assert.equal((await as(person, method, `/api/bff/v1/agents/${agent.id}/reads/${line.stamp}`, {})).status, 200);
  };
  assert.equal((await home(NEW, own)).status, 404);
  await permit(NEW, own);
  const answer = async () => { const { status, body } = await home(NEW, own); assert.equal(status, 200, JSON.stringify(body)); return body.arrival; };
  const first = await answer();
  assert.deepEqual(first, { invited_by: "Marta", clients: [{ id: bakery, name: "Panadería", by: "Olga", url: "/next/clientes/?cliente=" + bakery }], more: 0,
    team: [{ name: "Olga", line: "Puedes preguntarle por tus clientes" }, { name: "Marta", line: "Administra. Si te falta algo, pídeselo" }], guide: { title: "Tu primer día", url: "/next/guias/?abrir=primer-dia" } });
  assert.deepEqual((await db.query("SELECT clients FROM oiksys_app_reads WHERE operation='oiksys-home.read@1'")).map(row => JSON.parse(row.clients)), [[bakery]]);
  const other = await wire.connect(db, OTHER);
  await permit(OTHER, other);
  assert.equal((await home(OTHER, own)).status, 404);
  assert.equal((await home(OTHER, other)).body.arrival, undefined);
  const text = U(700);
  await f.write(OWNER, bakery, text, 0, { title: "El horno", text: "Lo encienden a las cuatro." });
  await f.confirm(ADMIN, bakery, text, 1);
  assert.match((await answer()).team[0].line, /«El horno»/);
  assert.deepEqual(JSON.parse((await f.records()).at(-1).versions), [[text, 1]]);
  own.areas.context = "none";
  assert.deepEqual(await answer(), first, "no facts without the corresponding read");
  await f.give(NEW, office, "clientes.leer", "context.leer");
  const before = await answer();
  assert.deepEqual(before, { invited_by: "Marta", clients: [], more: 0, guide: first.guide,
    team: ["Marta", "Olga"].map(name => ({ name, line: "Administra. Si te falta algo, pídeselo" })),
    request: { url: "/next/", state: "ready" }, office: { id: office, name: "La oficina", url: "/next/clientes/?cliente=" + office } });
  assert.deepEqual(JSON.parse((await db.query("SELECT clients FROM oiksys_app_reads WHERE operation='oiksys-home.read@1' ORDER BY id DESC LIMIT 1"))[0].clients), [office], "the office is a link, never an assigned client or a fact");
  await f.give(NEW, [], "clientes.leer");
  const { office: _office, ...withoutOffice } = before;
  assert.deepEqual(await answer(), withoutOffice, "without access, no name, address or contents of the office");
  const post = (text, page) => as(NEW, "POST", "/api/problems/v1", { request_id: NEW, kind: "problem", title: "Solicitud de clientes", text, page });
  const messages = [["¿Me dais los que voy a llevar?", "Inicio"], ["¿Cuáles llevo yo?", "Clientes"]];
  const responses = await Promise.all(messages.map(one => post(...one)));
  assert.deepEqual(responses.map(one => one.status).sort(), [201, 409]);
  assert.equal(responses.find(one => one.status === 409).body.error.code, "already_sent");
  assert.equal((await post(...messages[responses.findIndex(one => one.status === 201)])).status, 200, "a lost answer can be asked for again");
  assert.deepEqual((await f.read(NEW)).before_clients, { givers: ["Marta", "Olga"], sent: true });
  assert.equal((await answer()).request.state, "sent");
  for (const id of [OWNER, ADMIN, OTHER]) {
    const { items } = (await as(id, "GET", "/api/problems/v1/home")).body;
    assert.deepEqual(items.map(one => one.title), id === OTHER ? [] : ["Solicitud de clientes"]);
  }
  await f.give(NEW, [hotel, office], "clientes.leer");
  assert.deepEqual((await answer()).clients.map(one => one.name), ["Hotel"]);
  await db.run("UPDATE oiksys_identities SET first_seen=$2 WHERE user_id=$1", [NEW, clock.now - 7 * DAY]);
  assert.equal(await answer(), undefined);
  await permit(NEW, own, "DELETE");
  assert.equal((await home(NEW, own)).status, 404);
});

test("each one reads their own arrival, for seven days since they came in", async (t) => {
  const { db, clock, as, give, client, invited, read } = await start(t), bakery = await client("Panadería"), hotel = await client("Hotel"), sent = clock.now - 12 * DAY;
  await invited(NEW, ADMIN, sent); await give(NEW, bakery, "clientes.leer");
  const given = clock.now;
  clock.now += 1000;
  // The invitation is of twelve days ago, and today is their first day all the same.
  const inviter = { id: ADMIN, name: "Marta" }, giver = { id: OWNER, name: "Olga" }, at = (when) => new Date(when).toISOString();
  assert.deepEqual(await read(NEW), { invited: { by: inviter, at: at(sent) }, ask: inviter, given: [{ client: bakery, by: giver, at: at(given) }] });
  // Whoever writes the list again with one more only gave that one, and what is taken away is not there.
  await give(NEW, [bakery, hotel], "clientes.leer");
  assert.deepEqual((await read(NEW)).given.map((one) => [one.client, one.at]).sort(), [[bakery, at(given)], [hotel, at(clock.now)]].sort());
  await give(NEW, hotel, "clientes.leer");
  assert.deepEqual((await read(NEW)).given.map((one) => one.client), [hotel]);
  // Somebody else sees nothing of it, with their own or with a parameter.
  await invited(OTHER, OWNER, sent);
  assert.deepEqual(await read(OTHER), { invited: { by: giver, at: at(sent) }, ask: giver, given: [], before_clients: { givers: ["Marta", "Olga"], sent: false } });
  assert.equal(await read(OWNER), null, "nobody invited them");
  assert.equal((await as(OTHER, "GET", PATH + "?id=" + NEW)).status, 400);
  assert.equal((await as(GUEST, "GET", PATH)).status, 403);
  assert.equal((await as(NEW, "POST", PATH, {})).status, 405);
  // It is written once, however many times they come back. A session does not last seven days: here it is the first time that moves.
  const first = async () => (await db.query("SELECT first_seen FROM oiksys_identities WHERE user_id=$1", [NEW]))[0].first_seen, back = (ms) => db.run("UPDATE oiksys_identities SET first_seen=$2 WHERE user_id=$1", [NEW, clock.now - ms]);
  assert.equal(await first(), given + 1000);
  clock.now += 60_000;
  await read(NEW);
  assert.equal(await first(), given + 1000);
  await back(7 * DAY - 1);
  assert.ok(await read(NEW));
  await back(7 * DAY);
  assert.equal(await read(NEW), null);
});

test("narrowing every client to one keeps the giver and date of that client", async t => {
  const { db, clock, as, client, invited, read } = await start(t), kitchen = await client("Cocinas");
  await client("Taller");
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [OTHER, OWNER]);
  await invited(NEW, ADMIN, clock.now);
  const write = async (by, clients) => {
    const url = "/api/admin/permisos", { version } = (await as(by, "GET", url)).body;
    const changes = [{ kind: "persona", user_id: NEW, app: "clientes", action: "leer", clients }];
    assert.equal((await as(by, "PUT", url, { version, changes })).status, 200);
  };
  const at = new Date(clock.now).toISOString();
  await write(ADMIN, "*");
  clock.now += 1000;
  await write(OTHER, [kitchen]);
  assert.deepEqual((await read(NEW)).given, [{ client: kitchen, by: { id: ADMIN, name: "Marta" }, at }]);
});

test("what was not given by a person who can be named has nobody", async (t) => {
  const { db, clock, as, give, client, invited, read } = await start(t), bakery = await client("Panadería"), hotel = await client("Hotel");
  await invited(NEW, ADMIN, clock.now);
  const { version } = (await as(OWNER, "GET", "/api/admin/permisos")).body;
  assert.equal((await as(OWNER, "PUT", "/api/admin/permisos", { version, changes: [{ kind: "rol", role: "carpentry", app: "clientes", action: "leer", clients: [bakery] }] })).status, 200);
  await db.run("INSERT INTO role_assignments VALUES ($1,'carpentry',$2,0)", [NEW, OWNER]);
  assert.deepEqual((await read(NEW)).given, [{ client: bakery, by: null, at: null }], "it came with the role");
  await give(NEW, [bakery, hotel], "clientes.leer");
  const by = async () => (await read(NEW)).given.map((one) => one.by?.name ?? null);
  assert.deepEqual(await by(), ["Olga", "Olga"]);
  // A name that is an address is no name. Whoever has left keeps theirs, and nobody can ask them.
  await db.run("UPDATE identities SET name='olga@example.test' WHERE user_id=$1", [OWNER]);
  assert.deepEqual(await by(), [null, null]);
  await db.run("UPDATE identities SET name='Olga' WHERE user_id=$1", [OWNER]);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ADMIN]);
  let arrival = await read(NEW);
  assert.deepEqual([arrival.invited.by, arrival.ask], [{ id: ADMIN, name: "Marta" }, { name: "Olga" }]);
  // Of two mails, the last. An invitation that was withdrawn does not count.
  await invited(NEW, OWNER, clock.now);
  arrival = await read(NEW);
  assert.deepEqual([arrival.invited.by.name, arrival.ask], ["Olga", { id: OWNER, name: "Olga" }]);
  await db.run("UPDATE invitations SET state='cancelled'");
  assert.equal(await read(NEW), null);
});

test("whoever was here before, or lost their sign-in and got another, is not new", async (t) => {
  const { db, clock, invited, read } = await start(t), { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs"), { INSTALLATION } = await import("../src/installation.mjs");
  for (const id of [NEW, OTHER]) await invited(id, ADMIN, clock.now);
  // As the version before leaves it: they were seen, and nobody wrote down since when.
  await db.run("UPDATE oiksys_identities SET last_seen=1 WHERE user_id=$1", [OTHER]);
  assert.equal(await read(OTHER), null);
  assert.ok(await read(NEW));
  const map = new IdentityMap({ db }), issuer = INSTALLATION.loginIssuer;
  await map.audit(db, OWNER, "identity_unlinked", NEW, issuer, "s-" + NEW);
  assert.equal(await read(NEW), null);
  await db.query("ALTER TABLE permisos_audit RENAME TO permisos_audit_gone");
  assert.equal(await read(NEW), null, "whoever is not new needs nothing else");
});

test("what cannot be read is not «nobody»", async (t) => {
  const { db, as } = await start(t);
  await db.query("ALTER TABLE invitation_audit RENAME TO invitation_audit_gone");
  assert.equal((await as(NEW, "GET", PATH)).status, 503);
});
