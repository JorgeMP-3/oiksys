import ES from "./es.js?v=asset-cache-1411";
// Reglas sin DOM de las pestañas y de «Altas y bajas» (#205): rol y estado de cada persona en OikSys.
// El panel no decide nada: lee y escribe en el BFF con la sesión de quien administra. Rol por /api/admin/roles;
// alta y baja con las órdenes activar y desactivar de /api/admin/identities (#217). El BFF vuelve a comprobarlo todo.
import { MARCA } from "./marca.js?v=asset-cache-1411";
import { LOGIN, PLANE } from "./installation.js?v=asset-cache-1411";
export const ROLES_URL = "/api/admin/roles", IDENTITIES_URL = "/api/admin/identities", MATRIX_URL = "/roles.json";
export const CLIENTS_URL = "/api/admin/clients", CONFIG_URL = "/api/admin/config", AUDIT_URL = "/api/admin/audit", ACCESS_URL = "/api/admin/access";
export const PERMISOS_URL = "/api/admin/permisos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid = value => typeof value === "string" && UUID.test(value);

// Pestañas: cada una es un trozo del panel que ya existe, buscado por su marca. Una que no está no sale.
export const TABS = [
  { id: "personas", label: "Personas", selector: "[data-people]" },
  { id: "altas", label: "Altas y bajas", selector: "[data-accounts]" },
  { id: "clientes", label: "Clientes", selector: "[data-clients]" },
  { id: "adopcion", label: "Adopción", selector: "[data-adoption]" },
  { id: "ajustes", label: "Ajustes", selector: "[data-panel-blocks]" },
  { id: "jev", label: "Lectura de Jev", selector: "[data-jev]" },
  { id: "acceso", label: "Roles y secciones", selector: "[data-access]" },
  { id: "permisos", label: "Permisos", selector: "[data-permisos]" },
  { id: "registro", label: "Registro", selector: "[data-audit]" },
];
export function pickTab(hash, present) {
  const id = String(hash ?? "").replace(/^#/, "");
  return present.includes(id) ? id : present[0] ?? null;
}

// Roles que se pueden confirmar: los de la matriz menos «client», que es automático para los invitados.
export function parseMatrix(body) {
  if (!Array.isArray(body?.roles)) throw new Error("schema");
  return body.roles.filter(r => typeof r?.id === "string" && r.id !== "client" && typeof r.label === "string").map(r => ({ id: r.id, label: r.label }));
}

// Una fila sin is_owner o is_guest booleanos no sale: las guardas de abajo dependen de ellos (R3 de cx4).
export function parseRoles(body) {
  if (!Array.isArray(body?.users)) throw new Error("schema");
  return body.users.filter(u => uuid(u?.id) && typeof u.is_owner === "boolean" && typeof u.is_guest === "boolean").map(u => ({ id: u.id,
    name: typeof u.display_name === "string" && u.display_name && !u.display_name.includes("@") ? u.display_name : "Sin nombre",
    role: typeof u.role === "string" ? u.role : null, owner: u.is_owner === true, guest: u.is_guest === true,
    proposed: typeof u.proposal?.proposed_role === "string" ? u.proposal.proposed_role : null }));
}

// GET /api/admin/identities da una fila por vínculo; aquí basta una por persona: su estado y si tiene login propio.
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

// Quien administra, de /auth/session. Sin id UUID o sin is_owner booleano no hay «yo»: nada se puede tocar (R3 de cx4).
// El rol de la sesión (texto, o null sin rol) va con ella: sin él no se sabe qué fila es la propia y todo queda en
// solo lectura (P2 de cx4, #247).
export function parseMe(body) {
  const user = body?.user;
  return uuid(user?.id) && typeof user.is_owner === "boolean" && (user.role === null || typeof user.role === "string")
    && typeof body.csrf_token === "string" && body.csrf_token
    ? { id: user.id, owner: user.is_owner, role: user.role, csrf: body.csrf_token } : null;
}

// Una fila por persona. `accounts` null = el login propio no está (404) o no respondió: el estado no se sabe y no
// se ofrece alta ni baja. `me` es parseMe() o null, y con null todo queda en solo lectura. Baja y reactivación
// solo para quien tiene vínculo de login: sin él no entra por ese login y la orden no cambia nada (R2 de cx4).
// Nadie se da de baja a sí mismo ni da de baja a un propietario desde aquí (guarda de interfaz).
export function accountRows(users, accounts, me) {
  return users.filter(u => !u.guest).map(u => {
    const account = accounts ? accounts.get(u.id) ?? null : undefined;
    const status = account === undefined ? "unknown" : account === null ? "none" : account.status, login = account?.login === true;
    const action = !me || !login ? null : status === "active" && !u.owner && u.id !== me.id ? "desactivar" : status === "disabled" ? "activar" : null;
    // Login propio (#416): enlazar a quien no tiene vínculo; retirar el del emisor del login, con la misma guarda que la baja.
    // Retirar solo si la lista da la generación del vínculo: la orden la lleva y el BFF no borra si ha cambiado. Un
    // BFF que no la da tampoco la comprobaría, y la orden podría quitar el login a otra persona (NO APTO de cxj en #471).
    const link = account?.links?.find(l => l.issuer === LOGIN_ISSUER) ?? null;
    const loginAction = !me || status === "unknown" ? null : !login ? "enlazar"
      : link?.generation && !u.owner && u.id !== me.id ? "retirar" : null;
    return { ...u, status, login, action, loginAction, link, canRole: Boolean(me) && (!u.owner || me.owner) };
  }).sort((a, b) => (a.status === "disabled") - (b.status === "disabled") || a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

export const STATUS = {
  active: "Activa",
  disabled: "De baja",
  none: `Sin cuenta de ${MARCA}`,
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
export const BAJAS_URL = "/api/equipo/v1/bajas";
const BAJA_BLOCKING = new Set(["preparada", "enviando", "desconocida", "no_aplicada", "rechazada"]);
const BAJA_OPEN = new Set([...BAJA_BLOCKING, "verificar_bff", "reactivada"]);
const BAJA_STATES = new Set([...BAJA_OPEN, "hecha", "cancelada", "resuelta"]);
export const bajaBloquea = row => BAJA_BLOCKING.has(row?.estado);
export function parseBajas(body) {
  if (body?.schema_version !== "oiksys-team.bajas.v1" || !Array.isArray(body.bajas)) throw new Error("schema");
  const open = new Map(), ids = new Set();
  for (const row of body.bajas) {
    if (!uuid(row?.id) || !uuid(row?.persona) || !uuid(row?.actor) || !BAJA_STATES.has(row.estado) || ids.has(row.id)) throw new Error("schema");
    ids.add(row.id);
    if (BAJA_OPEN.has(row.estado)) {
      const rows = open.get(row.persona) ?? [];
      if (bajaBloquea(row) && rows.some(bajaBloquea)) throw new Error("schema");
      rows.push(row); open.set(row.persona, rows);
    }
  }
  return open;
}
export function bajaMessage(row) {
  if (row?.estado === "reactivada" && row.resultado === "vinculo_cambiado") return "El vínculo cambió durante la baja; revisa y recupera la cuenta anterior en Plane.";
  if (row?.estado === "reactivada") return "La persona se reactivó; recupera su membresía en Plane y compruébala aquí.";
  if (row?.estado === "verificar_bff") return "La baja de Plane se ha resuelto; falta comprobar el estado de la persona.";
  if (row?.resultado === "conflicto_clave") return "La clave de la baja está en conflicto; hace falta revisarla antes de continuar.";
  if (row?.estado === "resuelta") return row.resultado === "plane_ausente" ? "Comprobado: la membresía de Plane no existe." : "Recuperación de Plane comprobada.";
  if (row?.estado === "hecha") return row.resultado === "sin_vinculo" ? `Baja registrada en ${MARCA}; no hay vínculo con Plane.` : `Baja registrada en ${MARCA} y comprobada en Plane.`;
  if (row?.estado === "cancelada") return "No se ha enviado a Plane: la persona o su vínculo han cambiado.";
  if (row?.estado === "no_aplicada" || row?.estado === "rechazada") return `La baja en ${MARCA} está hecha; Plane queda pendiente. Puedes reintentar.`;
  return "La baja en Plane está sin confirmar; se está comprobando.";
}

// Lo que dice el diálogo antes de confirmar: qué pasa y qué no.
export function confirmText(row, action) {
  if (action === "desactivar") return `Dar de baja a ${row.name} en ${MARCA}. Se cortan sus sesiones de ${MARCA} y se pedirá también la baja de su membresía en Plane si tiene vínculo. `
    + `Si Plane no responde, su baja quedará pendiente y podrás comprobarla. Se puede reactivar ${MARCA}; la recuperación en Plane es manual.`;
  return `Reactivar a ${row.name} en ${MARCA}. Podrá volver a entrar con su login de ${MARCA}. Si su membresía de Plane se desactivó, se recupera allí manualmente.`;
}

// Enlazar el login propio (#416). El issuer no lo teclea nadie: el BFF no lo expone a Administración, así que es
// el del login de esta instalación (installation.js), con el proveedor fijo de src/auth-oidc/client.mjs (un test los
// mantiene iguales). El `sub` es el UUID del
// usuario en Authentik (sub_mode=user_uuid), que Authentik da en minúsculas. Nunca se enlaza por correo.
export const LOGIN_ISSUER = LOGIN + "/application/o/oiksys-app/";
// Where a person whose Plane membership was deactivated is recovered by hand (Administración and the panel).
export const PLANE_HOME = PLANE + "/";
export function parseSubject(text) {
  const value = String(text ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ? value : null;
}
export const shortSub = sub => sub.slice(0, 8) + "…";
// La persona del equipo existe en Plane: su id en esta lista es su UUID de Plane, el que pide la orden.
export const linkBody = (row, subject, role) => ({ orden: "enlazar", issuer: LOGIN_ISSUER, subject, plane_user_id: row.id,
  nombre: row.name, ...(role ? { role } : {}) });
// Retirar lleva la persona y la generación leídas: el BFF solo borra si el vínculo sigue siendo ese.
export const unlinkBody = row => ({ orden: "retirar", issuer: row.link.issuer, subject: row.link.subject, user_id: row.id, generation: row.link.generation });
export function loginConfirmText(row, order, subject) {
  if (order === "enlazar") return `Enlazar el login de ${MARCA} con ${row.name}. Quien entre con la cuenta ${shortSub(subject)} del login `
    + `entrará como ${row.name}. Comprueba que esa cuenta es suya. Se puede retirar.`;
  return `Retirar el login de ${MARCA} de ${row.name} (cuenta ${shortSub(row.link.subject)}). No podrá entrar con él y se cortan las sesiones `
    + "abiertas con él. Su cuenta de Plane no cambia. Se puede volver a enlazar.";
}
const LINK_ERRORS = {
  identity_taken: "Esa cuenta del login ya está enlazada con otra persona. No se ha cambiado nada.",
  user_has_identity: "Esta persona ya tiene otro login enlazado. Retíralo antes si quieres cambiarlo. No se ha cambiado nada.",
  plane_user_taken: `La cuenta de Plane de esta persona ya está unida a otra persona de ${MARCA}. No se ha cambiado nada.`,
  user_conflict: `La cuenta de Plane de esta persona ya está unida a otra persona de ${MARCA}. No se ha cambiado nada.`,
  preexisting: "Esta persona o esa cuenta ya existían por otra vía. No se ha cambiado nada: revisa la lista.",
  invalid_identity: "Esa cuenta no es válida. No se ha cambiado nada.",
  invalid_user: "Esta persona no tiene un UUID de Plane válido. No se ha cambiado nada.",
};

// Qué se dice tras escribir: { message, settled }. Solo un 200 con el cuerpo esperado afirma algo. `settled`
// false = no se sabe si la escritura terminó (red, 5xx, cuerpo raro): una lectura inmediata podría adelantarse
// al commit, así que el bloque queda en solo lectura hasta que quien administra pida comprobarlo (R4 y R5 de cx4).
// 400, 401, 403 y 404 los da el BFF antes de escribir o deshaciendo la transacción: son definitivos.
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

// enlazar: resultado {id, created}; created false = ya estaba enlazada a esta persona. retirar: true o false.
export function loginOutcome(status, body, order, row) {
  const result = status === 200 && body?.orden === order ? body.resultado : undefined;
  if (order === "enlazar" && result?.id === row.id && result.created === true) return outcome(`Login enlazado y registrado: ${row.name} ya tiene login de ${MARCA}.`);
  if (order === "enlazar" && result?.id === row.id && result.created === false) return outcome("Esa cuenta ya estaba enlazada con esta persona. No se ha cambiado nada.");
  if (order === "retirar" && result === true) return outcome("Login retirado y registrado.");
  if (order === "retirar" && result === false)
    return outcome(`No se ha retirado nada: ese login ya no estaba enlazado con ${row.name} como se veía. Revisa la lista.`);
  if (status === 400 && Object.hasOwn(LINK_ERRORS, body?.error?.code)) return outcome(LINK_ERRORS[body.error.code]);
  return unsure(status);
}

// Con una escritura sin resolver, la lista se enseña sin ninguna acción: `me` null deja todo en solo lectura.
export const actor = (me, pending) => pending ? null : me;
// Decisión B de #235: con Plane caído vale la última clasificación. «Dar de baja» no depende de Plane, pero solo se
// ofrece al equipo con login propio y solo cierra esas sesiones (R4 de cx4); a un cliente no se le ofrece nada parecido
// y Plane no cierra su sesión de OikSys (R5): el texto no promete un corte general.
export const CUT_NOW = "Este ajuste se aplica en cuanto Plane confirma quién es cada persona; si Plane no responde, vale lo último que dijo."
  + ` «Dar de baja» en «Altas y bajas» cierra ya las sesiones del login de ${MARCA}, para quien se ofrezca.`
  + " A los clientes este panel no les ofrece una baja individual ni cierra su sesión; su acceso a Plane se gestiona en Plane.";
export const PENDING = "Espera un momento y pulsa «Comprobar» antes de volver a operar.";

export function roleMessage(status) { return status === 200 ? "" : accountMessage(status); }

export function accountMessage(status) {
  if (status === 401) return "Tu sesión ha terminado. Vuelve a entrar.";
  if (status === 403) return "No se ha cambiado nada: no tienes permiso o tu sesión ya no vale. Recarga la página.";
  if (status === 404) return `El login de ${MARCA} no está activo: las altas y bajas no están disponibles.`;
  if (status === 400) return "No se ha podido. No se ha cambiado nada.";
  return "No ha respondido. No sé si se ha hecho.";
}

// Clientes (oiksys.clients.v1, #205): aparte del equipo. Lo mínimo; un nombre con @ no sale.
export function parseClients(body) {
  if (body?.schema_version !== "oiksys.clients.v1" || !Array.isArray(body.clients)) throw new Error("schema");
  return body.clients.filter(c => uuid(c?.id)).map(c => ({ id: c.id,
    name: typeof c.display_name === "string" && c.display_name && !c.display_name.includes("@") ? c.display_name : "Sin nombre" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

// Guardar los ajustes de clientes (R3 de cx4, #235): como en Altas y bajas, solo un 200 con su versión afirma
// algo; 409 (otro cambio), 400, 401 y 403 son definitivos; lo demás deja la pestaña en solo lectura.
export function configOutcome(status, body) {
  if (status === 200 && Number.isInteger(body?.version)) return { message: "Guardado. Vale desde la siguiente petición de cada cliente.", settled: true };
  if ([400, 401, 403, 409].includes(status)) return { message: { 400: "Algún valor no es válido. No se ha guardado nada.", 401: accountMessage(401),
    403: accountMessage(403), 409: "Alguien cambió estos ajustes mientras tanto. Los he vuelto a cargar: revísalos y guarda otra vez." }[status], settled: true };
  return { message: accountMessage(0), settled: false };
}

// Registro (oiksys.audit.v1, oiksys#137): solo lectura. Una entrada mal formada no sale; el nombre con @, tampoco.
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
};
const person = value => value && typeof value.id === "string"
  ? { id: value.id, name: typeof value.display_name === "string" && value.display_name && !value.display_name.includes("@") ? value.display_name : "" } : null;
export function parseAudit(body) {
  if (body?.schema_version !== "oiksys.audit.v1" || !Array.isArray(body.entries)) throw new Error("schema");
  const entries = body.entries.filter(e => Number.isInteger(e?.at) && ["rol", "ajuste", "acceso", "permiso", "identidad", "invitacion", "adopted_resend", "mfa", "membresia"].includes(e.kind) && typeof e.action === "string")
    .map(e => ({ at: e.at, kind: e.kind, action: e.action, actor: person(e.actor), target: person(e.target), key: e.key, before: e.before, after: e.after,
      role: e.role, section: e.section, scope: e.scope, app: e.app, operation: e.operation }));
  return { entries, next: typeof body.next === "string" && body.next ? body.next : null };
}
export const LEVEL = { full: "completo", partial: "parcial", none: "sin acceso" };
const who = p => p ? p.name || "Sin nombre" : "Alguien";
const shown = (value, role) => value === true ? "sí" : value === false ? "no" : value === null || value === undefined ? "nada"
  : Array.isArray(value) ? value.map(role).join(", ") || "nadie" : String(value);
// labels: { roles: Map(id → nombre), settings: Map(clave → etiqueta) }, si se conocen.
export function describe(entry, labels = {}) {
  const role = id => id ? labels.roles?.get(id) ?? id : "sin rol";
  if (entry.kind === "membresia") {
    const member = value => ({ team: "equipo", client: "invitada", null: "sin clasificar" })[value] ?? "sin clasificar";
    return `${who(entry.actor)} cambió la clasificación de ${who(entry.target)}: ${member(entry.before)} → ${member(entry.after)}`;
  }
  if (entry.kind === "rol") return `${who(entry.actor)} cambió el rol de ${who(entry.target)}: ${role(entry.before)} → ${role(entry.after)}`;
  if (entry.kind === "ajuste")
    return `${who(entry.actor)} cambió «${labels.settings?.get(entry.key) ?? entry.key}»: ${shown(entry.before, role)} → ${shown(entry.after, role)}`;
  if (entry.action === "emergency_issued") return `Desde el host se emitió una entrada de emergencia para ${who(entry.target)}`;
  if (entry.action === "emergency_login") return `Desde el host se usó una entrada de emergencia para ${who(entry.target)}`;
  if (entry.kind === "acceso")
    return `${who(entry.actor)} cambió el acceso de ${role(entry.role)} a «${labels.sections?.get(entry.section) ?? entry.section}»: ${LEVEL[entry.before] ?? entry.before} → ${LEVEL[entry.after] ?? entry.after}`;
  if (entry.kind === "permiso") {
    const app = labels.apps?.get(entry.app) ?? entry.app, action = ACTION_LABEL[entry.operation] ?? entry.operation;
    const subject = entry.scope === "rol" ? `la plantilla del rol ${role(entry.role)}` : entry.scope === "agente"
      ? ES.agentPermissions.auditSubject(entry.target?.name || entry.target?.id || "—") : `la excepción de ${who(entry.target)}`;
    const value = v => v === null || v === undefined ? (entry.scope === "persona" ? "como su rol" : "nada")
      : entry.operation === "usar" && typeof v === "boolean" ? v ? "sí" : "no" : scopeLabel(v);
    return `${who(entry.actor)} cambió ${subject} en ${app} · ${action}: ${value(entry.before)} → ${value(entry.after)}`;
  }
  const verb = IDENTITY_ACTIONS[entry.action];
  return verb ? `${who(entry.actor)} ${verb} ${who(entry.target)}` : `${who(entry.actor)}: ${entry.action} (${who(entry.target)})`;
}

// Roles y secciones (oiksys.access.v1, oiksys#140): el acceso de cada rol a cada sección. Las secciones vienen
// del build; aquí solo cambia el nivel de las que sirve el BFF. El BFF vuelve a comprobar el rol propio y la sesión.
export const FIXED_NOTE = "Los módulos (Anuncios, Tableros, Administración…) tienen el acceso fijo aquí: lo decide la identidad de cada módulo."
  + " Administración la tiene quien administra (Ajustes → «Quién administra»).";
const LEVEL_IDS = Object.keys(LEVEL);
export function parseAccess(body) {
  if (body?.schema_version !== "oiksys.access.v1" || !Number.isInteger(body.version) || !Array.isArray(body.sections) || !Array.isArray(body.roles))
    throw new Error("schema");
  const pair = list => list.filter(x => typeof x?.id === "string" && typeof x.label === "string").map(x => ({ id: x.id, label: x.label }));
  // Solo es editable la sección que el BFF marca así (las del propio BFF); un módulo, nunca (alcance de cc1).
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
// Quién no puede tocar una fila: sin sesión completa, nadie; un rol que no es admin, su propia fila.
export const ownRowLocked = (me, roleId) => !me || (!me.owner && me.role !== "admin" && me.role === roleId);
export function accessOutcome(status, body) {
  if (status === 403 && body?.error === "own_role")
    return { message: "No se ha guardado: el acceso de tu propio rol solo lo cambia un administrador.", settled: true };
  const outcome = configOutcome(status, body);
  return status === 409 ? { ...outcome, message: "Alguien cambió el acceso mientras tanto. Lo he vuelto a cargar: revísalo y guarda otra vez." } : outcome;
}

// Permisos (oiksys.permisos.v1, #255/#256): el rol es la plantilla y cada persona puede tener excepciones que
// sustituyen a la de su rol. El alcance es "*" (todos los clientes), una lista de clientes o [] (nada). Aquí no se
// decide nada: el BFF lo valida y lo vuelve a comprobar todo; esto solo prepara lo que se ve y lo que se manda.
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
export function parsePermisos(body) {
  if (body?.schema_version !== "oiksys.permisos.v1" || !Number.isInteger(body.version) || !Array.isArray(body.apps)
    || !Array.isArray(body.actions) || !Array.isArray(body.roles)) throw new Error("schema");
  const apps = body.apps.filter(a => typeof a?.id === "string" && typeof a.label === "string").map(a => ({ id: a.id, label: a.label, por_cliente: a.por_cliente === true }));
  const actions = body.actions.filter(a => Object.hasOwn(ACTION_LABEL, a));
  for (const app of apps) app.actions = (body.app_actions?.[app.id] ?? actions).filter(a => Object.hasOwn(ACTION_LABEL, a));
  const roles = body.roles.filter(r => typeof r?.id === "string" && typeof r.label === "string" && r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  const people = Object.keys(body.exceptions ?? {}).filter(uuid);
  const agents = (body.agents ?? []).filter(a => /^ag_[a-z2-7]{20}$/.test(a?.agent_id ?? "") && typeof a.name === "string" && ["active", "paused"].includes(a.state));
  const herramientas = body.herramientas === undefined ? [] : body.herramientas;
  if (!Array.isArray(herramientas) || herramientas.some(h => typeof h?.nombre !== "string" || typeof h.titulo !== "string" || !(uuid(h.id) || /^legacy:[A-Za-z0-9_-]{1,2048}$/.test(h.id)) || !["published", "unpublished", "retired", "orphan"].includes(h.state))
    || new Set(herramientas.map(h => h.id)).size !== herramientas.length) throw new Error("schema");
  const toolScopes = (tree, keys) => Object.fromEntries(keys.flatMap(key => {
    const entries = herramientas.flatMap(h => {
      const value = tree?.[key]?.[h.id];
      if (value !== undefined && typeof value !== "boolean") throw new Error("schema");
      return value === undefined ? [] : [[h.id, value]];
    });
    return entries.length ? [[key, Object.fromEntries(entries)]] : [];
  }));
  const toolPeople = Object.keys(body.herramientas_personas ?? {}).filter(uuid);
  return { version: body.version, apps, actions, roles, agents, agent_grants: scopes(body.agent_grants, agents.map(a => a.agent_id), apps.filter(a => ["plane", "anuncios", "crm", "tableros"].includes(a.id)), ["leer"]), herramientas,
    herramientas_roles: toolScopes(body.herramientas_roles, roles.map(r => r.id)),
    herramientas_personas: toolScopes(body.herramientas_personas, toolPeople),
    templates: scopes(body.templates, roles.map(r => r.id), apps, actions), exceptions: scopes(body.exceptions, people, apps, actions),
    // Excepciones que el BFF no entiende: hoy deniegan. Se reparan al guardar ese destino (cx4, #276).
    invalid: new Set((Array.isArray(body.invalid) ? body.invalid : []).filter(i => uuid(i?.user_id) && typeof i.app === "string" && typeof i.action === "string")
      .map(i => cellKey(i.user_id, i.app, i.action))) };
}
// «none», «all» o «some», para el selector de cada celda.
export const scopeKind = value => value === "*" ? "all" : Array.isArray(value) && value.length ? "some" : "none";
// Lo que enseña el selector de una celda. `open`: quien administra eligió «Algunos clientes» y puede no haber marcado
// ninguno todavía; la lista tiene que seguir a la vista para marcar el primero (NO APTO de cx4 en c72c640).
export function cellChoice(kind, current, open = false) {
  if (open) return "some";
  if (current === undefined) return kind === "persona" ? "inherit" : "none";
  return scopeKind(current);
}
// El valor que se guarda al elegir una opción del selector.
export function choiceValue(kind, choice, current) {
  if (choice === "inherit") return null;
  if (choice === "none") return kind === "persona" ? [] : null;
  if (choice === "all") return "*";
  return Array.isArray(current) ? current : [];
}
// names: Map(id → nombre del proyecto), si se conoce. Un cliente sin nombre sale con el principio de su id.
export function scopeLabel(value, names = new Map()) {
  if (value === "*") return "todos los clientes";
  if (!Array.isArray(value) || !value.length) return "nada";
  const shown = value.slice(0, 3).map(id => names.get(id) ?? "cliente " + id.slice(0, 8));
  return (value.length === 1 ? "1 cliente: " : `${value.length} clientes: `) + shown.join(", ") + (value.length > 3 ? "…" : "");
}
// Lo que vale para una persona en una app y acción, y de dónde sale: igual que la resolución del BFF.
export function effectiveScope(draft, roleId, userId, app, action) {
  const own = draft.exceptions[userId]?.[app]?.[action];
  if (own !== undefined) return { value: own, source: "persona" };
  const template = roleId ? draft.templates[roleId]?.[app]?.[action] : undefined;
  return template !== undefined ? { value: template, source: "rol" } : { value: [], source: "ninguna" };
}
export const SOURCE_LABEL = { persona: "Excepción", rol: "Del rol", ninguna: "Sin dar" };
// Escribe una celda del borrador: null la quita (rol: nada; persona: como su rol).
export function setScope(draft, kind, key, app, action, value) {
  const tree = kind === "rol" ? draft.templates : kind === "agente" ? draft.agent_grants : draft.exceptions;
  if (kind === "persona") (draft.touched ??= new Set()).add(cellKey(key, app, action));
  if (value === null) { delete tree[key]?.[app]?.[action]; return; }
  ((tree[key] ??= {})[app] ??= {})[action] = Array.isArray(value) ? [...new Set(value)].sort() : value;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// Lo que cambia entre lo leído y el borrador, en el formato del PUT.
export function permisosChanges(read, draft) {
  const out = [];
  const walk = (kind, before, after, keyName) => {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) for (const app of read.apps) for (const action of kind === "agente" ? (["plane", "anuncios", "crm", "tableros"].includes(app.id) ? ["leer"] : []) : (app.actions ?? read.actions)) {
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
// Quién no puede tocar qué (la misma guarda que el BFF): sin sesión completa, nada; sus propias excepciones, solo un
// propietario; la plantilla de su propio rol, solo un propietario o el rol admin.
export function permisosLocked(me, kind, key) {
  if (!me) return true;
  if (me.owner || kind === "agente") return false;
  return kind === "persona" ? key === me.id : me.role !== "admin" && key === me.role;
}
// The permissions picker reads active clients from the administrator registry.
export function parseRegistryClients(body) {
  if (body?.schema_version !== "oiksys.client-registry.v1" || !Array.isArray(body.clients)) throw new Error("schema");
  return body.clients.filter(c => /^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(c?.id ?? "") && c.state === "active" && typeof c.name === "string" && c.name.trim())
    .map(c => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}
export function permisosOutcome(status, body) {
  if (status === 403 && body?.error === "own_permissions")
    return { message: "No se ha guardado: tus propios permisos (y los de tu rol, si no es admin) solo los cambia un propietario.", settled: true };
  const outcome = configOutcome(status, body);
  if (status === 200) return { ...outcome, message: "Guardado y registrado. Vale en la siguiente consulta de cada aplicación." };
  return status === 409 ? { ...outcome, message: "Alguien cambió los permisos mientras tanto. Los he vuelto a cargar: revísalos y guarda otra vez." } : outcome;
}
