// The order is a preference, never a permission. Only entries in this request's catalogue can be drawn.
import { INSTALLATION, SERVICES, SITE } from "./installation.mjs";
import { CLIENT_MODULES, INSTALLED, MODULE_PAGES } from "./modules.mjs";
import { sectionName } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import H from "../public/_frame/v1/es-help.js";
import about, { partsOf, tasksBlock } from "./person-menu.es.mjs";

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

const entry = (id, label, href, icon = id, description, out = false) => ({
  id, label, href, icon, out, about: about[id] ?? description ?? "",
});

// The everyday frame and the sample in the company editor share these links.
export function menuFoot() {
  return [entry("all", W.frame.all, PAGES.all ?? "/next/todo/"), entry("help", W.frame.help, PAGES.guias)];
}

// OikSys owns the pages. A module comes from its installed path and the shared catalogue, never from a saved view.
export function personMenu({ matrix, user, see, readable, applications: granted = new Set(), connected, workspace, search, approve, events, gallery, problems = false, tools, order, partial = [] }) {
  if (user?.is_guest !== false || user.role === "client") return null;
  const role = matrix.roles.find(r => r.id === user.role);
  const pages = [], applications = [], published = [], daily = [], stable = new Map();
  // Piezas and Resultados both show part of Paid Media. A place in the menu does not grant their other reads.
  const paid = matrix.sections.some(section => section.id === "paid" && section.status === "ready") && see("paid");
  const studio = see("studio");
  const plane = INSTALLATION.plane, linked = Boolean(plane && connected);
  for (const section of matrix.sections) {
    const { id, status, description, icon } = section;
    if (status === "soon" || id === "paid") continue;
    const module = status === "module", href = module ? section.href : PAGES[id];
    if (!href || (id === "webs" && !INSTALLATION.vista)) continue;
    if (id === "administration") {
      if (user.can_manage_roles !== true) continue;
    } else if (module) {
      // The address of an application may be another than the name of its permission.
      const app = href.split("/")[1], own = [...INSTALLED.values()].find(one => (one.path ?? one.id) === app);
      if (!MODULE_PAGES.includes(app)) continue;
      if (own ? !granted.has(own.id) : CLIENT_MODULES.includes(app) ? !readable.has(app) : !see(id)) continue;
    } else if (!see(id) && !(paid && ["studio", "results"].includes(id))) continue;
    const item = entry(id, sectionName(matrix, section), href, icon, description);
    if (["studio", "results"].includes(id)) {
      item.reads = [id, "paid"].filter(key => key === "paid" ? paid : see(key));
      // Whoever has one of its parts reads what that part is, not what the whole page does.
      if (item.reads.length === 1) item.about = partsOf[id][item.reads[0]] ?? item.about;
    }
    if (module && section.health) item.health = section.health;
    (module && id !== "administration" ? applications : pages).push(item);
    if (id !== "administration") daily.push(item);
  }
  const clients = entry("clients", T.frame.entries.clients, PAGES.clients, matrix.clientIcon ?? "clients");
  pages.push(clients);
  daily.push(clients);
  const home = see("home");
  // Guías, Noticias and Incidencias are one page, Ayuda, that every company has. Telling a problem has its own line, where
  // something answers it: this server (`problems`, docs/contracts/oiksys-problems-v1.md) or the module Incidencias.
  pages.push(entry("guias", W.frame.help, PAGES.guias, "help"));
  if (problems || SITE.issuesEnabled) pages.push(entry("incidencias", H.tell, `${PAGES.guias}?ver=problemas#crear`, "issues"));
  if (user.can_manage_roles === true) pages.push(entry("company", W.titles.company, PAGES.company));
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
  // Resumen, of Paid Media, is Resultados now: who has it in their menu keeps the place, and only once.
  const lookup = id => order && id.startsWith("tool:") ? stable.get(id) : index.get(id === "paid" && paid ? "results" : id);
  const chosen = (order ?? role?.menu)?.map(lookup).filter(Boolean), menu = chosen ? [...new Set(chosen)] : [...index.values()];
  // Todo lists first what this person uses, in their order, and last who administers and their own account.
  const place = new Map(menu.map((item, i) => [item.id, i])), last = ["company", "administration", "perfil"];
  const rank = ({ id }) => place.get(id) ?? menu.length + 1 + last.indexOf(id);
  for (const list of [pages, applications, published]) list.sort((a, b) => rank(a) - rank(b));
  const foot = menuFoot();
  const admin = pages.find(item => item.id === "administration");
  if (admin) foot.push(admin);

  // The to-dos of OikSys are for a company without a task manager of its own (oiksys-work-storage-v1.md). Their agents and
  // Recepción do not need the account of Plane: where one is not installed it answers 404, and nothing is said about it.
  // Without Recepción, the intake of Plane, which checks its own permission (home-model.js).
  const sources = [["tasks", linked && home], ["pieces", linked && index.has("studio") && studio], ["reception", plane && home], ["signals", linked && paid],
    ["notifications", linked && home], ["agents", plane && home], ["clients", events && home], ["problems", problems && home], ["todos", !plane && home]].filter(([, on]) => on).map(([id]) => id);
  const can = home ? ["later", ...(plane ? [] : ["todos", "done", "outcome"])] : [], notes = [], blocks = [];
  if (linked && index.has("studio") && studio && approve) can.push("approve");
  if (problems) can.push("problems");
  if (plane && !linked) notes.push("connect_plane");
  if (!user.role) notes.push("choose_role");
  if (user.can_manage_roles === true) can.push("clients");
  if (gallery) can.push("tools");
  for (const id of ["ads", "crm", "studio", "plan", "webs"]) {
    if (!index.has(id) || (id === "studio" && !studio) || (!linked && ["studio", "plan"].includes(id))) continue;
    const { label, href } = index.get(id);
    blocks.push({ id, label, href, simulated: false });
  }
  // Only a live read grant enables a contribution, by client or not. The application checks each read again.
  for (const item of applications) {
    const app = INSTALLED.get(item.id);
    if (!app || !readable.has(item.id)) continue;
    const { inicio, cliente } = app.manifest.interfaz, id = "app:" + item.id;
    if (home && inicio) {
      item.home = inicio;
      sources.push(id);
    }
    if (cliente) blocks.push({ id, label: item.label, href: item.href, endpoint: cliente, simulated: false });
  }
  // What each application knows of a client goes before what there is to do for them.
  if (sources.includes("todos")) blocks.push({ id: "todos", label: tasksBlock, href: null, simulated: false });
  const name = user.display_name ?? "";
  return { person: { name, role: role?.label ?? "", roleId: role?.id ?? null }, menu, foot, search: search === true,
    data: { schema_version: "oiksys-page.v1", person: { id: user.id, name }, plane, workspace: plane ? workspace : null,
      sources, can, notes, blocks, ...(SERVICES.plane && SERVICES.correo && SERVICES.vault ? { guides: true } : {}), catalogue: [{ id: "pages", items: pages }, { id: "applications", items: applications }, { id: "tools", items: published }], ...(partial.length ? { partial } : {}) } };
}
