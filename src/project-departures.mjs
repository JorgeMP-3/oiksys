import { CLIENT_ID } from "./clients.mjs";
import { INSTALLED } from "./modules.mjs";
import { UUID } from "./roles.mjs";
import { planeMembership } from "./plane-membership.mjs";
import { teamNow } from "./administrators.mjs";

const workspace = INSTALLED.get("plane-tasks")?.outside;
const changed = { status: 409, body: { error: "changed" } };
const ok = body => ({ status: 200, body });
const READS = [["clientes", "leer"], ["plane-tasks", "leer"]];
/** Whether the page looks at a line by itself now: not one that somebody has looked at in the last five minutes, or in the last one if it could not be. */
export const isDue = (now, { checked = null, failed = null }) => checked === null || now - checked >= (failed === null ? 5 : 1) * 60_000;
const url = project => workspace + "/settings/projects/" + project + "/members";

// Snapshot only the effective client list, including grants inherited from a role. No request leaves the portal.
export async function beforeRemoval(assigned, changes) {
  const people = new Map();
  if (workspace) for (const change of changes) {
    if (change.kind !== "persona" || change.app !== "clientes" || change.action !== "leer") continue;
    people.set(change.subject, await assigned(change.subject));
  }
  return people;
}

export async function rememberRemoval(tx, assigned, people, at) {
  for (const [person, had] of people) {
    const clients = await assigned(person), kept = new Set(clients);
    const removed = had.filter(client => !kept.has(client));
    if (clients.length) await tx.run("DELETE FROM project_departures WHERE person=$1 AND client=ANY($2::text[])", [person, clients]);
    if (removed.length) await tx.run(`INSERT INTO project_departures (person,generation,client,project,link_version,workspace,removed_at)
      SELECT u.id,u.agents_generation,l.client_id,l.project_id,l.link_version,$3,$4
      FROM oiksys_users u CROSS JOIN (
        SELECT DISTINCT ON (client_id) client_id,project_id,link_version FROM oiksys_client_plane_links
        WHERE client_id=ANY($2::text[]) AND project_id IS NOT NULL
        ORDER BY client_id,link_version DESC
      ) l WHERE u.id=$1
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
  // A withdrawal belongs to the original project and account. The current link and generation can
  // rule out an automatic check, but neither proves that the original access has ended.
  const pending = await tx.query(`SELECT d.*,c.name,u.agents_generation AS live_generation,
      l.project_id AS live_project,l.link_version AS live_link,m.actor AS confirmed_by,m.name AS confirmed_name,m.at AS confirmed_at
    FROM project_departures d LEFT JOIN plane_confirmations m ON m.withdrawal=d.id::text
    JOIN oiksys_users u ON u.id=d.person AND u.status='active'
    JOIN oiksys_clients c ON c.id=d.client AND c.state='active'
    LEFT JOIN oiksys_client_plane_links l ON l.client_id=d.client AND l.valid_to IS NULL
    WHERE d.finished_at IS NULL AND d.workspace=$1 AND ($2::uuid IS NULL OR (d.id=$2 AND m.actor IS NULL)) ORDER BY d.removed_at DESC`, [workspace, id]);
  if (!pending.length) return [];
  const [clients, tasks] = await permissions.reaches(actor, READS, tx);
  const list = [], grants = new Map(), who = lookers(tx, permissions);
  for (const row of pending) {
    if (row.person === actor) continue;
    row.named = clients.has(row.client);
    row.can_check = row.named && tasks.has(row.client);
    row.mine = await permissions.roles.mayManage(tx, actor, { people: [row.person] });
    if (!row.can_check && (id || row.confirmed_by) || !row.mine && (id || !row.named)) continue;
    if (!grants.has(row.person)) grants.set(row.person, (await permissions.clients(row.person, "clientes", "leer", tx)).clientes);
    if (grants.get(row.person).includes(row.client)) continue;
    if (!row.can_check) row.who = await who(row.person, row.client);
    list.push(row);
  }
  return list;
}

/** Who can look at a client in Plane for somebody who cannot, by name: whoever administers, may manage that person and has the client in Tareas. */
function lookers(tx, permissions) {
  const { roles } = permissions, reads = new Map();
  let team;
  return async (person, client) => {
    const who = [];
    team ??= (await teamNow(tx, roles.membership, roles)).filter(one => one.can_manage_roles);
    for (const { id, name } of team) {
      if (id === person || !await roles.mayManage(tx, id, { people: [person] })) continue;
      if (!reads.has(id)) reads.set(id, await permissions.reaches(id, READS, tx));
      if (reads.get(id).every(clients => clients.has(client))) who.push(name);
    }
    return who;
  };
}

/** Whoever may manage the person and does not have the client knows that a line is left, and not of which client. */
export const publicProject = (row, now) => ({ id: row.id, person: row.person, client: row.named ? row.client : null, name: row.named ? row.name : null,
  manage: row.can_check ? url(row.project) : null, ...(row.who ? { who: row.who } : {}),
  ...(row.confirmed_by ? {} : { due: row.can_check && row.mine && isDue(now, { checked: row.checked_at, failed: row.failed_since }) }),
  ...(row.can_check && row.project !== row.live_project ? { previous: true } : {}),
  checked: !row.can_check || row.checked_at === null ? null : Number(row.checked_at),
  failed: !row.can_check || row.failed_since === null ? null : Number(row.failed_since),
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
  // They may take away a client that they do not have. That this person has it is in front of them; what they do not know is that nobody has looked.
  const unseen = async tx => {
    if (!preview || !await permissions.roles.mayManage(tx, actor, { people: [input.person] })) return null;
    if (!(await permissions.clients(input.person, "clientes", "leer", tx, true)).proyectos[input.client]) return null;
    return (await visible(tx, permissions, actor))[input.client] ? null : ok({ member: null, who: await lookers(tx, permissions)(input.person, input.client) });
  };
  const lookup = await transact(async tx => (await find(tx)) ?? (await unseen(tx)) ?? changed);
  if (lookup.status) return lookup;
  const { person, generation, project } = lookup;
  const sameTarget = preview || (generation === lookup.live_generation && project === lookup.live_project);
  const { member, why } = sameTarget ? await planeMembership(issue, fetchImpl, { person, generation, project, ...(input.auto === true ? { recent: true } : {}) }) : { member: null };
  if (why === "try_later" && !preview) return ok({ saved: false });
  return transact(async tx => {
    const current = await find(tx);
    if (current?.generation !== generation || current.project !== project || current.link_version !== lookup.link_version
        || current.live_generation !== lookup.live_generation || current.live_link !== lookup.live_link) return changed;
    if (preview) return ok({ member, ...(member === true ? { manage: url(project) } : {}), ...(why === "no_key" ? { why } : {}) });
    const at = now();
    if (current.checked_at === lookup.checked_at) await tx.run(`UPDATE project_departures SET checked_at=$2,failed_since=$3,finished_at=$4 WHERE id=$1`,
      [input.id, at, member === null ? current.failed_since ?? at : null, member === false ? at : null]);
    return ok({ saved: true, ...(why ? { why } : {}) });
  });
}
