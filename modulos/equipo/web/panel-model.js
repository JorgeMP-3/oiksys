// Rules of the panel with no DOM: which owners there are, how oiksys.config.v1 is read and what is sent on
// saving. Each owner keeps its settings; the panel only gathers them (docs/contracts/oiksys-config-v1.md).
import { BRAND } from "./marca.js?v=asset-cache-1411";
import { invited } from "./words.js?v=asset-cache-1411";
export const SCHEMA = "oiksys.config.v1";
export const OWNERS = [
  { id: "bff", title: "Acceso y personas", url: "/api/admin/config" },
];

// `group` chooses those of a tab (for example «clientes»); without it, those with no group, which go in Ajustes.
export function parseConfig(body, group = null) {
  if (body?.schema_version !== SCHEMA || !Number.isInteger(body.version) || !Array.isArray(body.settings)) throw new Error("schema");
  const settings = body.settings.filter(s => ["boolean", "roles"].includes(s?.type) && typeof s.key === "string" && (s.group ?? null) === group);
  return { version: body.version, canEdit: body.can_edit === true, settings };
}

const same = (a, b) => Array.isArray(a) && Array.isArray(b) ? a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n") : a === b;

// Only the keys that change: the PUT does not rewrite what nobody has touched.
export function changes(settings, draft) {
  return Object.fromEntries(settings.filter(s => s.key in draft && !same(s.value, draft[s.key])).map(s => [s.key, draft[s.key]]));
}

export function putBody(version, values) { return { version, values }; }

export function toggleRole(list, role, on) {
  const rest = list.filter(r => r !== role);
  return on ? [...rest, role] : rest;
}

export function message(status) {
  if (status === 200) return "Guardado. Vale desde ya, sin volver a entrar.";
  if (status === 403) return "Solo quien administra puede ver y cambiar estos ajustes.";
  if (status === 409) return "Alguien cambió estos ajustes mientras tanto. Los he vuelto a cargar: revísalos y guarda otra vez.";
  if (status === 400) return "Algún valor no es válido. No se ha guardado nada.";
  if (status === 401) return "Tu sesión ha terminado. Vuelve a entrar.";
  return "Estos ajustes no están disponibles ahora. El resto del panel sigue funcionando.";
}

// People: OikSys (the BFF, /api/admin/roles) and Plane (the module, /api/equipo/v1/personas) side by side.
// Read-only.
export const PEOPLE_URLS = { oiksys: "/api/admin/people", plane: "/api/equipo/v1/personas" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const ISSUES = {
  solo_plane: `Está en Plane y no en ${BRAND}`,
  solo_oiksys: `Está en ${BRAND} y no en Plane`,
  baja_plane: "Desactivada en Plane",
};
export const PLANE_ROLES = { admin: "Administra el workspace", member: "Miembro", guest: invited("Invitado (cliente)", "Invitado"), unknown: "Rol desconocido" };

export function parseOikSys(body) {
  if (body?.schema_version !== "oiksys.people.v1" || !Array.isArray(body.users)) throw new Error("schema");
  return body.users.filter(u => UUID.test(u?.id)).map(u => ({ id: u.id, name: typeof u.display_name === "string" ? u.display_name : "",
    role: typeof u.role === "string" ? u.role : null, guest: u.is_guest === true }));
}

export function parsePlane(body) {
  if (body?.schema_version !== "oiksys-team.personas.v1" || !Array.isArray(body.plane?.people)) throw new Error("schema");
  return body.plane.people.filter(p => UUID.test(p?.id) && p.role in PLANE_ROLES && typeof p.active === "boolean")
    .map(p => ({ id: p.id, name: p.display_name || [p.first_name, p.last_name].filter(Boolean).join(" "), role: p.role, active: p.active }));
}

// One row per person; first those with a mismatch. The guests of Plane, only if the setting says so. Whoever is
// deactivated in Plane and does not exist in OikSys asks for nothing: they do not show.
export function compare(oiksys, plane, { includeClients = false } = {}) {
  const ours = new Map(oiksys.map(p => [p.id, p]));
  const theirs = new Map(plane.filter(p => includeClients || p.role !== "guest").map(p => [p.id, p]));
  const rows = [];
  for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
    const o = ours.get(id) ?? null, p = theirs.get(id) ?? null;
    if (!o && !p.active) continue;
    const issue = !o ? "solo_plane" : !p ? "solo_oiksys" : !p.active ? "baja_plane" : null;
    rows.push({ id, name: o?.name || p?.name || "Sin nombre", oiksys: o, plane: p, issue });
  }
  return rows.sort((a, b) => (a.issue ? 0 : 1) - (b.issue ? 0 : 1) || a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

// What the block shows with both answers ({status, body}). Only a 424 `plane_unavailable` lets OikSys be seen without
// crossing (424 so that the proxy does not change it for `module_unavailable`); anything else (401, 403, identity,
// schema) closes the block with no data. The guests already come filtered by the server (include_clients); here
// what it says is only respected.
export function peopleView(oiksys, plane) {
  const closed = (status, code) => ({ rows: null, note: peopleMessage(status, code) });
  if (oiksys.status !== 200) return closed(oiksys.status);
  let ours;
  try { ours = parseOikSys(oiksys.body); } catch { return closed(503); }
  const code = plane.body?.error?.code;
  if (plane.status === 424 && code === "plane_unavailable")
    return { rows: ours.map(o => ({ id: o.id, name: o.name || "Sin nombre", oiksys: o, plane: undefined, issue: null })), note: peopleMessage(503, code), planeDown: true };
  if (plane.status !== 200) return closed(plane.status, code);
  let rows;
  try { rows = compare(ours, parsePlane(plane.body), { includeClients: plane.body.include_clients === true }); } catch { return closed(503); }
  const issues = rows.filter(row => row.issue).length;
  return { rows, note: issues ? `${issues} ${issues === 1 ? "persona no casa" : "personas no casan"} entre ${BRAND} y Plane.` : `${BRAND} y Plane coinciden.` };
}

export function peopleMessage(status, code) {
  if (status === 403) return "Solo quien administra puede ver el directorio.";
  if (status === 401) return "Tu sesión ha terminado. Vuelve a entrar.";
  if (code === "plane_unavailable") return `Plane no está disponible ahora: se muestran solo las personas de ${BRAND}.`;
  return "El directorio no está disponible ahora. El resto del panel sigue funcionando.";
}

// Adoption: linking the login of each adopted Plane account with its OikSys person, through the
// orders that the BFF already has (POST /api/admin/identities). Whoever administers does it with their session, so that
// the audit keeps that person. The kit makes the plan (`conciliacion/adoptar.py plan`): no email addresses, only
// issuer, sub of Authentik and UUID of Plane.
export const IDENTITIES_URL = "/api/admin/identities";
const ISSUER = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/[\x21-\x7e]*$/;
const RUN = /^[A-Za-z0-9._-]{1,64}$/;

export function parseAdoption(text) {
  let plan;
  try { plan = JSON.parse(text); } catch { throw new Error("json"); }
  if (plan?.schema !== "oiksys-team.adopcion.v1" || !RUN.test(plan.ejecucion ?? "") || !Array.isArray(plan.enlaces)
    || !plan.enlaces.length || plan.enlaces.length > 50) throw new Error("schema");
  const planes = new Set(), subjects = new Set();
  return plan.enlaces.map(e => {
    const ok = e && ISSUER.test(e.issuer) && e.issuer.length <= 255 && typeof e.subject === "string" && e.subject.length > 0
      && e.subject.length <= 255 && !/[\x00-\x1f@]/.test(e.subject) && UUID.test(e.plane_user_id)
      && !planes.has(e.plane_user_id) && !subjects.has(e.issuer + " " + e.subject);
    if (!ok) throw new Error("enlace");
    planes.add(e.plane_user_id); subjects.add(e.issuer + " " + e.subject);
    return { issuer: e.issuer, subject: e.subject, plane_user_id: e.plane_user_id, ejecucion: plan.ejecucion };
  });
}

// One order per person, with the run of the kit. The BFF notes in the same transaction which run created each person
// and their login (`adoptar`), and undoing only acts on that (`deshacer-adopcion`). What already existed answers
// `preexisting` or `not_adopted`, and is not touched.
export function adoptionOrders(links, mode) {
  const order = { enlazar: "adoptar", deshacer: "deshacer-adopcion" }[mode];
  if (!order) throw new Error("modo");
  return links.map(l => ({ orden: order, issuer: l.issuer, subject: l.subject, plane_user_id: l.plane_user_id, ejecucion: l.ejecucion }));
}

export function adoptionMessage(status, code, result) {
  if (status === 200 && result?.adopted === true) return "Enlazada ahora";
  if (status === 200 && result?.adopted === false) return "Ya era de esta adopción (un reintento): sin cambios";
  if (status === 200 && result === true) return "Deshecha: login retirado y persona desactivada";
  if (status === 200) return "Respuesta inesperada: revisa la persona antes de seguir";
  if (!status) return "Sin respuesta: no sé si se ha hecho. Revisa la persona antes de repetir";
  if (status === 403) return "Sin permiso: solo quien administra; y la cuenta de un propietario, solo otro propietario";
  if (status === 401) return "Tu sesión ha terminado";
  if (code === "identity_taken" || code === "user_has_identity" || code === "plane_user_taken" || code === "user_conflict")
    return "Ya estaba enlazada con otra cosa: no se ha tocado";
  if (code === "preexisting") return "Ya existía antes de esta adopción: no se ha tocado";
  if (code === "not_adopted") return "No lo creó esta adopción (o ya cambió): no se ha tocado";
  if (status === 400) return "El BFF lo ha rechazado (" + (code ?? "inválido") + ")";
  // With no own login (OIKSYS_BFF_OIDC) the BFF does not have the route of links: 404 not_found.
  if (status === 404) return "El BFF no tiene el login propio encendido: no se ha hecho";
  return "No disponible ahora: no se ha hecho";
}
