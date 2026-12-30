import { CLIENT_ID } from "./clients.mjs";
import { INSTALLED } from "./modules.mjs";
import { UUID } from "./roles.mjs";
import { planeMembership } from "./plane-membership.mjs";

const workspace = INSTALLED.get("plane-tasks")?.outside;
const changed = { status: 409, body: { error: "changed" } };
const ok = body => ({ status: 200, body });
const url = project => workspace + "/settings/projects/" + project + "/members";

// Snapshot only the effective client list, including grants inherited from a role. No request leaves the portal.
export async function beforeRemoval(tx, permissions, changes) {
  const people = new Map();
  if (workspace) for (const change of changes) {
    if (change.kind !== "persona" || change.app !== "clientes" || change.action !== "leer") continue;
    const { proyectos } = await permissions.clients(change.subject, "clientes", "leer", tx, true);
    people.set(change.subject, Object.keys(proyectos));
  }
  return people;
}

export async function rememberRemoval(tx, permissions, people, at) {
  for (const [person, had] of people) {
    const { clientes } = await permissions.clients(person, "clientes", "leer", tx);
    const removed = had.filter(client => !clientes.includes(client));
    if (clientes.length) await tx.run("DELETE FROM project_departures WHERE person=$1 AND client=ANY($2::text[])", [person, clientes]);
    if (removed.length) await tx.run(`INSERT INTO project_departures (person,generation,client,project,link_version,workspace,removed_at)
      SELECT u.id,u.agents_generation,l.client_id,l.project_id,l.link_version,$3,$4
      FROM oiksys_users u CROSS JOIN oiksys_client_plane_links l
      WHERE u.id=$1 AND u.status='active' AND l.client_id=ANY($2::text[]) AND l.valid_to IS NULL AND l.project_id IS NOT NULL
      ON CONFLICT(person,client) DO UPDATE SET id=excluded.id,generation=excluded.generation,project=excluded.project,
        link_version=excluded.link_version,workspace=excluded.workspace,removed_at=excluded.removed_at,
        checked_at=NULL,failed_since=NULL,finished_at=NULL`, [person, removed, workspace, at]);
  }
}

async function visible(tx, permissions, actor) {
  return (await permissions.clients(actor, "plane-tasks", "leer", tx, true)).proyectos;
}

export async function projectDepartures(tx, permissions, actor, id = null) {
  if (!workspace) return [];
  const pending = await tx.query(`SELECT d.*,c.name,m.actor AS confirmed_by,m.name AS confirmed_name,m.at AS confirmed_at
    FROM project_departures d LEFT JOIN plane_confirmations m ON m.withdrawal=d.id::text
    JOIN oiksys_users u ON u.id=d.person AND u.status='active' AND u.agents_generation=d.generation
    JOIN oiksys_clients c ON c.id=d.client AND c.state='active'
    JOIN oiksys_client_plane_links l ON l.client_id=d.client AND l.link_version=d.link_version AND l.project_id=d.project AND l.valid_to IS NULL
    WHERE d.finished_at IS NULL AND d.workspace=$1 AND ($2::uuid IS NULL OR (d.id=$2 AND m.actor IS NULL)) ORDER BY d.removed_at DESC`, [workspace, id]);
  if (!pending.length) return [];
  const projects = await visible(tx, permissions, actor), list = [], grants = new Map();
  for (const row of pending) {
    if (projects[row.client] !== row.project || row.person === actor) continue;
    if (!grants.has(row.person)) grants.set(row.person, (await permissions.clients(row.person, "clientes", "leer", tx)).clientes);
    if (!grants.get(row.person).includes(row.client)) list.push(row);
  }
  return list;
}

export const publicProject = row => ({ id: row.id, person: row.person, client: row.client, name: row.name, manage: url(row.project),
  checked: row.checked_at === null ? null : Number(row.checked_at), failed: row.failed_since === null ? null : Number(row.failed_since),
  ...(row.confirmed_by ? { finished: { id: row.confirmed_by, name: row.confirmed_name, at: Number(row.confirmed_at) } } : {}) });

// A preview is scoped to a current grant. A follow-up instead requires the recorded loss of that exact grant.
export async function checkProject({ input, transact, permissions, actor, now, issue, fetchImpl }) {
  const preview = input.action === "preview";
  if (!workspace || (preview ? !UUID.test(input.person) || !CLIENT_ID.test(input.client) || input.person === actor : !UUID.test(input.id))) return changed;
  const find = async tx => {
    if (!preview) return (await projectDepartures(tx, permissions, actor, input.id))[0];
    const project = (await visible(tx, permissions, actor))[input.client];
    if (!project || !await permissions.roles.mayManage(tx, actor, { people: [input.person] })) return null;
    const had = await permissions.clients(input.person, "clientes", "leer", tx, true);
    if (had.proyectos[input.client] !== project) return null;
    const [row] = await tx.query(`SELECT u.agents_generation AS generation,l.link_version FROM oiksys_users u
      CROSS JOIN oiksys_client_plane_links l WHERE u.id=$1 AND u.status='active' AND l.client_id=$2 AND l.valid_to IS NULL`,
      [input.person, input.client]);
    return row && { ...row, person: input.person, project };
  };
  const lookup = await transact(async tx => (await find(tx)) ?? changed);
  if (lookup.status) return lookup;
  const { person, generation, project } = lookup;
  const member = await planeMembership(issue, fetchImpl, { person, generation, project });
  return transact(async tx => {
    const current = await find(tx);
    if (current?.generation !== generation || current.project !== project || current.link_version !== lookup.link_version) return changed;
    if (preview) return ok({ member, ...(member === true ? { manage: url(project) } : {}) });
    const at = now();
    if (current.checked_at === lookup.checked_at) await tx.run(`UPDATE project_departures SET checked_at=$2,failed_since=$3,finished_at=$4 WHERE id=$1`,
      [input.id, at, member === null ? current.failed_since ?? at : null, member === false ? at : null]);
    return ok({ saved: true });
  });
}
