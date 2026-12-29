import ES from "./es.js?v=asset-cache-1411";
// Account and tab rules for the administration panel. The BFF validates every change under the
// administrator's session. Roles use /api/admin/roles. Activation and deactivation use /api/admin/identities.
import { BRAND } from "./marca.js?v=asset-cache-1411";
import { LOGIN, PLANE } from "./installation.js?v=asset-cache-1411";
import { clientText, invited, phrase } from "./words.js?v=asset-cache-1411";
export const ROLES_URL = "/api/admin/roles", IDENTITIES_URL = "/api/admin/identities", MATRIX_URL = "/roles.json";
export const CLIENTS_URL = "/api/admin/clients", CONFIG_URL = "/api/admin/config", AUDIT_URL = "/api/admin/audit", ACCESS_URL = "/api/admin/access";
export const PERMISSIONS_URL = "/api/admin/permisos", AGENTS_URL = "/api/admin/agents";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid = value => typeof value === "string" && UUID.test(value);

// Tabs: each one is a piece of the panel that already exists, found by its mark. One that is not there does not show.
export const TABS = [
  { id: "personas", label: "Personas", selector: "[data-people]" },
  { id: "altas", label: "Altas y bajas", selector: "[data-accounts]" },
  { id: "clientes", label: invited("Clientes", "Personas invitadas"), selector: "[data-clients]" },
  { id: "adopcion", label: "Adopción", selector: "[data-adoption]" },
  { id: "ajustes", label: "Ajustes", selector: "[data-panel-blocks]" },
  { id: "jev", label: "Análisis de anuncios", selector: "[data-jev]" },
  { id: "acceso", label: "Roles y secciones", selector: "[data-access]" },
  { id: "permisos", label: "Permisos", selector: "[data-permisos]" },
  { id: "agentes", label: ES.agents.tab, selector: "[data-agents]" },
  { id: "registro", label: "Registro", selector: "[data-audit]" },
];
export function pickTab(hash, present) {
  const id = String(hash ?? "").replace(/^#/, "");
  return present.includes(id) ? id : present[0] ?? null;
}

// Roles that can be confirmed: those of the matrix except «client», which is automatic for guests.
export function parseMatrix(body) {
  if (!Array.isArray(body?.roles)) throw new Error("schema");
  return body.roles.filter(r => typeof r?.id === "string" && r.id !== "client" && typeof r.label === "string").map(r => ({ id: r.id, label: r.label }));
}

// A row with no boolean is_owner or is_guest does not show: the guards below depend on them.
export function parseRoles(body) {
  if (!Array.isArray(body?.users)) throw new Error("schema");
  return body.users.filter(u => uuid(u?.id) && typeof u.is_owner === "boolean" && typeof u.is_guest === "boolean").map(u => ({ id: u.id,
    name: typeof u.display_name === "string" && u.display_name && !u.display_name.includes("@") ? u.display_name : "Sin nombre",
    role: typeof u.role === "string" ? u.role : null, owner: u.is_owner === true, guest: u.is_guest === true,
    proposed: typeof u.proposal?.proposed_role === "string" ? u.proposal.proposed_role : null }));
}

// The agents of everybody (oiksys.admin-agents.v1). An answer that is not understood is an error, never «there are none».
export function parseAgents(body) {
  if (body?.schema_version !== "oiksys.admin-agents.v1" || !Array.isArray(body.agents)) throw new Error("schema");
  const t = ES.agents, date = seconds => Number.isSafeInteger(seconds) ? new Date(seconds * 1000) : null;
  return body.agents.map(one => {
    if (!uuid(one?.id) || typeof one.program !== "string" || typeof one.connected !== "boolean" || !uuid(one.person?.id) || !one.areas) throw new Error("schema");
    return { id: one.id, program: one.program, connected: one.connected, personId: one.person.id, person: one.person.display_name || t.noName,
      origin: one.verified === true ? t.backed(one.goes_to) : one.goes_to ? t.elsewhere(one.goes_to) : t.onDevice,
      since: date(one.created_at), last: date(one.last_used_at), ended: date(one.ended_at), may: agentMay(one), why: t.why[one.ended_by] ?? "" };
  });
}
// What its person allowed. Nothing goes beyond `mcp`, which the connector asks for on every call.
export function agentMay({ areas, allow_delete }) {
  const t = ES.agents.may, names = ES.agents.apps, rank = area => ["none", "read", "write"].indexOf(areas[area] ?? "none"), top = rank("mcp");
  if (top < 1) return t.nothing;
  // Of what is known it changes nothing: with that level it asks and drafts.
  const asks = Math.min(rank("context"), top) === 2;
  const at = level => Object.keys(names).filter(area => Math.min(rank(area), top) === level && !(asks && area === "context")).map(area => names[area]), read = at(1), write = at(2);
  const list = new Intl.ListFormat("es"), alone = !read.length && !write.length && !asks;
  return [alone ? (top === 2 ? t.write : t.read) : read.length && t.readIn(list.format(read)), asks && t.asks, write.length && t.writeIn(list.format(write)),
    (alone ? top === 2 : write.length) && allow_delete === true && t.erase].filter(Boolean).join(" · ");
}

// GET /api/admin/identities gives a row per link; here one per person is enough: their state and whether they have
// their own login.
export function parseIdentities(body) {
  if (!Array.isArray(body?.identities)) throw new Error("schema");
  const people = new Map();
  for (const row of body.identities) {
    if (!uuid(row?.id) || !["active", "disabled"].includes(row.status)) continue;
    const person = people.get(row.id) ?? { status: row.status, login: false, links: [] };
    if (typeof row.issuer === "string") person.login = true;
    if (typeof row.issuer === "string" && typeof row.subject === "string")
      person.links.push({ issuer: row.issuer, subject: row.subject, generation: uuid(row.generation) ? row.generation : null });
    people.set(row.id, person);
  }
  return people;
}

// Whoever administers, from /auth/session. With no UUID id or no boolean is_owner there is no «me»: nothing can be
// touched. The role of the session (text, or null with no role) goes with it: without it, it is not known which row is
// one's own and everything stays read-only.
export function parseMe(body) {
  const user = body?.user;
  return uuid(user?.id) && typeof user.is_owner === "boolean" && (user.role === null || typeof user.role === "string")
    && typeof body.csrf_token === "string" && body.csrf_token
    ? { id: user.id, owner: user.is_owner, role: user.role, csrf: body.csrf_token } : null;
}

// One row per person. `accounts` null = the own login is not there (404) or did not answer: the state is not known and
// neither activating nor deactivating is offered. `me` is parseMe() or null, and with null everything stays read-only.
// Deactivating and reactivating only for whoever has a login link: without it they do not come in through that login
// and the order changes nothing. Nobody deactivates themselves or an owner from here (a guard of the interface).
export function accountRows(users, accounts, me) {
  return users.filter(u => !u.guest).map(u => {
    const account = accounts ? accounts.get(u.id) ?? null : undefined;
    const status = account === undefined ? "unknown" : account === null ? "none" : account.status, login = account?.login === true;
    const action = !me || !login ? null : status === "active" && !u.owner && u.id !== me.id ? "desactivar" : status === "disabled" ? "activar" : null;
    // Own login: link whoever has no link; withdraw that of the login's issuer, with the same guard as
    // deactivating. Withdraw only if the list gives the generation of the link: the order carries it and the BFF does
    // not delete if it has changed. A BFF that does not give it would not check it either, and the order could remove
    // the login of another person. Only an owner links the login of an owner: anybody else gets a 403.
    const link = account?.links?.find(l => l.issuer === LOGIN_ISSUER) ?? null;
    const loginAction = !me || status === "unknown" ? null : !login ? (u.owner && !me.owner ? null : "enlazar")
      : link?.generation && !u.owner && u.id !== me.id ? "retirar" : null;
    return { ...u, status, login, action, loginAction, link, canRole: Boolean(me) && (!u.owner || me.owner) };
  }).sort((a, b) => (a.status === "disabled") - (b.status === "disabled") || a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

export const STATUS = {
  active: "Activa",
  disabled: "De baja",
  none: `Sin cuenta de ${BRAND}`,
  unknown: "No disponible",
};

export const roleBody = (id, role) => ({ user_id: id, role });
export const orderBody = (id, action) => ({ orden: action, user_id: id });
export const ADOPTED_ENROLLMENTS_URL = "/api/admin/adopted-enrollments";
export function parseAdoptedEnrollments(body) {
  if (body?.schema_version !== "oiksys.adopted-enrollments.v1" || !Array.isArray(body.people)) throw new Error("schema");
  const result = new Map();
  for (const row of body.people) {
    if (!uuid(row?.user_id) || !["ready", "pending", "sent", "rejected"].includes(row.state)
      || ((row.state === "ready") !== (row.request_id === null)) || (row.request_id !== null && !uuid(row.request_id)) || result.has(row.user_id)) throw new Error("schema");
    result.set(row.user_id, row);
  }
  return result;
}
// Persist the request before sending so a retry after an ambiguous browser response keeps the same UUID.
export function adoptedRequestId(storage, userId, create) {
  const key = `oiksys.adopted-resend.${userId}`;
  const stored = storage.getItem(key);
  if (stored !== null && !uuid(stored)) throw new Error("invalid stored request");
  const requestId = stored ?? create();
  if (!uuid(requestId)) throw new Error("invalid request");
  storage.setItem(key, requestId);
  if (storage.getItem(key) !== requestId) throw new Error("request storage unavailable");
  return { key, requestId };
}
export const DEACTIVATIONS_URL = "/api/equipo/v1/bajas";
const BLOCKING_DEACTIVATIONS = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada"]);
const OPEN_DEACTIVATIONS = new Set([...BLOCKING_DEACTIVATIONS, "verificar_bff", "reactivada"]);
const DEACTIVATION_STATES = new Set([...OPEN_DEACTIVATIONS, "hecha", "cancelada", "resuelta"]);
export const blocksDeactivation = row => BLOCKING_DEACTIVATIONS.has(row?.estado);
export function parseDeactivations(body) {
  if (body?.schema_version !== "oiksys-team.bajas.v1" || !Array.isArray(body.bajas)) throw new Error("schema");
  const open = new Map(), ids = new Set();
  for (const row of body.bajas) {
    if (!uuid(row?.id) || !uuid(row?.persona) || !uuid(row?.actor) || !DEACTIVATION_STATES.has(row.estado) || ids.has(row.id)) throw new Error("schema");
    ids.add(row.id);
    if (OPEN_DEACTIVATIONS.has(row.estado)) {
      const rows = open.get(row.persona) ?? [];
      if (blocksDeactivation(row) && rows.some(blocksDeactivation)) throw new Error("schema");
      rows.push(row); open.set(row.persona, rows);
    }
  }
  return open;
}
export function deactivationMessage(row) {
  if (row?.estado === "reactivada" && row.resultado === "vinculo_cambiado") return "El vínculo cambió durante la baja; revisa y recupera la cuenta anterior en Plane.";
  if (row?.estado === "reactivada") return "La persona se reactivó; recupera su membresía en Plane y compruébala aquí.";
  if (row?.estado === "verificar_bff") return "La baja de Plane se ha resuelto; falta comprobar el estado de la persona.";
  if (row?.resultado === "conflicto_clave") return "La clave de la baja está en conflicto; hace falta revisarla antes de continuar.";
  if (row?.estado === "resuelta") return row.resultado === "plane_ausente" ? "Comprobado: la membresía de Plane no existe." : "Recuperación de Plane comprobada.";
  if (row?.estado === "hecha") return row.resultado === "sin_vinculo" ? `Baja registrada en ${BRAND}; no hay vínculo con Plane.` : `Baja registrada en ${BRAND} y comprobada en Plane.`;
  if (row?.estado === "cancelada") return "No se ha enviado a Plane: la persona o su vínculo han cambiado.";
  if (row?.estado === "no_aplicada" || row?.estado === "rechazada") return `La baja en ${BRAND} está hecha; Plane queda pendiente. Puedes reintentar.`;
  return "La baja en Plane está sin confirmar; se está comprobando.";
}

// What the dialog says before confirming: what happens and what does not.
export function confirmText(row, action) {
  if (action === "desactivar") return `Dar de baja a ${row.name} en ${BRAND}. Se cortan sus sesiones de ${BRAND} y se pedirá también la baja de su membresía en Plane si tiene vínculo. `
    + `Si Plane no responde, su baja quedará pendiente y podrás comprobarla. Se puede reactivar ${BRAND}; la recuperación en Plane es manual.`;
  return `Reactivar a ${row.name} en ${BRAND}. Podrá volver a entrar con su login de ${BRAND}. Si su membresía de Plane se desactivó, se recupera allí manualmente.`;
}

// Linking the own login. Nobody types the issuer: the BFF does not expose it to Administración, so it is that of
// this installation's login (installation.js), with the fixed provider of src/installation.mjs (a test keeps them
// equal). The `sub` is the UUID of the user in Authentik (sub_mode=user_uuid), which Authentik gives in lower case. It
// is never linked by email address.
export const LOGIN_ISSUER = LOGIN + "/application/o/oiksys-app/";
// Where a person whose Plane membership was deactivated is recovered by hand (Administración and the panel).
export const PLANE_HOME = PLANE === null ? null : PLANE + "/";
export function parseSubject(text) {
  const value = String(text ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ? value : null;
}
export const shortSub = sub => sub.slice(0, 8) + "…";
// The person of the team exists in Plane: their id in this list is their Plane UUID, the one the order asks for.
export const linkBody = (row, subject, role) => ({ orden: "enlazar", issuer: LOGIN_ISSUER, subject, plane_user_id: row.id,
  nombre: row.name, ...(role ? { role } : {}) });
// Withdrawing carries the person and the generation that were read: the BFF only deletes if the link is still that one.
export const unlinkBody = row => ({ orden: "retirar", issuer: row.link.issuer, subject: row.link.subject, user_id: row.id, generation: row.link.generation });
export function loginConfirmText(row, order, subject) {
  if (order === "enlazar") return `Enlazar el login de ${BRAND} con ${row.name}. Quien entre con la cuenta ${shortSub(subject)} del login `
    + `entrará como ${row.name}. Comprueba que esa cuenta es suya. Se puede retirar.`;
  return `Retirar el login de ${BRAND} de ${row.name} (cuenta ${shortSub(row.link.subject)}). No podrá entrar con él y se cortan las sesiones `
    + "abiertas con él. Su cuenta de Plane no cambia. Se puede volver a enlazar.";
}
const LINK_ERRORS = {
  identity_taken: "Esa cuenta del login ya está enlazada con otra persona. No se ha cambiado nada.",
  user_has_identity: "Esta persona ya tiene otro login enlazado. Retíralo antes si quieres cambiarlo. No se ha cambiado nada.",
  plane_user_taken: `La cuenta de Plane de esta persona ya está unida a otra persona de ${BRAND}. No se ha cambiado nada.`,
  user_conflict: `La cuenta de Plane de esta persona ya está unida a otra persona de ${BRAND}. No se ha cambiado nada.`,
  preexisting: "Esta persona o esa cuenta ya existían por otra vía. No se ha cambiado nada: revisa la lista.",
  invalid_identity: "Esa cuenta no es válida. No se ha cambiado nada.",
  invalid_user: "Esta persona no tiene un UUID de Plane válido. No se ha cambiado nada.",
};

// What is said after writing: { message, settled }. Only a 200 with the expected body states anything. `settled` false
// = it is not known whether the write finished (network, 5xx, odd body): an immediate read could get ahead of the
// commit, so the block stays read-only until whoever administers asks to check it. The BFF gives 400, 401, 403 and 404
// before writing or undoing the transaction: they are final.
const DEFINITE = [400, 401, 403, 404];
const outcome = (message, settled = true) => ({ message, settled });
const unsure = status => outcome(accountMessage(status === 200 ? 0 : status), DEFINITE.includes(status));

export function roleOutcome(status, body, id, role) {
  if (status === 200 && body?.user_id === id && body?.role === role) return outcome("Rol confirmado y registrado.");
  if (status === 400) return outcome("Ese rol no se puede confirmar para esta persona.");
  return unsure(status);
}

export function orderOutcome(status, body, action) {
  if (status === 200 && body?.orden === action && body.resultado === true) return outcome("Hecho y registrado.");
  if (status === 200 && body?.orden === action && body.resultado === false) return outcome("No había nada que cambiar: ya estaba así o ya no existe.");
  if (status === 400 && body?.error?.code) return outcome("No se ha podido: la persona ha cambiado mientras tanto. Revisa la lista.");
  return unsure(status);
}

// enlazar: result {id, created}; created false = it was already linked to this person. retirar: true or false.
export function loginOutcome(status, body, order, row) {
  const result = status === 200 && body?.orden === order ? body.resultado : undefined;
  if (order === "enlazar" && result?.id === row.id && result.created === true) return outcome(`Login enlazado y registrado: ${row.name} ya tiene login de ${BRAND}.`);
  if (order === "enlazar" && result?.id === row.id && result.created === false) return outcome("Esa cuenta ya estaba enlazada con esta persona. No se ha cambiado nada.");
  if (order === "retirar" && result === true) return outcome("Login retirado y registrado.");
  if (order === "retirar" && result === false)
    return outcome(`No se ha retirado nada: ese login ya no estaba enlazado con ${row.name} como se veía. Revisa la lista.`);
  if (status === 400 && Object.hasOwn(LINK_ERRORS, body?.error?.code)) return outcome(LINK_ERRORS[body.error.code]);
  return unsure(status);
}

// With an unresolved write, the list is shown with no action: `me` null leaves everything read-only.
export const actor = (me, pending) => pending ? null : me;
// With Plane down, the last classification holds. «Dar de baja» does not depend on Plane, but it is only offered
// for the team with their own login and only closes those sessions; nothing similar is offered for a client, and Plane
// does not close their OikSys session: the text does not promise a general cut.
export const CUT_NOW = "Este ajuste se aplica en cuanto Plane confirma quién es cada persona; si Plane no responde, vale lo último que dijo."
  + ` «Dar de baja» en «Altas y bajas» cierra ya las sesiones del login de ${BRAND}, para quien se ofrezca.`
  + invited(" A los clientes", " A las personas invitadas") + " este panel no les ofrece una baja individual ni cierra su sesión; su acceso a Plane se gestiona en Plane.";
export const PENDING = "Espera un momento y pulsa «Comprobar» antes de volver a operar.";

// A failed refresh says nothing about a preceding write. Preserve the result already confirmed by the server.
export function roleMessage(status, notice = "") {
  if (status === 200) return notice;
  const reason = status === 401 ? accountMessage(401) : status === 403 ? ES.classification.denied : ES.classification.unavailable;
  return [notice, reason].filter(Boolean).join(" ");
}

export function accountMessage(status) {
  if (status === 401) return "Tu sesión ha terminado. Vuelve a entrar.";
  if (status === 403) return "No se ha cambiado nada: no tienes permiso o tu sesión ya no vale. Recarga la página.";
  if (status === 404) return `El login de ${BRAND} no está activo: las altas y bajas no están disponibles.`;
  if (status === 400) return "No se ha podido. No se ha cambiado nada.";
  return "No ha respondido. No sé si se ha hecho.";
}

// Clients (oiksys.clients.v1): apart from the team. The minimum; a name with @ does not show.
export function parseClients(body) {
  if (body?.schema_version !== "oiksys.clients.v1" || !Array.isArray(body.clients)) throw new Error("schema");
  return body.clients.filter(c => uuid(c?.id)).map(c => ({ id: c.id,
    name: typeof c.display_name === "string" && c.display_name && !c.display_name.includes("@") ? c.display_name : "Sin nombre" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

// Saving the settings of clients: as in «Altas y bajas», only a 200 with its version states anything; 409 (another
// change), 400, 401 and 403 are final; the rest leaves the tab read-only.
export function configOutcome(status, body) {
  if (status === 200 && Number.isInteger(body?.version)) return { message: invited("Guardado. Vale desde la siguiente petición de cada cliente.", "Guardado. Vale desde la siguiente petición de cada persona invitada."), settled: true };
  if ([400, 401, 403, 409].includes(status)) return { message: { 400: "Algún valor no es válido. No se ha guardado nada.", 401: accountMessage(401),
    403: accountMessage(403), 409: "Alguien cambió estos ajustes mientras tanto. Los he vuelto a cargar: revísalos y guarda otra vez." }[status], settled: true };
  return { message: accountMessage(0), settled: false };
}

// Audit log (oiksys.audit.v1): read-only. A malformed entry does not show; nor does a name with @.
const IDENTITY_ACTIONS = {
  user_disabled: "dio de baja a", user_active: "reactivó a", identity_linked: "enlazó el login de",
  identity_unlinked: "retiró el vínculo de login de", user_created: "creó la cuenta de",
  user_created_from_plane: "creó desde Plane la cuenta de", user_adopted: "adoptó la cuenta de Plane de", plane_linked: "enlazó con Plane a",
  created: "invitó a", sent: "envió una invitación a", resend_requested: "pidió reenviar la invitación de",
  resent: "reenvió la invitación de", cancel_requested: "pidió anular la invitación de", cancelled: "anuló la invitación de",
  rejected: "no pudo completar la invitación de", retry_scheduled: "dejó pendiente un reintento de la invitación de",
  retry_requested: "pidió reintentar la invitación de",
  adopted_resend_requested: "pidió reenviar el alta de", adopted_resent: "reenvió el alta de",
  adopted_resend_rejected: "no pudo reenviar el alta de", adopted_resend_retry_scheduled: "dejó pendiente el reenvío del alta de",
  mfa_required: "exigió segundo factor a", mfa_by_role: "dejó el segundo factor según el rol de",
  problem_deleted: "borró un problema que contó",
  ...ES.audit.identity,
};
const person = value => value && typeof value.id === "string"
  ? { id: value.id, name: typeof value.display_name === "string" && value.display_name && !value.display_name.includes("@") ? value.display_name : "" } : null;
export function parseAudit(body) {
  if (body?.schema_version !== "oiksys.audit.v1" || !Array.isArray(body.entries)) throw new Error("schema");
  const entries = body.entries.filter(e => Number.isInteger(e?.at) && ["rol", "ajuste", "acceso", "permiso", "identidad", "invitacion", "adopted_resend", "mfa", "membresia", "cliente", "agente", "problema"].includes(e.kind) && typeof e.action === "string")
    .map(e => ({ at: e.at, kind: e.kind, action: e.action, actor: person(e.actor), target: person(e.target), key: e.key, before: e.before, after: e.after,
      role: e.role, section: e.section, scope: e.scope, app: e.app, operation: e.operation, program: typeof e.program === "string" ? e.program : "",
      client: e.kind === "cliente" && typeof e.client?.name === "string" ? e.client.name : "" }));
  return { entries, next: typeof body.next === "string" && body.next ? body.next : null };
}
export const LEVEL = { full: "completo", partial: "parcial", none: "sin acceso" };
const who = p => p ? p.name || (p.id === "bff:clients-list" ? ES.audit.update : "Sin nombre") : "Alguien";
const shown = (value, role) => value === true ? "sí" : value === false ? "no" : value === null || value === undefined ? "nada"
  : Array.isArray(value) ? value.map(role).join(", ") || "nadie" : String(value);
// labels: { roles: Map(id → name), settings: Map(key → label), clients: Map(id → name) }, if they are known.
export function describe(entry, labels = {}) {
  const role = id => id ? labels.roles?.get(id) ?? id : "sin rol";
  if (entry.kind === "membresia") {
    const member = value => ({ team: "equipo", client: "invitada", null: "sin clasificar" })[value] ?? "sin clasificar";
    return `${who(entry.actor)} cambió la clasificación de ${who(entry.target)}: ${member(entry.before)} → ${member(entry.after)}`;
  }
  if (entry.kind === "agente" && Object.hasOwn(ES.audit.agent, entry.action)) return ES.audit.agent[entry.action](who(entry.actor), entry.program, who(entry.target));
  if (entry.kind === "rol") return `${who(entry.actor)} cambió el rol de ${who(entry.target)}: ${role(entry.before)} → ${role(entry.after)}`;
  if (entry.kind === "ajuste")
    return `${who(entry.actor)} cambió «${labels.settings?.get(entry.key) ?? entry.key}»: ${shown(entry.before, role)} → ${shown(entry.after, role)}`;
  if (entry.kind === "cliente") {
    const text = Object.hasOwn(ES.audit.client, entry.action) ? ES.audit.client[entry.action] : null;
    // The first load of the registry is an order of the server, with a name of its own that is not a person's.
    const by = uuid(entry.actor?.id) ? who(entry.actor) : ES.audit.host, quoted = value => typeof value === "string" && value ? `«${value}»` : "«Sin nombre»";
    return text ? text(by, quoted(entry.client), quoted(entry.before), quoted(entry.after)) : `${by}: ${entry.action} (${quoted(entry.client)})`;
  }
  if (Object.hasOwn(ES.audit.probe, entry.action)) return ES.audit.probe[entry.action];
  if (entry.action === "email_set") return ES.audit.emailSet(who(entry.target));
  if (entry.action?.startsWith("email_cleared_")) return ES.audit.emailCleared(who(entry.target));
  if (entry.action === "emergency_issued") return `Desde el servidor se emitió una entrada de emergencia para ${who(entry.target)}`;
  if (entry.action === "emergency_login") return `Desde el servidor se usó una entrada de emergencia para ${who(entry.target)}`;
  if (entry.kind === "acceso")
    return `${who(entry.actor)} cambió el acceso de ${role(entry.role)} a «${labels.sections?.get(entry.section) ?? entry.section}»: ${LEVEL[entry.before] ?? entry.before} → ${LEVEL[entry.after] ?? entry.after}`;
  if (entry.kind === "permiso") {
    const app = labels.apps?.get(entry.app) ?? entry.app, action = ACTION_LABEL[entry.operation] ?? entry.operation;
    const subject = entry.scope === "rol" ? `la plantilla del rol ${role(entry.role)}` : entry.scope === "agente"
      ? ES.agentPermissions.auditSubject(entry.target?.name || entry.target?.id || "—") : `la excepción de ${who(entry.target)}`;
    const value = v => v === null || v === undefined ? (entry.scope === "persona" ? "como su rol" : "nada")
      : entry.operation === "usar" && typeof v === "boolean" ? v ? "sí" : "no" : scopeLabel(v, labels.clients);
    return `${who(entry.actor)} cambió ${subject} en ${app} · ${action}: ${value(entry.before)} → ${value(entry.after)}`;
  }
  const verb = IDENTITY_ACTIONS[entry.action], by = entry.kind === "identidad" && !entry.actor ? ES.audit.host : who(entry.actor);
  return verb ? `${by} ${verb} ${who(entry.target)}` : `${by}: ${entry.action} (${who(entry.target)})`;
}

// Roles and sections (oiksys.access.v1): the access of each role to each section. The sections come from the
// build; here only the level of those served by the BFF changes. The BFF checks the own role and the session again.
export const FIXED_NOTE = "Los módulos (Anuncios, Tableros, Administración…) tienen el acceso fijo aquí: lo decide la identidad de cada módulo."
  + " Administración la tiene quien administra (Ajustes → «Quién administra»).";
const LEVEL_IDS = Object.keys(LEVEL);
export function parseAccess(body) {
  if (body?.schema_version !== "oiksys.access.v1" || !Number.isInteger(body.version) || !Array.isArray(body.sections) || !Array.isArray(body.roles))
    throw new Error("schema");
  const pair = list => list.filter(x => typeof x?.id === "string" && typeof x.label === "string").map(x => ({ id: x.id, label: x.label }));
  // Only the section that the BFF marks so can be edited (those of the BFF itself); a module, never.
  const sections = body.sections.filter(x => typeof x?.id === "string" && typeof x.label === "string")
    .map(x => ({ id: x.id, label: x.label, editable: x.editable === true })), roles = pair(body.roles);
  const access = Object.fromEntries(roles.map(r => [r.id, Object.fromEntries(sections.map(s => {
    const level = body.access?.[r.id]?.[s.id];
    return [s.id, LEVEL_IDS.includes(level) ? level : "none"];
  }))]));
  return { version: body.version, sections, roles, access };
}
export function accessChanges(read, draft) {
  const out = [];
  for (const role of read.roles) for (const section of read.sections.filter(s => s.editable))
    if (draft[role.id][section.id] !== read.access[role.id][section.id]) out.push({ role: role.id, section: section.id, level: draft[role.id][section.id] });
  return out;
}
// Who cannot touch a row: with no complete session, nobody; a role other than admin, its own row.
export const ownRowLocked = (me, roleId) => !me || (!me.owner && me.role !== "admin" && me.role === roleId);
export function accessOutcome(status, body) {
  if (status === 403 && body?.error === "own_role")
    return { message: "No se ha guardado: el acceso de tu propio rol solo lo cambia un administrador.", settled: true };
  const outcome = configOutcome(status, body);
  return status === 409 ? { ...outcome, message: "Alguien cambió el acceso mientras tanto. Lo he vuelto a cargar: revísalo y guarda otra vez." } : outcome;
}

// Permissions (oiksys.permisos.v1): the role is the template and each person may have exceptions that replace
// that of their role. The scope is "*" (all the clients), a list of clients or [] (nothing). Nothing is decided here:
// the BFF validates it and checks everything again; this only prepares what is seen and what is sent.
export const ACTION_LABEL = { leer: "Leer", editar: "Editar", borrar: "Borrar", ...ES.agentPermissions.actions };
export const cellKey = (key, app, action) => [key, app, action].join("|");
const validScope = value => value === "*" || (Array.isArray(value) && value.every(id => uuid(id) || /^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(id)));
function scopes(tree, keys, apps, actions) {
  const out = {};
  for (const key of keys) for (const app of apps) for (const action of app.actions ?? actions) {
    const value = tree?.[key]?.[app.id]?.[action];
    if (validScope(value) && (app.por_cliente || value === "*" || !value.length)) ((out[key] ??= {})[app.id] ??= {})[action] = value;
  }
  return out;
}
export function parsePermissions(body) {
  if (body?.schema_version !== "oiksys.permisos.v1" || !Number.isInteger(body.version) || !Array.isArray(body.apps)
    || !Array.isArray(body.actions) || !Array.isArray(body.roles)) throw new Error("schema");
  const apps = body.apps.filter(a => typeof a?.id === "string" && typeof a.label === "string").map(a => ({ id: a.id, label: a.label, por_cliente: a.por_cliente === true }));
  const actions = body.actions.filter(a => Object.hasOwn(ACTION_LABEL, a));
  for (const app of apps) {
    app.labels = body.action_labels?.[app.id] ?? {};
    app.actions = (body.app_actions?.[app.id] ?? actions).filter(a =>
      Object.hasOwn(ACTION_LABEL, a) || (/^[a-z][a-z0-9-]{0,31}$/.test(a) && Object.hasOwn(app.labels, a) && typeof app.labels[a] === "string"));
    // On an older server only the four per-client apps had agent grants.
    app.agent = body.agent_apps === undefined ? app.por_cliente && app.actions.includes("leer")
      : Array.isArray(body.agent_apps) && body.agent_apps.includes(app.id);
  }
  const roles = body.roles.filter(r => typeof r?.id === "string" && typeof r.label === "string" && r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  const people = Object.keys(body.exceptions ?? {}).filter(uuid);
  const agents = (body.agents ?? []).filter(a => /^ag_[a-z2-7]{20}$/.test(a?.agent_id ?? "") && typeof a.name === "string" && ["active", "paused"].includes(a.state));
  const tools = body.herramientas === undefined ? [] : body.herramientas;
  if (!Array.isArray(tools) || tools.some(h => typeof h?.nombre !== "string" || typeof h.titulo !== "string" || !(uuid(h.id) || /^legacy:[A-Za-z0-9_-]{1,2048}$/.test(h.id)) || !["published", "unpublished", "retired", "orphan"].includes(h.state))
    || new Set(tools.map(h => h.id)).size !== tools.length) throw new Error("schema");
  const toolScopes = (tree, keys) => Object.fromEntries(keys.flatMap(key => {
    const entries = tools.flatMap(h => {
      const value = tree?.[key]?.[h.id];
      if (value !== undefined && typeof value !== "boolean") throw new Error("schema");
      return value === undefined ? [] : [[h.id, value]];
    });
    return entries.length ? [[key, Object.fromEntries(entries)]] : [];
  }));
  const toolPeople = Object.keys(body.herramientas_personas ?? {}).filter(uuid);
  return { version: body.version, apps, actions, roles, agents, agent_grants: scopes(body.agent_grants, agents.map(a => a.agent_id), apps.filter(a => a.agent).map(a => ({ ...a, actions: ["leer"] })), ["leer"]), herramientas: tools,
    herramientas_roles: toolScopes(body.herramientas_roles, roles.map(r => r.id)),
    herramientas_personas: toolScopes(body.herramientas_personas, toolPeople),
    team_default: scopes({ team: body.team_default }, ["team"], apps, actions).team,
    templates: scopes(body.templates, roles.map(r => r.id), apps, actions), exceptions: scopes(body.exceptions, people, apps, actions),
    // Exceptions that the BFF does not understand: today they deny. They are repaired on saving that target.
    invalid: new Set((Array.isArray(body.invalid) ? body.invalid : []).filter(i => uuid(i?.user_id) && typeof i.app === "string" && typeof i.action === "string")
      .map(i => cellKey(i.user_id, i.app, i.action))) };
}
// «none», «all» or «some», for the selector of each cell.
export const scopeKind = value => value === "*" ? "all" : Array.isArray(value) && value.length ? "some" : "none";
// What the selector of a cell shows. `open`: whoever administers chose «Algunos clientes» and may not have ticked any
// yet; the list has to stay in view to tick the first one.
export function cellChoice(kind, current, open = false) {
  if (open) return "some";
  if (current === undefined) return kind === "persona" ? "inherit" : "none";
  return scopeKind(current);
}
// The value that is saved on choosing an option of the selector. `start`: the clients «Algunos clientes» begins with.
export function choiceValue(kind, choice, current, start = []) {
  if (choice === "inherit") return null;
  if (choice === "none") return kind === "persona" ? [] : null;
  if (choice === "all") return "*";
  return Array.isArray(current) ? current : start;
}
// The list «Clientes» of a role or of a person: the limit of every application by client. The BFF decides; this repeats
// its rule so that whoever gives an application sees at that moment what the list does not let through.
export const LIST = "clientes";
export const listOf = (draft, kind, key, roleId) => kind === "persona" ? effectiveScope(draft, roleId, key, LIST, "leer").value : draft.templates[key]?.[LIST]?.leer ?? [];
// owners: Map(Plane project → client). A project that is of no client known here is in no list, and is left as it is.
export function withinList(value, list, owners = new Map()) {
  if (list === "*") return { value, outside: [] };
  if (value === "*") return { value: list, outside: [] };
  const listed = new Set(list), kept = [], outside = [];
  for (const id of value) { const client = owners.get(id) ?? id; (listed.has(client) || !client.startsWith("cl_") ? kept : outside).push(id); }
  return { value: kept, outside };
}
// Who has a client in an application that is not in their list: it does not count there. Each role, and each person with
// something of their own in one of the two, because the others have what their role has. «Todos» is all those of the list, so
// it only counts here ("*") when the list is empty and it gives nothing.
export function outsideList(draft, apps, people, owners) {
  if (!apps.some(app => app.id === LIST)) return [];
  const look = (kind, key, roleId) => {
    const list = listOf(draft, kind, key, roleId), clients = new Set(), found = new Set();
    for (const app of apps) if (app.por_cliente && app.id !== LIST) for (const action of app.actions) {
      const given = kind === "rol" ? { value: draft.templates[key]?.[app.id]?.[action] ?? [] } : effectiveScope(draft, roleId, key, app.id, action);
      if (kind === "persona" && given.source !== "persona" && !ownsList(draft, key)) continue;
      if (given.value === "*") { if (!list.length) { clients.add("*"); found.add(app.label); } continue; }
      for (const id of withinList(given.value, list, owners).outside) { clients.add(owners.get(id) ?? id); found.add(app.label); }
    }
    return clients.size ? [{ kind, key, clients: clients.has("*") ? ["*"] : [...clients], apps: [...found] }] : [];
  };
  return [...Object.keys(draft.templates).flatMap(role => look("rol", role)), ...people.flatMap(({ id, role }) => look("persona", id, role))];
}
export const ownsList = (draft, userId) => draft.exceptions[userId]?.[LIST]?.leer !== undefined;
// names: Map(id → name of the project), if it is known. A client with no name shows with the start of its id.
export function scopeLabel(value, names = new Map()) {
  if (value === "*") return clientText("todos los clientes");
  if (!Array.isArray(value) || !value.length) return "nada";
  const shown = value.slice(0, 3).map(id => names.get(id) ?? phrase`cliente ${id.slice(0, 8)}`);
  return (value.length === 1 ? phrase`1 cliente: ` : phrase`${value.length} clientes: `) + shown.join(", ") + (value.length > 3 ? "…" : "");
}
// What holds for a person in an app and action, and where it comes from: the same as the BFF's resolution.
export function effectiveScope(draft, roleId, userId, app, action) {
  const own = draft.exceptions[userId]?.[app]?.[action];
  if (own !== undefined) return { value: own, source: "persona" };
  // Somebody of the team without a role yet has what every role starts with.
  const template = (roleId ? draft.templates[roleId] : draft.team_default)?.[app]?.[action];
  return template !== undefined ? { value: template, source: "rol" } : { value: [], source: "ninguna" };
}
export const SOURCE_LABEL = { persona: "Excepción", rol: "Del rol", ninguna: "Sin dar" };
// Writes a cell of the draft: null removes it (role: nothing; person: as their role).
export function setScope(draft, kind, key, app, action, value) {
  const tree = kind === "rol" ? draft.templates : kind === "agente" ? draft.agent_grants : draft.exceptions;
  if (kind === "persona") (draft.touched ??= new Set()).add(cellKey(key, app, action));
  if (value === null) { delete tree[key]?.[app]?.[action]; return; }
  ((tree[key] ??= {})[app] ??= {})[action] = Array.isArray(value) ? [...new Set(value)].sort() : value;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// What changes between what was read and the draft, in the format of the PUT.
export function permissionChanges(read, draft) {
  const out = [];
  const walk = (kind, before, after, keyName) => {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) for (const app of read.apps) for (const action of kind === "agente" ? (app.agent ? ["leer"] : []) : (app.actions ?? read.actions)) {
      const was = before[key]?.[app.id]?.[action], now = after[key]?.[app.id]?.[action];
      const repair = kind === "persona" && read.invalid?.has(cellKey(key, app.id, action)) && draft.touched?.has(cellKey(key, app.id, action));
      if (!same(was, now) || repair) out.push({ kind, [keyName]: key, app: app.id, action, clients: now ?? null });
    }
  };
  walk("rol", read.templates, draft.templates, "role");
  walk("persona", read.exceptions, draft.exceptions, "user_id");
  walk("agente", read.agent_grants ?? {}, draft.agent_grants ?? {}, "agent_id");
  for (const [kind, field, keyName] of [["rol", "herramientas_roles", "role"], ["persona", "herramientas_personas", "user_id"]]) {
    const before = read[field] ?? {}, after = draft[field] ?? {};
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) for (const tool of read.herramientas ?? []) {
      const was = before[key]?.[tool.id], now = after[key]?.[tool.id];
      if (!same(was, now)) out.push({ kind, [keyName]: key, herramienta: tool.id, action: "usar", permitido: now ?? null });
    }
  }
  return out;
}
// Who cannot touch what (the same guard as the BFF): with no complete session, nothing; one's own exceptions, only an
// owner; the template of one's own role, only an owner or the role admin.
export function permissionsLocked(me, kind, key) {
  if (!me) return true;
  if (me.owner || kind === "agente") return false;
  return kind === "persona" ? key === me.id : me.role !== "admin" && key === me.role;
}
// The permissions picker reads active clients from the administrator registry.
export function parseRegistryClients(body) {
  if (body?.schema_version !== "oiksys.client-registry.v1" || !Array.isArray(body.clients)) throw new Error("schema");
  return body.clients.filter(c => /^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(c?.id ?? "") && c.state === "active" && typeof c.name === "string" && c.name.trim())
    .map(c => ({ id: c.id, name: c.name, projects: (Array.isArray(c.plane_history) ? c.plane_history : []).filter(uuid) })).sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}
export function permissionsOutcome(status, body) {
  if (status === 403 && body?.error === "own_permissions")
    return { message: "No se ha guardado: tus propios permisos (y los de tu rol, si no es admin) solo los cambia un propietario.", settled: true };
  if (status === 400 && body?.error === "too_many_clients" && Number.isInteger(body.max)) return { message: ES.limit.tooMany(body.max, clientText("Todos los clientes")), settled: true };
  if (status === 413) return { message: ES.limit.tooBig, settled: true };
  const outcome = configOutcome(status, body);
  if (status === 200) return { ...outcome, message: "Guardado y registrado. Vale en la siguiente consulta de cada aplicación." };
  return status === 409 ? { ...outcome, message: "Alguien cambió los permisos mientras tanto. Los he vuelto a cargar: revísalos y guarda otra vez." } : outcome;
}
