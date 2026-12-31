// OikSys frame v1 · what each thing of Mi perfil means, without the DOM (tests/profile-rows.test.mjs): where the page is,
// what a person may open and with which clients, which keys still work.
// The rules of the views are in views-model.js, and those of the permissions, in profile-model.js.
import { roleState } from "./profile-model.js";
import { shortDay } from "./work-dates.js";
import { isCompany } from "./known-topics.js";
import T from "./es-profile.js";

/** The parts that open, in the address as `?ver=`. */
export const PARTS = ["puesto", "permisos", "plane", "claves", "agente", "registro", "puestos", "guardado"];
export const openOf = (search) => { const own = new URLSearchParams(search).get("ver"); return PARTS.includes(own) ? own : null; };
export const addressOf = (search, open) => { const params = new URLSearchParams(search); open ? params.set("ver", open) : params.delete("ver"); const text = params.toString(); return text ? "?" + text : ""; };
/** The addresses of before pointed inside the page: each one opens what follows it. */
const BEFORE = { agente: "agente", "mi-vista": "menu", "ok-s-views": "menu", "ok-s-role": "puesto", "ok-s-permissions": "permisos", "ok-s-agent": "agente", "mi-agente": "agente", "ok-s-who": "puestos", "ok-s-view-as": "puestos", "ok-s-stored": "guardado" };
export const meantBy = (hash) => { const id = hash.slice(1); return Object.hasOwn(BEFORE, id) ? BEFORE[id] : null; };

/** Where the person's role stands. What could not be read is not «none»: they may have asked for one already. */
export function postOf(user, { kind, value }) {
  const { confirmed, role, pending } = roleState(user, value);
  return pending ? { kind: "waiting", role } : confirmed ? { kind: "confirmed", role: confirmed } : kind === "ready" ? { kind: "none", free: !user.is_owner } : { kind: kind === "down" ? "unread" : "loading" };
}

/** «Ver y editar · todo; borrar · 3 de 12». Null: this person can do nothing there. `of`: how many files they have in all. */
export function grantText(row, of = 0) {
  const groups = [], c = T.can;
  for (const cell of row.cells) {
    if (["none", "no"].includes(cell.scope)) continue;
    const where = cell.scope === "all" ? c.all : cell.scope === "some" ? c.some(cell.count, of) : "", name = (cell.label ?? c.actions[cell.action] ?? cell.action).toLocaleLowerCase("es"), own = groups.find((one) => one.where === where);
    own ? own.names.push(name) : groups.push({ where, names: [name] });
  }
  const text = groups.map(({ where, names }) => T.list(names) + (where ? ` · ${where}` : "")).join("; ");
  return text ? text[0].toLocaleUpperCase("es") + text.slice(1) : null;
}
/** Keep the office reachable without counting it as a client. Grants still refer to the full registry. */
export function directoryOf({ items = [] }) {
  return { list: items.filter(one => !isCompany(one.name)), offices: items.filter(one => isCompany(one.name)) };
}

/** Only count clients from actual reads in the record. A proposal is not a read, nor is a personal program a client. */
export function readSummary({ rows, cut }) {
  const clients = new Set();
  let personal = false, office = false;
  for (const row of rows) for (const day of row.days.values()) for (const { client } of day) {
    if (client.program) personal = true;
    else if (isCompany(client.name)) office = true;
    else clients.add(client.id);
  }
  return T.consulted({ count: clients.size, several: rows.length > 1, personal, officeOnly: office && !personal, cut });
}

/** Only combine actions covering the same clients. A narrower scope opens the names for that action alone. */
export function usesOf({ id, cells = [], about, out }, total) {
  const c = T.can, groups = new Map(), phrases = c.does[id];
  for (const cell of cells) {
    if (["none", "no"].includes(cell.scope)) continue;
    const key = cell.scope === "some" && (cell.count < total || cell.names?.some(isCompany)) ?
      JSON.stringify([cell.count, cell.unnamed ? cell.action : cell.names]) : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(cell);
  }
  if (!groups.size) return out || about ? [{ line: out ? c.outside : about }] : [];
  return [...groups].map(([key, group]) => {
    const actions = group.map(cell => cell.action);
    let line;
    if (actions.every(action => phrases?.[action])) {
      const both = phrases.both && actions.includes("leer") && actions.includes("editar");
      const lines = both ? [phrases.both] : actions.map(action => phrases[action]);
      line = T.list(lines);
      line = line[0].toLocaleUpperCase("es") + line.slice(1);
    } else line = c.use(group.map(cell => (cell.label ?? c.actions[cell.action] ?? cell.action).toLocaleLowerCase("es")));
    if (!key) return { line };
    const [cell] = group, names = (cell.names ?? []).filter(name => !isCompany(name));
    const office = (cell.names?.length ?? 0) - names.length, count = cell.count - office;
    if (!count) return { line: line + " " + c.inOffice };
    if (count >= total) return { line };
    if (cell.unnamed) names.push(c.unnamed(cell.unnamed));
    return { line: line + " " + c.in, subset: c.fewer(count, total), end: office ? c.alsoOffice : "", names };
  });
}
export function canDo(row, total) {
  return usesOf(row, total).map(({ line, subset, end }) => subset ? line + " " + subset + end : line).join(". ");
}

// Pages that everybody has and that open nothing of the work, and the clients, who are said apart, by name.
// The menu of a role comes from the build, and the list of clients has the name that the company gives it now.
export const roleMenu = (menu, catalogue = [], clientsTitle) => menu.map((name) => (name === "clients" ? catalogue.flatMap((group) => group.items).find((item) => item.id === "clients")?.label ?? clientsTitle : name)).filter(Boolean);

const OWN = ["home", "clients", "all", "guias", "incidencias", "perfil", "conexiones", "aplicaciones", "tools"];
/**
 * What this person may open, with what they may do in it, and what they do not have.
 * @param {{ catalogue: object[], sections: [string, string][], view: object | null, partial?: string[] }} o  partial: what the page says it lacks; view: permissionsView, or null in a company whose applications do not say it; of: how many of its clients this person sees
 */
export function placesOf({ catalogue = [], sections = [], view = null, of = 0, partial = [] }) {
  const rows = view?.kind === "ready" ? view.rows : [], items = catalogue.filter((group) => group.id !== "tools").flatMap((group) => group.items).filter((item) => !OWN.includes(item.id));
  const rowOf = (item) => rows.find((row) => row.id === item.id || (item.href.startsWith("/") && !item.href.startsWith("/next/") && item.href.split("/")[1] === row.id));
  const open = items.map((item) => { const row = rowOf(item); return { ...item, cells: row?.cells, text: (row && grantText(row, of)) || (row ? "" : item.about ?? "") }; });
  const clientsTitle = catalogue.flatMap(group => group.items).find(item => item.id === "clients")?.label;
  const used = new Set(items.map(rowOf).filter(Boolean)), rest = rows.filter((row) => !used.has(row)).map((row) => ({ id: row.id, label: row.id === "clientes" && clientsTitle ? clientsTitle : row.label ?? T.can.apps[row.id] ?? row.id, href: null, cells: row.cells, text: grantText(row, of) }));
  // A page can show what several permissions read: whoever has one of them does not lack it.
  const has = new Set(items.flatMap((item) => [item.id, ...(item.reads ?? [])])), missing = sections.filter(([id]) => !has.has(id)).map(([, name]) => name);
  return { open: [...open, ...rest.filter((one) => one.text)], missing: [...new Set([...missing, ...rest.filter((one) => !one.text).map((one) => one.label)])],
    tools: toolsOf(catalogue, view, partial) };
}

/** The tools of the menu, also when it has none, so that both say the same; and if the server could not put them in it, the ones read since. */
function toolsOf(catalogue, view, partial) {
  const own = catalogue.find((group) => group.id === "tools")?.items;
  return own?.length || (own && !partial.includes("tools")) ? own : (view?.tools?.items ?? []).map(({ title, description, path }) => ({ id: path, label: title, about: description, href: path }));
}

/** The keys that still work, the newest first, and the others. */
export function keysOf(tokens, now = Date.now()) {
  const works = (one) => !one.revoked_at && one.expires_at > now;
  return { active: tokens.filter(works), old: tokens.filter((one) => !works(one)) };
}

/** «hoy a las 19:40», «mañana a las 02:15». */
export function untilOf(ms, now = new Date()) {
  const at = new Date(ms), day = new Intl.DateTimeFormat("sv-SE").format(at);
  return `${shortDay(day, now)} a las ${new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(at)}`;
}
