// The faces on an empty client. Only for administrators who see it. Use the same assignment,
// authority, lock, audit, version and removal record as Administración (oiksys-client-card-v1.md).
import { exactly, fail, invalid, iso } from "./context.mjs";
import { clientAllowed, registryIndex } from "./clients.mjs";
import { SERVICES } from "./installation.mjs";
import { ACTION_LABELS } from "./modules.mjs";
import { UUID } from "./roles.mjs";

const SCHEMA = "oiksys.client-sharing.v1";
const changed = () => fail(409, "version_conflict");

// person() has already applied the directory limit. Its sources still identify the winning assignment
// for every action this role admits, even when that limit hides the entire application.
function opens(apps, person, own, template, clientId, index) {
  return apps.flatMap(({ id, label, por_cliente }) => {
    if (!por_cliente || id === "clientes") return [];
    const actions = Object.entries(person.sources[id] ?? {}).flatMap(([action, source]) => {
      const value = (source === "persona" ? own : template)?.[id]?.[action];
      return clientAllowed(value, clientId, index) ? [{ id: action, label: ACTION_LABELS[id]?.[action] ?? null }] : [];
    });
    return actions.length ? [{ id, label, actions }] : [];
  });
}

// The last answer from Plane is a warning, never a permission or a live check. Only the current link counts.
function inProject(projects, project) {
  if (!project || !projects) return false;
  try {
    const ids = JSON.parse(projects);
    return Array.isArray(ids) && ids.some(id => typeof id === "string" && id.toLowerCase() === project);
  } catch { return false; }
}

async function assignment(cards, tx, clientId, me, id, who, preview) {
  const { permissions } = cards, person = await permissions.person(id, tx);
  if (person?.member_type !== "team" || id.toLowerCase() !== id || id === me) return null;
  const list = person.permisos.clientes?.leer ?? [], all = list === "*", name = who(id);
  const invalidList = row => row.app === "clientes" && row.action === "leer";
  const may = !all && Boolean(name.display_name) && await permissions.roles.mayManage(tx, me, { people: [id] });
  const own = may && await permissions.exceptionRows(tx, id), role = may && person.role && await permissions.templateRows(tx, person.role);
  const editable = may && !own.invalid.some(invalidList) && (!role || !role.invalid.some(invalidList));
  const view = { ...name, role: person.role, inherited: person.sources.clientes?.leer !== "persona",
    sees: all || list.includes(clientId), all, editable };
  if (preview) {
    view.in_plane_project = inProject(preview.projects, preview.project);
    view.opens = editable ? opens(permissions.apps, person, own.tree[id], role?.tree?.[person.role], clientId, preview.index) : [];
  }
  return { list, view };
}

export async function sharing(cards, viewer, clientId, given, authorized) {
  const { identity } = viewer, { permissions } = cards;
  if (!identity.can_manage_roles) fail(403, "forbidden");
  const check = async tx => {
    const client = await cards.seen(tx, viewer, clientId);
    if (!(await permissions.roles.effective(identity, tx)).can_manage_roles) fail(403, "forbidden");
    return client;
  };
  if (given === undefined) return permissions.snapshot(async tx => {
    const client = await check(tx);
    const people = await tx.query(`SELECT user_id, plane_projects FROM identities FULL JOIN role_assignments USING (user_id)`);
    const who = await cards.context.people(tx, people.map(row => row.user_id));
    const links = await tx.query("SELECT project_id::text AS project FROM oiksys_plane_owners WHERE client_id=$1", [clientId]);
    const index = registryIndex([{ id: clientId, plane_history: links.map(row => row.project) }]);
    const [current] = SERVICES.plane ? await tx.query("SELECT project_id::text AS project FROM oiksys_client_plane_links WHERE client_id=$1 AND valid_to IS NULL", [clientId]) : [];
    const rows = await Promise.all(people.map(({ user_id, plane_projects }) =>
      assignment(cards, tx, clientId, identity.id, user_id, who, { index, projects: plane_projects, project: current?.project })));
    const [made] = await tx.query("SELECT at FROM oiksys_client_audit WHERE client_id=$1 AND action='client_created' AND actor=$2", [clientId, identity.id]);
    return { schema_version: SCHEMA, client, created_by_me_at: made ? iso(made.at) : null,
      version: await permissions.version(tx), people: rows.filter(Boolean).map(row => row.view) };
  });

  exactly(given, ["version", "client_name", "user_id", "display_name", "role", "give", "inherit"]);
  const { version, user_id: id, give, inherit } = given;
  if (!Number.isSafeInteger(version) || version < 0 || typeof id !== "string" || !UUID.test(id) || typeof give !== "boolean" || typeof inherit !== "boolean") invalid();
  // Only the single client can change here. A role assignment can move without advancing the permission version.
  const next = async tx => {
    const client = await check(tx), entry = await assignment(cards, tx, clientId, identity.id, id, await cards.context.people(tx, [id]));
    if (!entry?.view.editable) fail(403, "forbidden");
    const { list, view } = entry;
    if (client.name !== given.client_name || view.display_name !== given.display_name || view.role !== given.role || give === view.sees) changed();
    const after = give ? [...list, clientId].sort() : list.filter(other => other !== clientId);
    if (!inherit) return after;
    // Undo of an inherited grant removes the exception only if the role gives exactly that list today.
    const role = view.role && (await permissions.templates(tx, view.role))[view.role], usual = role?.clientes?.leer ?? [];
    if (usual === "*" || usual.length !== after.length || !usual.every((other, index) => other === after[index])) changed();
    return null;
  };
  const clients = await permissions.snapshot(next);
  const result = await permissions.update(identity, { version, changes: [{ kind: "persona", user_id: id, app: "clientes", action: "leer", clients }] }, async tx => {
    const actor = await authorized(tx);
    if (!actor?.can_manage_roles) return null;
    if (JSON.stringify(await next(tx)) !== JSON.stringify(clients)) changed();
    return actor;
  });
  if (result.status !== 200) fail(result.status, result.body.error);
  return { schema_version: SCHEMA, version: result.body.version };
}
