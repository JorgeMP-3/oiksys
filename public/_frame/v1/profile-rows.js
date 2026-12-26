// OikSys frame v1 · what each thing of Mi perfil means, without the DOM (tests/profile-rows.test.mjs): where the page is,
// what a person may open and with which clients, which keys still work and what the menu looks like while it is ordered.
// The rules of the views are in views-model.js, and those of the permissions, in profile-model.js.
import { roleState } from "./profile-model.js";
import { shortDay } from "./work-dates.js";
import T from "./es-profile.js";

/** The parts that open, in the address as `?ver=`. */
export const PARTS = ["menu", "puesto", "permisos", "plane", "claves", "asistente", "puestos", "guardado"];
export const openOf = (search) => { const own = new URLSearchParams(search).get("ver"); return PARTS.includes(own) ? own : null; };
export const addressOf = (search, open) => { const params = new URLSearchParams(search); open ? params.set("ver", open) : params.delete("ver"); const text = params.toString(); return text ? "?" + text : ""; };
/** The addresses of before pointed inside the page: each one opens what follows it. */
const BEFORE = { "mi-vista": "menu", "ok-s-views": "menu", "ok-s-role": "puesto", "ok-s-permissions": "permisos", "ok-s-agent": "asistente", "ok-s-who": "puestos", "ok-s-view-as": "puestos", "ok-s-stored": "guardado" };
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
/** The clients behind «3 clientes», once for each application: those of its widest action. */
export const namesOf = (row) => { const some = row.cells.filter((cell) => cell.scope === "some" && cell.names).sort((a, b) => b.count - a.count)[0]; return some ? { names: some.names, unnamed: some.unnamed } : null; };

// Pages that everybody has and that open nothing of the work, and the clients, who are said apart, by name.
// The menu of a role comes from the build. The current company and its published
// tools supply the labels whose names can change without a new build.
export function roleMenu(menu, catalogue = [], clientsTitle) {
  const entries = new Map(catalogue.flatMap(group => group.items).map(item => [item.id, item.label]));
  return menu.map(name => {
    if (name === "clients") return entries.get(name) ?? clientsTitle;
    return name.startsWith("tool:") ? entries.get(name) : name;
  }).filter(Boolean);
}

const OWN = ["home", "clients", "all", "guias", "incidencias", "perfil", "conexiones", "aplicaciones", "tools", "tray"];
/**
 * What this person may open, with what they may do in it, and what they do not have.
 * @param {{ catalogue: object[], sections: [string, string][], view: object | null, partial?: string[] }} o  partial: what the page says it lacks; view: permissionsView, or null in a company whose applications do not say it; of: how many of its clients this person sees
 */
export function placesOf({ catalogue = [], sections = [], view = null, of = 0, partial = [] }) {
  const rows = view?.kind === "ready" ? view.rows : [], items = catalogue.filter((group) => group.id !== "tools").flatMap((group) => group.items).filter((item) => !OWN.includes(item.id));
  const rowOf = (item) => rows.find((row) => row.id === item.id || (item.href.startsWith("/") && !item.href.startsWith("/next/") && item.href.split("/")[1] === row.id));
  const open = items.map((item) => { const row = rowOf(item); return { ...item, text: (row && grantText(row, of)) || (row ? "" : item.about ?? ""), clients: row ? namesOf(row) : null }; });
  const clientsTitle = catalogue.flatMap(group => group.items).find(item => item.id === "clients")?.label;
  const used = new Set(items.map(rowOf).filter(Boolean)), rest = rows.filter((row) => !used.has(row)).map((row) => ({ id: row.id, label: row.id === "clientes" && clientsTitle ? clientsTitle : row.label ?? T.can.apps[row.id] ?? row.id, href: null, text: grantText(row, of), clients: namesOf(row) }));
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

/** How many entries the menu shows, and how many of them, the bar of the phone (src/frame-person.mjs). */
export const IN_MENU = 6, IN_BAR = 4;
/** The menu being ordered: what it has, what is only in Todo, and whether it is the one that is saved. */
export function orderOf(entries, order, saved) {
  const of = (id) => entries.find((entry) => entry.id === id);
  return { on: order.map(of).filter(Boolean), off: entries.filter((entry) => !order.includes(entry.id)), changed: order.join() !== saved.join() };
}
/** A name that none of the person's own menus has. */
export const freeName = (name, own) => { const taken = new Set(own.map((view) => view.name)); let n = 2, free = name; while (taken.has(free)) free = `${name} ${n++}`; return free; };
