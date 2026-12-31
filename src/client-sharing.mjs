// The faces on an empty client. Only for administrators who see it. Use the same assignment,
// authority, lock, audit, version and removal record as Administración (oiksys-client-card-v1.md).
import { exactly, fail, invalid, iso } from "./context.mjs";
import { UUID } from "./roles.mjs";

const SCHEMA = "oiksys.client-sharing.v1";
const changed = () => fail(409, "version_conflict");

async function assignment(cards, tx, clientId, me, id, who) {
  const { permissions } = cards, person = await permissions.person(id, tx);
  if (person?.member_type !== "team" || id.toLowerCase() !== id || id === me) return null;
  const list = person.permisos.clientes?.leer ?? [], all = list === "*", name = who(id);
  const invalidList = row => row.app === "clientes" && row.action === "leer";
  const editable = !all && Boolean(name.display_name) && await permissions.roles.mayManage(tx, me, { people: [id] }) &&
    !(await permissions.exceptionRows(tx, id)).invalid.some(invalidList) &&
    (!person.role || !(await permissions.templateRows(tx, person.role)).invalid.some(invalidList));
  return { list, view: { ...name, role: person.role, inherited: person.sources.clientes?.leer !== "persona",
    sees: all || list.includes(clientId), all, editable } };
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
    const ids = (await tx.query("SELECT user_id FROM identities UNION SELECT user_id FROM role_assignments")).map(row => row.user_id);
    const who = await cards.context.people(tx, ids);
    const rows = await Promise.all(ids.map(id => assignment(cards, tx, clientId, identity.id, id, who)));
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
