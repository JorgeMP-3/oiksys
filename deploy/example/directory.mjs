// Every entry in the role switch signs in a different person. The portal still owns their assignments and grants.
import { ClientRegistry, newClientId } from "../../src/clients.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { CLIENT_MODULES } from "../../src/modules.mjs";
import { OWNER, ANA, BEA, GUEST } from "../../test-support/tools.mjs";
import { PEOPLE } from "../work-demo.mjs";
import { daysAgo } from "../calendar.mjs";
import { busyClients } from "./busy-day.mjs";

export const ids = { olga: OWNER, ana: ANA, bea: BEA };
for (const [key] of PEOPLE.agency) ids[key] ??= "00000000-0000-4000-8000-" + (100 + Object.keys(ids).length).toString().padStart(12, "0");
export const accounts = { admin: OWNER, management: ids.luis, paid: ANA, accounts: BEA, studio: ids.marta,
  agile: ids.eva, administration: ids.leon, sin: ids.paz, client: GUEST };
export const members = Object.fromEntries(Object.values(ids).filter(id => id !== OWNER).map(id => [id, 15]));
export const names = Object.fromEntries(PEOPLE.agency.map(([key, name]) => [ids[key], name]));
export const PROJECTS = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Hotel Cala Surna", identifier: "SUR" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Óptica Nortelia", identifier: "NOR" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Panadería Calamiga", identifier: "MOT" },
];
// A single client through the panel for the person with no confirmed role. Other accounts also have native projects, and
// whoever is not of the team, theirs.
export const projects = id => [OWNER, ids.luis, BEA, ids.marta].includes(id) ? PROJECTS : id === ANA ? PROJECTS.slice(0, 2) : [ids.eva, GUEST].includes(id) ? PROJECTS.slice(0, 1) : [];

// Like the account selector, the data mode belongs to this instance of the example server.
export let selectVolume;

export async function directory(server) {
  const { db } = server;
  for (const [role, id] of Object.entries(accounts)) {
    if ([OWNER, ANA, BEA, GUEST].includes(id)) continue;
    // With what Plane says of them: a key that publishes a web does what its owner may do now.
    await server.roleStore.seen({ id, display_name: names[id], is_guest: false, plane_role: members[id] ?? null, projects: projects(id) });
    if (role !== "sin") await db.run("INSERT INTO role_assignments VALUES ($1,$2,$3,0)", [id, role, OWNER]);
  }
  await db.run("UPDATE role_assignments SET role='accounts' WHERE user_id=$1", [BEA]);
  const registry = new ClientRegistry(db), clients = [], days = [39, 39, 38, 26, 11];
  for (const [i, name] of [...PROJECTS.map(project => project.name), "Academia Trazal", "Gimnasio Ritmara"].entries()) {
    registry.now = daysAgo(days[i]);
    // The sample tool shows its clients in registry order.
    clients.push(await registry.create(OWNER, { name, plane_project_id: PROJECTS[i]?.id ?? null }, async () => true,
      () => newClientId(Buffer.alloc(16, i + 1))));
  }
  for (const role of MATRIX.roles.filter(role => role.id !== "client")) {
    for (const section of MATRIX.sections) {
      const app = section.href?.split("/")[1];
      if (!CLIENT_MODULES.includes(app) || role.access[section.id] !== "full") continue;
      const all = app === "crm" && MATRIX.administrators.includes(role.id);
      const scope = all ? "*" : clients.slice(0, role.id === "agile" ? 1 : role.id === "paid" ? 2 : 3).map(client => client.id);
      await db.run("INSERT INTO permisos_rol VALUES ($1,$2,'leer',$3,$4,0)", [role.id, app, JSON.stringify(scope), OWNER]);
    }
    await db.run("INSERT INTO permisos_herramientas_rol SELECT $1,id,true,$2,0 FROM tool_registry", [role.id, OWNER]);
  }
  await db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer',$2,$3,0)", [ids.paz, JSON.stringify([clients[0].id]), OWNER]);
  selectVolume = volumeControl(server, clients);
  return clients;
}

// Keep the original grants. Only someone who can see a new client in the registry can see its tasks.
// The same array tells /demo/restart which clients belong in the selected example.
function volumeControl(server, clients) {
  const registry = new ClientRegistry(server.db), initial = clients.length;
  let pending = Promise.resolve();
  async function change(many) {
    if (many === (clients.length > initial)) return;
    const records = new Map((await registry.list()).clients.map(item => [item.id, item]));
    const state = many ? "active" : "archived";
    for (const { id, name } of busyClients) {
      const current = records.get(id);
      if (!current) await registry.create(OWNER, { name, plane_project_id: null }, async () => true, () => id);
      else if (current.state !== state)
        await registry.update(OWNER, id, { version: current.version, state }, async () => true);
    }
    clients.splice(initial, clients.length - initial, ...(many ? busyClients : []));
  }
  // Two tabs may ask for the large example at the same time.
  return many => {
    const next = pending.then(() => change(many));
    pending = next.catch(() => {});
    return next;
  };
}
