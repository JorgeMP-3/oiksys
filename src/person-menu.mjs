// The order is a preference, never a permission. Only entries in this request's catalogue can be drawn.
import { INSTALLATION, NEWS, SERVICES, SITE, TIME_ZONE } from "./installation.mjs";
import { CLIENT_MODULES, INSTALLED, MODULE_PAGES } from "./modules.mjs";
import { HELP, sectionName } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import about from "./person-menu.es.mjs";

// A slow directory or a broken view must not hold up the rest of the page. Both start together and share a deadline.
export async function preferences(tools, order, ms = 1000) {
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  // What fails or comes late is named: that page is not to be taken for another one of this person (`renew`, work-frame.js).
  const LATE = Symbol(), read = fn => Promise.race([Promise.resolve().then(fn).catch(() => LATE), deadline.then(() => LATE)]);
  try {
    const [published, menu] = await Promise.all([read(tools), read(order)]);
    const partial = [["tools", published], ["order", menu]].filter(([, answer]) => answer === LATE).map(([name]) => name);
    return { tools: published === LATE ? [] : published ?? [], order: menu === LATE ? undefined : menu, partial };
  } finally { clearTimeout(timer); }
}

// OikSys owns the pages. A module comes from its installed path and the shared catalogue, never from a saved view.
export function personMenu({ matrix, user, see, readable, applications: granted = new Set(), connected, workspace, search, approve, events, gallery, tools, order, partial = [] }) {
  if (user?.is_guest !== false || user.role === "client") return null;
  const role = matrix.roles.find(r => r.id === user.role);
  const pages = [], applications = [], published = [], daily = [], stable = new Map();
  const entry = (id, label, href, icon = id, description, out = false) => ({
    id, label, href, icon, out, about: about[id] ?? description ?? "",
  });
  const full = SERVICES.plane && SERVICES.correo && SERVICES.vault;
  const plane = INSTALLATION.plane, linked = Boolean(plane && connected);
  for (const section of matrix.sections) {
    const { id, status, description, icon } = section;
    if (status === "soon") continue;
    const module = status === "module", href = module ? section.href : PAGES[id];
    if (!href || (id === "webs" && !INSTALLATION.vista)) continue;
    if (id === "administration") {
      if (user.can_manage_roles !== true) continue;
    } else if (module) {
      // The address of an application may be another than the name of its permission.
      const app = href.split("/")[1], own = [...INSTALLED.values()].find(one => (one.path ?? one.id) === app);
      if (!MODULE_PAGES.includes(app)) continue;
      if (own ? !granted.has(own.id) : CLIENT_MODULES.includes(app) ? !readable.has(app) : !see(id)) continue;
    } else if (!see(id)) continue;
    const item = entry(id, sectionName(matrix, section), href, icon, description);
    if (module && section.health) item.health = section.health;
    (module && id !== "administration" ? applications : pages).push(item);
    if (id !== "administration") daily.push(item);
  }
  const clients = entry("clients", T.frame.entries.clients, PAGES.clients);
  pages.push(clients);
  daily.push(clients);
  const home = see("home");
  if (SERVICES.plane && home) pages.push(entry("tray", T.frame.entries.tray, PAGES.tray));
  if (gallery) pages.push(entry("tools", T.frame.entries.tools, PAGES.tools));
  for (const [id, , icon] of HELP) {
    if (id === "incidencias" ? !SITE.issuesEnabled : id === "noticias" ? !NEWS : !full) continue;
    pages.push(entry(id, T.frame.help[id], PAGES[id], icon));
  }
  pages.push(entry("perfil", W.frame.profile, PAGES.perfil, "profile"));
  // Other applications, each with its own account: also for whoever has not connected theirs of Plane here.
  if (plane && workspace) applications.push(entry("plane", T.frame.entries.plane, plane + "/" + encodeURIComponent(workspace) + "/", "plane", "", true));
  for (const [id, icon] of [["correo", "mail"], ["vault", "vault"]]) if (SERVICES[id]) applications.push(entry(id, T.search.pages["app-" + id], INSTALLATION[id] + "/", icon, "", true));
  for (const tool of tools) {
    const item = entry("tool:" + tool.nombre, tool.titulo, tool.ruta, "tool", tool.descripcion);
    published.push(item);
    stable.set("tool:" + tool.id, item);
  }
  const index = new Map([...daily, ...published].map(item => [item.id, item]));
  // Views refer to stable registry IDs. Reusing the retired name of a tool never restores its old place.
  const lookup = id => order && id.startsWith("tool:") ? stable.get(id) : index.get(id);
  const menu = (order ?? role?.menu)?.map(lookup).filter(Boolean) ?? [...index.values()];
  // Todo lists first what this person uses, in their order, and last who administers and their own account.
  const place = new Map(menu.map((item, i) => [item.id, i])), last = ["administration", "perfil"];
  const rank = ({ id }) => place.get(id) ?? menu.length + 1 + last.indexOf(id);
  for (const list of [pages, applications, published]) list.sort((a, b) => rank(a) - rank(b));
  // Ayuda is the first of its pages that this company has; with none, it is not there.
  const foot = [entry("all", W.frame.all, PAGES.all), entry("help", W.frame.help, full ? PAGES.guias : NEWS ? PAGES.noticias : SITE.issuesEnabled ? PAGES.incidencias : null)].filter(item => item.href);
  const admin = pages.find(item => item.id === "administration");
  if (admin) foot.push(admin);

  // Their agents and Recepción do not need the account of Plane: where one is not installed it answers 404, and nothing is
  // said about it. Without Recepción, the intake of Plane, which checks its own permission (home-model.js).
  const sources = [["tasks", linked && home], ["pieces", linked && index.has("studio") && approve], ["reception", plane && home], ["signals", linked && index.has("paid")],
    ["notifications", linked && home], ["agents", plane && home], ["clients", events && home]].filter(([, on]) => on).map(([id]) => id);
  const can = [], notes = [], blocks = [];
  if (linked && index.has("studio") && approve) can.push("approve");
  if (plane && !linked) notes.push("connect_plane");
  if (!user.role) notes.push("choose_role");
  if (user.can_manage_roles === true) can.push("clients");
  if (gallery) can.push("tools");
  // Only an owner gives themselves a permission (src/permissions.mjs): anybody else is told who can.
  if (user.is_owner === true) can.push("own_permissions");
  for (const id of ["ads", "crm", "studio", "plan", "webs"]) {
    if (!index.has(id) || (!linked && ["studio", "plan"].includes(id))) continue;
    const { label, href } = index.get(id);
    blocks.push({ id, label, href });
  }
  // What an application of the installation gives, only to whoever may read it now, by client or not. It checks each read again.
  for (const item of applications) {
    const app = INSTALLED.get(item.id);
    if (!app || !readable.has(item.id)) continue;
    const { inicio, cliente } = app.manifest.interfaz, id = "app:" + item.id;
    if (home && inicio) {
      item.home = inicio;
      sources.push(id);
    }
    if (cliente) blocks.push({ id, label: item.label, href: item.href, endpoint: cliente });
  }
  const name = user.display_name ?? "";
  return { person: { name, role: role?.label ?? "" }, menu, foot, search: search === true,
    data: { schema_version: "oiksys-page.v1", person: { id: user.id, name }, plane, workspace: plane ? workspace : null, time_zone: TIME_ZONE,
      sources, can, notes, blocks, catalogue: [{ id: "pages", items: pages }, { id: "applications", items: applications }, { id: "tools", items: published }], ...(partial.length ? { partial } : {}) } };
}
