// Only the internal handlers under test. The internal proxy and signed-in owner are fixtures.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { testDb } from "../test-support/pg.mjs";
import { RoleStore } from "../src/roles.mjs";
import { Membership } from "../src/membership.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { createMcpPersonService } from "../src/identity/mcp-person.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { createOutboxService } from "../src/events-outbox.mjs";
import { PermissionsStore, createPermissionsService, parseServices, tokenHash } from "../src/permissions.mjs";

let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
const { input, service, events } = JSON.parse(stdin);
const db = await testDb();
const matrix = JSON.parse(await readFile("content/roles.json"));
const admin = randomUUID();
const roles = new RoleStore(db, matrix, [admin]);
roles.membership = new Membership(db, "1");
await roles.membership.prepare();
const store = new PermissionsStore(db, matrix, roles);
const registry = new ClientRegistry(db, Date.now, true);
const map = new IdentityMap({ db });
const owner = await roles.seen({ id: admin, is_guest: false, display_name: "Operator" });
const authorize = tx => roles.effective(owner, tx).then(me => me.can_manage_roles ? me : null);
const people = [], clients = [];
const grant = (i, app, action, list) => ({ kind: "persona", user_id: people[i], app, action, clients: list });
async function change(changes) {
  const result = await store.update(owner, { version: await store.version(), changes }, authorize);
  assert.equal(result.status, 200);
}
for (const [i, { user, project }] of input.entries()) {
  const { id } = await map.createUser("https://id.example.test/", "reader-" + i, admin);
  await map.linkPlane(id, user, admin);
  await roles.seen({ id, display_name: "Reader " + i, is_guest: false });
  await db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
  people.push(id);
  const c = await registry.create(admin, { name: "Workshop " + i, plane_project_id: project }, authorize);
  clients.push(c);
  await change([grant(i, "mcp", "leer", "*"), grant(i, "mcp", "editar", "*"),
    grant(i, "plane", "leer", [c.id]), grant(i, "clientes", "leer", [c.id]),
    grant(i, "plane", "editar", i ? [] : [c.id])]);
}
const services = parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(service),
  apps: ["plane", "mcp", "clientes"], scopes: ["identidad:person"] } }));
const isProxy = async () => true;
const handlers = [
  createMcpPersonService({ db, membership: roles.membership, enabled: true, services, isProxy }),
  createPermissionsService({ store, services, isProxy }),
  createOutboxService({ db, config: { hash: tokenHash(events) }, isProxy }),
];
createServer(async (req, res) => {
  for (const handle of handlers) if (await handle(req, res)) return;
  if (req.headers.authorization !== "Bearer " + service) return res.writeHead(403).end();
  if (req.url === "/fixture") return res.end(JSON.stringify({ people, clients: clients.map(c => c.id) }));
  if (req.method !== "POST") return res.writeHead(405).end();
  if (req.url === "/withdraw") await change(["leer", "editar"].map(action => grant(0, "plane", action, [])));
  else if (req.url === "/restore") await change(["leer", "editar"].map(action => grant(0, "plane", action, [clients[0].id])));
  else if (req.url === "/withdraw-client") await change([grant(0, "clientes", "leer", [])]);
  else if (req.url === "/rename") {
    const { id, version } = clients[0];
    clients[0] = await registry.update(admin, id, { version, name: "Workshop revision " + version }, authorize);
  } else return res.writeHead(404).end();
  res.end("ok");
}).listen(8000);
