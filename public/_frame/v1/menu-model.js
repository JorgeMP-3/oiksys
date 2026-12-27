// OikSys frame v1 · the menu of the new frame, decided as the v1 rail decides it.
// Same sources (/roles.json, /auth/session, /api/herramientas/v1) and the same rule as sectionVisible in
// /chrome.js: tests/frame-entry.test.mjs compares the two for every role. Only the grouping and the names are new:
// the menu is ordered by work area.
//
// Two exceptions to that parity. Administración is shown only to who administers (session.user.can_manage_roles), not
// by the role's row: the panel answers «forbidden» to anyone else. And a team member without a role also sees Anuncios, CRM and Tableros when their own
// grants let them read that app (`readable`, from readableApps). The v1 rail never gets those grants, so it does
// not show them; with a role, or for a guest, `readable` changes nothing.

// The menu entry of each module and the app that names it in GET /api/bff/v1/my-permissions.
export const APP_OF = Object.freeze({ ads: "anuncios", crm: "crm", boards: "tableros" });
const NONE = new Set();
export const TOOL_ROUTE = /^\/m\/[a-z][a-z0-9-]{1,30}[a-z0-9]\/$/;

export function sectionVisible(matrix, user, role, section, readable = NONE) {
  const definition = matrix?.sections?.find(s => s.id === section);
  if (!definition || definition.status === "soon" || (section === "webs" && user?.is_guest)) return false;
  // Administración is for who administers, as the BFF says of this session: an entry that would answer «Sin acceso»
  // is not shown, whatever level the role's row has.
  if (section === "administration") return user?.can_manage_roles === true;
  if (!role) return ["home", "results", "studio", "paid", "webs"].includes(section) || (!user?.is_guest && readable.has(APP_OF[section]));
  return ["full", "partial"].includes(matrix.roles.find((r) => r.id === role)?.access[section]);
}

/**
 * The apps of the menu this person may read, from the answer of GET /api/bff/v1/my-permissions
 * (oiksys.bff-my-permissions.v1): `leer` for every client, or for at least one. Anything else is an empty set.
 * @returns {Set<"anuncios"|"crm"|"tableros">}
 */
export function readableApps(body) {
  if (body?.schema_version !== "oiksys.bff-my-permissions.v1" || !Array.isArray(body.apps)) return new Set();
  const apps = Object.values(APP_OF);
  return new Set(body.apps.filter((app) => apps.includes(app?.id)).filter(({ actions }) => actions?.leer?.all === true
    || (Array.isArray(actions?.leer?.clients) && actions.leer.clients.length > 0)).map((app) => app.id));
}

// What sits above the areas, and each area with its applications, in the order shown. Grouping is presentation
// only: the entry IDs are those of the role matrix. A section that is in none of these lists (a department that
// stops being «soon») goes to the top, so nothing the v1 rail shows is ever missing here.
export const TOP = ["home", "plan"];
export const AREAS = [{ id: "studio", entries: ["studio", "webs"] }, { id: "paid", entries: ["paid", "ads", "boards", "results", "crm"] }];
export const FOOT = ["administration"];

/** A name of the bar of the phone in its two lines, broken at the space nearest to its middle; one word is one line. */
export function halves(name) {
  const cuts = [...name.matchAll(/ +/g)].map(({ index }) => index), far = (at) => Math.abs(name.length - 2 * at), cut = cuts.sort((a, b) => far(a) - far(b))[0];
  return cut ? [name.slice(0, cut), name.slice(cut).trim()] : [name];
}

// Aliases belong to the installation and follow the original label, so renaming it takes effect immediately.
export const sectionName = (matrix, section) => Object.hasOwn(matrix?.menuLabels ?? {}, section.label)
  ? matrix.menuLabels[section.label] : section.label;
export function menuAreas(matrix) {
  const available = new Set((matrix?.sections ?? []).filter(s => s.status !== "soon").map(s => s.id));
  return (matrix?.areas ?? AREAS).filter(area => area.entries.some(id => available.has(id)));
}
export const planeArea = areas => areas.find(area => area.entries.includes("studio")) ?? areas[0];
// The links of Help: entry, address without /next/ and icon. Incidencias only where the installation has it.
export const HELP = [["aplicaciones", "/aplicaciones/", "apps"], ["guias", "/guias/", "guides"], ["noticias", "/noticias/", "news"], ["incidencias", "/incidencias/", "issues"], ["conexiones", "/conexiones/", "connections"]];

// The previous home kept its sections behind a fragment (/#plan, /#results, /#perfil…). A link of then lands on Inicio
// with its fragment: this says which page it meant, or null when the fragment is Inicio's own or unknown.
// Parts of the previous interface whose page is another now: a card of that home, and the client's half of the
// application installed on a phone (/movil/#cliente).
const MOVED = { "tus-incidencias": "incidencias", cliente: "clients" };
export const pageOfFragment = (hash, pages) => {
  const fragment = String(hash).replace(/^#/, ""), id = Object.hasOwn(MOVED, fragment) ? MOVED[fragment] : fragment;
  return id && id !== "home" && Object.hasOwn(pages, id) ? pages[id] : null;
};

// A module has its own address; a section of the portal has its page (pages.js).
const hrefOf = (section, pages) => (section.status === "module" ? section.href : pages[section.id] ?? (section.id === "home" ? "/" : `/#${section.id}`));
const inOrder = (items, order) => order.map((id) => items.find((item) => item.id === id)).filter(Boolean);

/**
 * @param {object} o
 * @param {object} o.labels  visible names by ID that replace those of the matrix (and name the links of Help)
 * @param {string} [o.plane]  address of the installation's Plane for this person, or "" for none
 * @param {Set<string>} [o.readable]  the apps a person without a role may read (readableApps); ignored with a role
 * @param {boolean} [o.gallery]  the installation serves team tools: the gallery leads their group
 * @returns {{ top: Item[], areas: { id: string, items: Item[] }[], tools: Item[], foot: Item[], help: Item[] }}
 *   with Item = { id, label, href, icon, out?, health? }; `health` is where a module says whether it is up. An area
 *   without a visible entry is not returned.
 */
export function menuFor({ matrix, user, tools = [], issues = false, labels = {}, pages = { home: "/next/" }, plane = "", readable = NONE, gallery = false, installed = {} }) {
  const seen = (matrix?.sections ?? []).filter((section) => sectionVisible(matrix, user, user?.role, section.id, readable))
    .map((section) => ({ id: section.id, label: sectionName(matrix, section), href: hrefOf(section, pages), icon: section.icon ?? "", ...(section.status === "module" && section.health ? { health: section.health } : {}) }));
  const areas = menuAreas(matrix);
  const external = plane && !user?.is_guest
    ? { id: "plane", label: labels.plane ?? "Plane", href: plane, icon: "out", out: true } : null;
  const placed = new Set([...TOP, ...FOOT, ...areas.flatMap((area) => area.entries)]);
  // The Clients entry is fixed outside the role matrix and visible only to the team.
  const clients = !user?.is_guest && pages.clients ? [{ id: "clients", label: labels.clients ?? "Clientes", href: pages.clients, icon: matrix.clientIcon ?? "clients" }] : [];
  const top = inOrder(seen, TOP);
  // Inbox is the frame's own too, and the second entry: right after Inicio, for whoever sees Inicio. It carries
  // no number: that would cost its reads on every page.
  if (installed.plane !== false && pages.tray && top[0]?.id === "home") top.splice(1, 0, { id: "tray", label: labels.tray ?? "Bandeja", href: pages.tray, icon: "tray" });
  const menu = { top: [...top, ...clients, ...seen.filter((item) => !placed.has(item.id))], areas: [], tools: [], foot: inOrder(seen, FOOT), help: [] };
  if (!areas.length && external && seen.length) menu.top.push(external);
  for (const area of areas) {
    const items = inOrder(seen, area.entries);
    if (area === planeArea(areas) && items.length && external) items.push(external);
    if (items.length) menu.areas.push({ id: area.id, label: area.label, items });
  }
  // The gallery opens the group of the team tools, for the team and only where the installation serves them: it is
  // where a person finds what exists and how to make one, so it does not wait for the person to have a tool.
  if (gallery && !user?.is_guest && pages.tools) menu.tools.push({ id: "tools", label: labels.tools ?? "Herramientas", href: pages.tools, icon: "apps" });
  for (const tool of Array.isArray(tools) ? tools : []) {
    if (typeof tool?.ruta !== "string" || !TOOL_ROUTE.test(tool.ruta) || typeof tool.titulo !== "string") continue;
    menu.tools.push({ id: `m:${tool.nombre}`, label: tool.titulo, href: tool.ruta, icon: "apps" });
  }
  const help = Object.values(installed).includes(false) ? HELP.filter(([id]) => ["noticias", "incidencias"].includes(id)) : HELP;
  menu.help = help.filter(([id]) => id !== "incidencias" || issues)
    .map(([id, href, icon]) => ({ id, label: labels[id] ?? id, href: pages[id] ?? href, icon }));
  return menu;
}
