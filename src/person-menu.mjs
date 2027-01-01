// The order is a preference, never a permission. Only entries in this request's catalogue can be drawn.
import { CLIENT_NOUN, INSTALLATION, NEWS, SERVICES, SITE, TIME_ZONE } from "./installation.mjs";
import { applicationKind, CLIENT_MODULES, INSTALLED, MODULE_PAGES } from "./modules.mjs";
import { sectionName } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import K from "../public/_frame/v1/es-context.js";
import H from "../public/_frame/v1/es-help.js";
import { claimed } from "./characters.mjs";
import words from "./person-menu.es.mjs";

// A slow directory or a broken view must not hold up the rest of the page. All the reads start together and share a deadline.
export async function preferences(tools, order, links = () => [], ms = 1000, face = () => null) {
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  // What fails or comes late is named: that page is not to be taken for another one of this person (`renew`, work-frame.js).
  const LATE = Symbol(), read = fn => Promise.race([Promise.resolve().then(fn).catch(() => LATE), deadline.then(() => LATE)]);
  try {
    const [published, menu, outside, photo] = await Promise.all([read(tools), read(order), read(links), read(face)]);
    const partial = [["tools", published], ["order", menu], ["links", outside], ["photo", photo]].filter(([, answer]) => answer === LATE).map(([name]) => name);
    return { tools: published === LATE ? [] : published ?? [], order: menu === LATE ? undefined : menu, links: outside === LATE ? [] : outside, partial, ...(photo && photo !== LATE ? { photo } : {}) };
  } finally { clearTimeout(timer); }
}

// OikSys owns the pages. A module comes from its installed path and the shared catalogue, never from a saved view.
export function personMenu({ matrix, user, see, readable, applications: granted = new Set(), teamTasks = false, pieces = false, connected, workspace, search, events, gallery, changes, leftWaiting, handedIn, tools, order, photo = null, links = [], partial = [], noun = CLIENT_NOUN }) {
  if (user?.is_guest !== false || user.role === "client") return null;
  const role = matrix.roles.find(r => r.id === user.role);
  const pages = [], applications = [], published = [], daily = [], stable = new Map(), about = words(noun);
  const entry = (id, label, href, icon = id, description, out = false) => ({
    id, label, href, icon, out, about: about[id] ?? description ?? "",
  });
  const plane = INSTALLATION.plane, linked = Boolean(plane && connected);
  for (const section of matrix.sections) {
    const { id, status, description, icon } = section;
    if (status === "soon") continue;
    const module = status === "module", href = module ? section.href : PAGES[id];
    if (!href) continue;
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
  const clients = entry("clients", about.clientsName, PAGES.clients, matrix.clientIcon ?? "clients");
  pages.push(clients);
  daily.push(clients);
  const home = see("home");
  // Guías, Noticias and Incidencias are one page, Ayuda, that every company has. Telling a problem has its own line: the portal
  // keeps it (docs/contracts/oiksys-problems-v1.md), or Incidencias where it is installed.
  const problems = !SITE.issuesEnabled;
  pages.push({ ...entry("guias", W.frame.help, PAGES.guias, "help"), ...(NEWS ? {} : { about: about.onlyGuides }) });
  pages.push(entry("incidencias", H.tell, `${PAGES.guias}?ver=problemas#crear`, "issues"));
  // Where whoever administers finds what is published, to withdraw it. What has just arrived is in «Te toca».
  if (handedIn && user.can_manage_roles === true) pages.push(entry("tools", W.all.handed[0], PAGES.tools, "tool", W.all.handed[1]));
  pages.push(entry("perfil", W.frame.profile, PAGES.perfil, "profile"));
  // Other applications, each with its own account: also for whoever has not connected theirs of Plane here.
  if (plane && workspace) applications.push(entry("plane", T.frame.entries.plane, plane + "/" + encodeURIComponent(workspace) + "/", "plane", "", true));
  for (const [id, icon] of [["correo", "mail"], ["vault", "vault"]]) if (SERVICES[id]) applications.push(entry(id, T.search.pages["app-" + id], INSTALLATION[id] + "/", icon, "", true));
  for (const { id, name, url } of links) applications.push(entry("link:" + id, name, url, "apps", new URL(url).host, true));
  for (const item of applications) {
    // A name claimed in the file, never a verified identity. The built-in publisher is not a team member.
    const responsible = claimed(INSTALLED.get(item.id)?.manifest.dueno.nombre);
    if (responsible && responsible !== "OikSys") item.responsible = responsible;
    item.kind = item.out ? item.id === "plane" && INSTALLED.get("plane-tasks")?.outside ? "connected" : "link"
      : applicationKind(INSTALLED.get(item.id));
  }
  for (const tool of tools) {
    const item = entry("tool:" + tool.nombre, tool.titulo, tool.ruta, "tool", tool.descripcion);
    if (tool.responsible) item.responsible = tool.responsible;
    published.push(item);
    stable.set("tool:" + tool.id, item);
  }
  const index = new Map([...daily, ...published].map(item => [item.id, item]));
  // Views refer to stable registry IDs. Reusing the retired name of a tool never restores its old place.
  const lookup = id => order && id.startsWith("tool:") ? stable.get(id) : index.get(id);
  const menu = (order ?? role?.menu)?.map(lookup).filter(Boolean) ?? [...index.values()];
  // The catalogue lists first what this person uses, in their order, and last who administers and their own account.
  const place = new Map(menu.map((item, i) => [item.id, i])), last = ["administration", "perfil"];
  const rank = ({ id }) => place.get(id) ?? menu.length + 1 + last.indexOf(id);
  for (const list of [pages, applications, published]) list.sort((a, b) => rank(a) - rank(b));
  const foot = [entry("all", W.frame.all, PAGES.all), entry("help", W.frame.help, PAGES.guias)];
  const admin = pages.find(item => item.id === "administration");
  if (admin) foot.push(admin);

  // Their agents and Recepción do not need the account of Plane: where one is not installed it answers 404, and nothing is
  // said about it. Without Recepción, the intake of Plane, which checks its own permission (home-model.js).
  const sources = [["tasks", linked && home], ["handed", handedIn && home], ["reception", plane && home], ["changes", changes && home], ["requests", home], ["proposed", home], ["left", leftWaiting && home], ["context", home], ["unconfirmed", home], ["signals", linked && see("paid")],
    ["notifications", linked && home], ["agents", plane && home], ["clients", events && home], ["problems", problems && home]].filter(([, on]) => on).map(([id]) => id);
  const can = [], notes = [], blocks = [];
  if (problems) can.push("problems");
  if (plane && !linked) notes.push("connect_plane");
  if (!user.role) notes.push("choose_role");
  if (user.can_manage_roles === true) can.push("clients");
  if (gallery) can.push("tools");
  // Uploading a piece in Campañas, of one client or more. That application asks again for each one.
  if (pieces && index.has("campaigns")) can.push("pieces");
  // Only an owner gives themselves a permission (src/permissions.mjs): anybody else is told who can.
  if (user.is_owner === true) can.push("own_permissions");
  // What the company knows of a client. The store checks it on every read, client by client, so nothing here remembers a yes.
  blocks.push({ id: "context", label: K.name });
  for (const id of ["ads", "crm"]) {
    if (!index.has(id)) continue;
    const { label, href } = index.get(id);
    blocks.push({ id, label, href });
  }
  // What an application of the installation gives, only to whoever may read it now, by client or not. It checks each read again.
  for (const item of applications) {
    const app = INSTALLED.get(item.id);
    if (!app || !readable.has(item.id)) continue;
    const { inicio, cliente, busqueda } = app.manifest.interfaz, id = "app:" + item.id;
    if (busqueda?.includes("leer")) item.search = `/api/${app.path}/v1/buscar`;
    if (home && inicio) {
      item.home = inicio;
      // Only a reader of Tareas gets its public workspace. No gateway or management addresses.
      if (item.id === "plane-tasks" && !app.privateOutside && app.outside?.startsWith("https://")) {
        item.program = app.outside + "/";
        if (teamTasks) item.teamProjects = item.program + "projects/";
      }
      sources.push(id);
    }
    // Personal messages belong to the live card, only with a connected account.
    if (cliente && app.perClient) blocks.push({ id, label: item.label, href: item.href, endpoint: cliente });
  }
  const name = user.display_name ?? "";
  return { person: { name, role: role?.label ?? "", photo }, menu, foot, search: search === true,
    data: { schema_version: "oiksys-page.v1", person: { id: user.id, name, ...(photo ? { photo } : {}) }, plane, workspace: plane ? workspace : null, time_zone: TIME_ZONE,
      sources, can, notes, blocks, ...(SERVICES.plane && SERVICES.correo && SERVICES.vault ? { guides: true } : {}), ...(NEWS ? { news: true } : {}), catalogue: [{ id: "pages", items: pages }, { id: "applications", items: applications }, { id: "tools", items: published }], ...(partial.length ? { partial } : {}) } };
}
