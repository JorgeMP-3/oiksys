// OikSys frame v1 · the person's view (oiksys-views.v1, oiksys → contratos/oiksys-views-v1.md), decided from the
// answers alone: the menu to show, the blocks of Inicio and the moves of the editor. No DOM here, so tests/ can run
// it. **A view never grants or removes access**: it only arranges what menuFor (menu-model.js) already returned.

// The answer of GET /api/views/v1/active when it arranges anything; null means the frame's own arrangement (the
// built-in view, the flag off, a failed read or an answer that is not the contract's).
export function arranged(active) {
  const view = active?.view;
  if (!active || active.source === "builtin" || !view || !Array.isArray(view.menu) || !Array.isArray(view.inicio)) return null;
  return active;
}

// The view names a tool by its stable ID (`tool:<id>`) and the menu by its address: the catalogue joins them.
export const toolsNeeded = (active) => Boolean(arranged(active)?.view.menu.some((id) => typeof id === "string" && id.startsWith("tool:")));
export function toolPathsOf(catalogue) {
  const paths = {};
  for (const entry of Array.isArray(catalogue?.entries) ? catalogue.entries : []) if (entry?.kind === "tool" && typeof entry.path === "string") paths[entry.id] = entry.path;
  return paths;
}

// Entries of the frame itself (D3): they stay where menuFor puts them, whatever a view lists.
export const FRAME_ENTRIES = ["clients", "tray"];

// The entries of a view as menuFor returned them for this person, in the view's order with `home` first: an ID
// that menuFor did not return (no access, a retired tool) and a repeated one add nothing.
function viewEntries(menu, view, toolPaths) {
  // «Clientes» and «Bandeja» are the frame's own entries, not of the catalogue: no view moves or removes them.
  const entries = [...(menu.top ?? []).filter((item) => !FRAME_ENTRIES.includes(item.id)), ...(menu.areas ?? []).flatMap((area) => (area.items ?? []).filter((item) => !item.out))];
  const find = (id) => (typeof id !== "string" ? null : id.startsWith("tool:") ? (menu.tools ?? []).find((item) => item.href === toolPaths[id]) : entries.find((item) => item.id === id)) ?? null;
  const wanted = [];
  for (const item of view.menu.map(find)) if (item && !wanted.includes(item)) wanted.push(item);
  const home = wanted.find((item) => item.id === "home");
  if (home) wanted.unshift(...wanted.splice(wanted.indexOf(home), 1));
  return wanted;
}

/** How many shortcuts «Accesos rápidos» shows at most. */
export const QUICK_MAX = 6;

/**
 * «Accesos rápidos» (block `quick.access`, «A view» in the contract): the first entries of the person's view, in its
 * order, without Inicio (the person is there): at most QUICK_MAX, tools included. They are entries menuFor returned
 * for this person, so one they may not see is left out and the next takes its place. Without a view that arranges
 * (the built-in one, Views off, a failed read) they are the first of the frame's own menu: the top, the work areas
 * (with the way out to Plane) and the team tools. It stores nothing: the person chooses them by ordering the menu.
 * @param {ReturnType<import("./menu-model.js").menuFor> | null} menu  today's menu of this person
 * @param {object | null} active  the answer of GET /active
 * @param {Record<string, string>} [toolPaths]  `tool:<id>` → address, from the catalogue (toolPathsOf)
 * @returns {{ id: string, label: string, href: string, icon: string, out?: boolean }[]}
 */
export function quickAccess(menu, active, toolPaths = {}) {
  if (!menu) return [];
  const view = arranged(active)?.view;
  const items = view ? viewEntries(menu, view, toolPaths)
    : [...(menu.top ?? []).filter((item) => !FRAME_ENTRIES.includes(item?.id)), ...(menu.areas ?? []).flatMap((area) => area.items ?? []), ...(menu.tools ?? [])];
  const seen = new Set();
  return items.filter((item) => item?.href && item.label && item.id !== "home" && !seen.has(item.href) && seen.add(item.href)).slice(0, QUICK_MAX);
}

/**
 * The menu with the person's view («Which one applies» in the contract). Without a view that arranges, `menu` itself.
 * The entries of the view go first, at the top, in its order (`home` always first); every other entry stays where
 * menuFor put it, and an area left without entries is not shown. Plane's link, the foot and Help stay as they are.
 * An ID that menuFor did not return for this person adds nothing.
 * @param {ReturnType<import("./menu-model.js").menuFor>} menu  today's menu of this person
 * @param {object | null} active  the answer of GET /active
 * @param {Record<string, string>} [toolPaths]  `tool:<id>` → address, from the catalogue (toolPathsOf)
 */
export function menuWithView(menu, active, toolPaths = {}) {
  const view = arranged(active)?.view;
  if (!view) return menu;
  const wanted = viewEntries(menu, view, toolPaths);
  const rest = (items) => items.filter((item) => !wanted.includes(item));
  // Plane's link is never an entry of a view: Estudio keeps it even when its entries went to the top.
  const areas = menu.areas.map((area) => ({ ...area, items: rest(area.items) })).filter((area) => area.items.length);
  const top = [...wanted, ...rest(menu.top)];
  // Bandeja stays right after Inicio, as menuFor put it, also when the view brought other entries to the top.
  const tray = top.find((item) => item.id === "tray"), home = top.findIndex((item) => item.id === "home");
  if (tray && home >= 0) { top.splice(top.indexOf(tray), 1); top.splice(top.findIndex((item) => item.id === "home") + 1, 0, tray); }
  return { ...menu, top, areas, tools: rest(menu.tools) };
}

// The blocks of Inicio, in the order of the built panel, and how wide each one is there: a wide one followed by a
// narrow one share a row.
export const BLOCKS = { "work.notices": "full", "quick.access": "full", "work.today": "wide", "plane.notifications": "narrow", "org.work": "full", "ads.clients": "wide", "reception.inbox": "narrow" };

/**
 * The rows of Inicio for this view (rule 3 of D2): null is today's panel, untouched; otherwise the blocks of
 * `view.inicio` in that order, an unknown or repeated ID skipped, each row one block or a [wide, narrow] pair.
 * An empty list is a view without blocks.
 */
export function inicioRows(active) {
  const view = arranged(active)?.view;
  if (!view) return null;
  const ids = [...new Set(view.inicio.filter((id) => Object.hasOwn(BLOCKS, id)))], rows = [];
  for (let i = 0; i < ids.length; i++) {
    if (BLOCKS[ids[i]] === "wide" && BLOCKS[ids[i + 1]] === "narrow") rows.push([ids[i], ids[++i]]);
    else rows.push([ids[i]]);
  }
  return rows;
}

// ── The editor ───────────────────────────────────────────────────────────────────────────────────────────────
// `home` is always there and always first: it cannot be left out or moved.
export const FIXED = ["home"];

// What the editor starts from: a view to change, or a new one (`view` null) with Inicio and today's blocks.
export function draftOf(view, catalogue) {
  const entries = (catalogue?.entries ?? []).map((entry) => entry.id), blocks = (catalogue?.blocks ?? []).map((block) => block.id);
  const menu = (view?.menu ?? []).filter((id) => entries.includes(id) && !FIXED.includes(id));
  return { id: view?.id ?? null, revision: view?.revision ?? null, name: view?.name ?? "", description: view?.description ?? "", shared: view?.shared === true,
    menu: [...FIXED.filter((id) => entries.includes(id)), ...menu], inicio: view ? view.inicio.filter((id) => blocks.includes(id)) : blocks };
}

// The rows of one list of the editor: the chosen ones in their order, then the rest in the catalogue's order.
// `quick`: the row is one of the first QUICK_MAX chosen after Inicio, which the menu's list shows as a shortcut.
export function editorRows(chosen, items) {
  const rows = [...chosen.map((id) => items.find((item) => item.id === id)).filter(Boolean), ...items.filter((item) => !chosen.includes(item.id))];
  const first = rows.filter((item) => chosen.includes(item.id) && !FIXED.includes(item.id)).slice(0, QUICK_MAX);
  return rows.map((item) => {
    const at = chosen.indexOf(item.id), fixed = FIXED.includes(item.id);
    return { id: item.id, title: item.title, on: at >= 0, fixed, quick: first.includes(item), up: at > 0 && !FIXED.includes(chosen[at - 1]) && !fixed, down: at >= 0 && at < chosen.length - 1 && !fixed };
  });
}
export function toggle(list, id, on) {
  if (FIXED.includes(id)) return list;
  return on ? (list.includes(id) ? list : [...list, id]) : list.filter((other) => other !== id);
}
// One place up (step -1) or down (+1); nothing passes over `home`.
export function move(list, id, step) {
  const at = list.indexOf(id), to = at + step;
  if (at < 0 || to < 0 || to >= list.length || FIXED.includes(id) || FIXED.includes(list[to])) return list;
  const next = [...list];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}
// The body of POST / and PUT /<id>; a change carries the revision it read.
export function bodyOf(draft) {
  const body = { name: draft.name.trim(), description: draft.description.trim(), shared: draft.shared, menu: draft.menu, inicio: draft.inicio };
  return draft.id ? { ...body, revision: draft.revision } : body;
}

// What a write's answer means for the person. Only 401 ends the session.
export function writeOutcome(status, code) {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401) return "ended";
  if (status === 409) return { revision_conflict: "conflict", name_exists: "name", view_limit: "limit", view_is_default: "default" }[code] ?? "down";
  return { 400: "invalid", 403: "forbidden", 404: "gone" }[status] ?? "down";
}
