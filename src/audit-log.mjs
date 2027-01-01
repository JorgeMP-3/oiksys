// The log of the Administration panel (oiksys.audit.v1): it reads, without writing anything, the audit
// tables kept by the BFF (also that of the access by role×section). With no addresses or subject of the
// login: who, when, what and about whom.
import { claimed, holdsAddress } from "./characters.mjs";
import { UUID } from "./roles.mjs";

export const AUDIT_LIMIT = 50, AUDIT_MAX = 200;
const CURSOR = /^(\d{1,16}):(acceso|adopted_resend|agente|ajuste|aplicacion|cliente|github|identidad|invitacion|lista|membresia|mfa|permiso|problema|rol):(\d{1,19})$/;

// `?limit=N&before=<cursor>&about=<person>`; anything else is a 400.
export function auditQuery(search) {
  const params = new URLSearchParams(search), keys = [...params.keys()];
  if (keys.some(key => !["limit", "before", "about"].includes(key)) || new Set(keys).size !== keys.length) return null;
  const limit = params.has("limit") ? Number(params.get("limit")) : AUDIT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > AUDIT_MAX) return null;
  const about = params.has("about") ? { about: params.get("about").toLowerCase() } : {};
  if (params.has("about") && !UUID.test(about.about)) return null;
  if (!params.has("before")) return { limit, before: null, ...about };
  const match = CURSOR.exec(params.get("before"));
  // Outside the range of bigint it would be a 503 of the database: it is a cursor we did not give, 400.
  if (!match || Number(match[1]) > Number.MAX_SAFE_INTEGER || BigInt(match[3]) > 9223372036854775807n) return null;
  return { limit, before: [Number(match[1]), match[2], match[3]], ...about };
}

const name = value => typeof value === "string" && !holdsAddress(value) ? value : "";
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

// Each save changes one program. Compare the two versions only for this page, even across a
// cursor or a gap in the sequence. Neither the lists nor the management details leave here.
async function applicationChanges(db, page) {
  const versions = page.filter(row => row.kind === "aplicacion").map(row => row.id);
  if (!versions.length) return new Map();
  const rows = await db.query(`SELECT p.version, p.programs,
    (SELECT programs FROM departure_programs WHERE version < p.version ORDER BY version DESC LIMIT 1) AS previous
    FROM departure_programs p WHERE p.version = ANY($1)`, [versions]);
  const changes = new Map();
  for (const row of rows) {
    const before = row.previous === null ? [] : parse(row.previous), after = parse(row.programs);
    if (!Array.isArray(before) || !Array.isArray(after)) continue;
    const added = after.length > before.length, [larger, smaller] = added ? [after, before] : [before, after];
    if (larger.length !== smaller.length + 1) continue;
    const link = larger.find(one => one.custom && !smaller.some(old => old.id === one.id));
    if (!link) continue;
    const program = claimed(link.name);
    changes.set(String(row.version), { action: added ? "link_added" : "link_removed", program: program && !program.includes("://") ? program : "" });
  }
  return changes;
}

/** `about`: only what was done to that person. */
export async function auditLog(db, { limit, before, about, activity }) {
  const asked = [...(before ?? []), ...(about ? [about] : [])];
  // The agent asks for days, never for a person. Keep changes outside its clients out of the limit too.
  if (activity) asked.push(activity.start, activity.end, activity.clients, activity.only);
  const window = activity && `at >= $2 AND at < $3 AND kind <> 'lista' AND
    (CASE WHEN kind = 'cliente' THEN key = ANY($4) ELSE NOT $5::boolean END)`;
  // The account and the linked Plane person can have different IDs. Match both
  // before paginating, keeping the original target on each entry.
  const aboutId = `$${asked.length + 1}`;
  const targets = about && `target IN (SELECT ${aboutId}::text
    UNION ALL SELECT id FROM oiksys_users WHERE plane_user_id = ${aboutId}
    UNION ALL SELECT plane_user_id FROM oiksys_users WHERE id = ${aboutId})`;
  const where = [window, before && "(at, kind, id) < ($2::bigint, $3::text, $4::bigint)", targets].filter(Boolean).join(" AND ");
  const events = `SELECT * FROM (
      SELECT confirmed_at AS at, 'rol' AS kind, id, actor_id AS actor, target_id AS target, 'role_confirmed' AS action,
        NULL AS key, previous_role AS before, new_role AS after, NULL AS role, NULL AS alias, NULL AS scope, NULL AS operation FROM role_audit
      UNION ALL SELECT changed_at, 'ajuste', id, actor_id, NULL, 'setting_changed', key, previous_value, new_value, NULL, NULL, NULL, NULL FROM settings_audit
      UNION ALL SELECT changed_at, 'acceso', id, actor_id, NULL, 'access_changed', section, previous_level, new_level, role, NULL, NULL, NULL FROM role_access_audit
      UNION ALL SELECT changed_at, 'permiso', id, actor_id, target_id, 'permission_changed', app, previous_clients, new_clients, role,
        NULL, scope, action FROM permisos_audit
      UNION ALL SELECT a.at, 'identidad', a.id, NULLIF(a.actor, 'host'), a.user_id, a.action, NULL, NULL, NULL, NULL, COALESCE(u.plane_user_id, a.plane_user_id), NULL, NULL
        FROM oiksys_identity_audit a LEFT JOIN oiksys_users u ON u.id = a.user_id
      UNION ALL SELECT at, 'cliente', id, actor, NULL, action, client_id, before, after, NULL, NULL, NULL, NULL FROM oiksys_client_audit
      UNION ALL SELECT a.at, 'invitacion', a.id, a.actor, i.user_id, a.action, NULL, NULL, NULL, NULL, NULL, NULL, NULL
        FROM invitation_audit a JOIN invitations i ON i.id = a.invitation_id
      UNION ALL SELECT at, 'adopted_resend', id, actor, user_id, action,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM adopted_resend_audit
      UNION ALL SELECT at, 'mfa', id, actor, user_id, CASE WHEN required THEN 'mfa_required' ELSE 'mfa_by_role' END,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM mfa_people_audit
      UNION ALL SELECT deleted_at, 'problema', id, actor, author, 'problem_deleted', NULL, NULL, NULL, NULL, NULL, NULL, NULL
        FROM problem_deletions
      UNION ALL SELECT changed_at, 'membresia', id, actor_id, user_id, 'membership_changed', NULL, previous_type, new_type,
        NULL, NULL, NULL, NULL FROM local_membership_audit
      UNION ALL SELECT a.at, 'agente', a.id, a.actor_id, a.person_id, a.action, a.program, NULL, NULL, NULL, NULL, NULL, NULL
        FROM agent_audit a WHERE NOT EXISTS (SELECT 1 FROM agent_audit done WHERE done.request_id = a.id)
      UNION ALL SELECT r.at, 'github', r.id, r.actor_id, NULL, r.action || '_requested', r.organisation, NULL, NULL, NULL, NULL, NULL, NULL
        FROM tool_connection_audit r WHERE r.request_id IS NULL AND NOT EXISTS (SELECT 1 FROM tool_connection_audit done WHERE done.request_id = r.id)
      UNION ALL SELECT at, 'lista', id, actor, NULL, 'list_loaded', NULL, clients::text, people::text, NULL, NULL, NULL, NULL FROM oiksys_list_loads
      UNION ALL SELECT at, 'aplicacion', version, actor, NULL, 'application_saved', NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM departure_programs
    ) e ${where && "WHERE " + where}`;
  // The closing report keeps client decisions individually. Repeated setup changes take one anonymous line per kind.
  const group = "kind, CASE WHEN kind = 'cliente' THEN id END";
  const listed = activity ? `SELECT *, sum(entries) OVER ()::int AS total FROM (
    SELECT DISTINCT ON (${group}) *, count(*) OVER (PARTITION BY ${group})::int AS entries
    FROM (${events}) filtered ORDER BY ${group}, at DESC, id DESC
  ) grouped` : events;
  const rows = await db.query(`${listed} ORDER BY at DESC, kind DESC, id DESC LIMIT $1`, [limit + 1, ...asked]);
  // The subject is the id that was audited: linking with Plane later does not change it. Its name is looked up by that
  // id and, if it is not there, by its Plane UUID.
  const page = rows.slice(0, limit), ids = [...new Set(page.flatMap(row => [row.actor, row.target, row.alias]).filter(Boolean))];
  // Only the administration page receives client lists and the reason for a handover.
  const permissions = activity ? [] : page.filter(row => row.kind === "permiso").map(row => row.id);
  const handed = new Map();
  if (permissions.length) for (const row of await db.query(
    "SELECT id, handover_from, added_clients FROM permisos_audit WHERE id = ANY($1) AND handover_from IS NOT NULL", [permissions])) {
    ids.push(row.handover_from);
    handed.set(row.id, row);
  }
  const names = new Map(ids.length
    ? (await db.query("SELECT user_id, name FROM identities WHERE user_id = ANY($1)", [ids])).map(row => [row.user_id, name(row.name)]) : []);
  const person = (id, alias = null) => id ? { id, display_name: names.get(id) || (alias && names.get(alias)) || "" } : null;
  // Registry of clients (oiksys.client-registry.v1): the client with today's name.
  const clientIds = [...new Set(page.filter(row => row.kind === "cliente").map(row => row.key))];
  const clients = new Map(clientIds.length
    ? (await db.query("SELECT id, name FROM oiksys_clients WHERE id = ANY($1)", [clientIds])).map(row => [row.id, row.name]) : []);
  const applications = await applicationChanges(db, page), last = page.at(-1);
  return {
    schema_version: "oiksys.audit.v1",
    ...(activity && { total: rows[0]?.total ?? 0 }),
    entries: page.map(row => ({
      ...(activity && { entries: row.entries }),
      at: Number(row.at), kind: row.kind, action: row.action, actor: person(row.actor), target: person(row.target, row.alias),
      ...(row.kind === "rol" ? { before: row.before, after: row.after } : {}),
      ...(row.kind === "membresia" ? { before: row.before, after: row.after } : {}),
      ...(row.kind === "ajuste" ? { key: row.key, before: parse(row.before), after: parse(row.after) } : {}),
      ...(row.kind === "permiso" ? { scope: row.scope, ...(row.role ? { role: row.role } : {}), app: row.key,
        operation: row.operation, before: parse(row.before), after: parse(row.after) } : {}),
      ...(row.kind === "permiso" && handed.has(row.id) ? { handover: { from: person(handed.get(row.id).handover_from), clients: handed.get(row.id).added_clients } } : {}),
      ...(row.kind === "agente" ? { program: row.key } : {}),
      ...(row.kind === "aplicacion" ? applications.get(String(row.id)) : {}),
      // Only how many: the clients and the people are each in their own entry.
      ...(row.kind === "lista" ? { clients: Number(row.before), people: Number(row.after) } : {}),
      ...(row.kind === "github" ? { organisation: row.key } : {}),
      ...(row.kind === "acceso" ? { role: row.role, section: row.key, before: row.before, after: row.after } : {}),
      ...(row.kind === "cliente" ? { client: { id: row.key, name: clients.get(row.key) ?? "" }, before: parse(row.before), after: parse(row.after) } : {}),
    })),
    next: rows.length > limit ? `${Number(last.at)}:${last.kind}:${last.id}` : null,
  };
}
