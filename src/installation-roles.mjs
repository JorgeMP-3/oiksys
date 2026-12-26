// Read once, in the same installation as site.json. Older installations shipped without a matrix.
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { availableName, discover } from "../devkit/modules/application.mjs";
import { ICONS } from "./icons.mjs";
import { installationFile, INSTALLATION, SERVICES, SITE } from "./installation.mjs";

const identifier = value => typeof value === "string" && /^[a-z][a-z0-9_-]{0,40}$/.test(value)
  && !Object.hasOwn(Object.prototype, value) && value !== "workspace_admin";
const label = value => typeof value === "string" && value.trim().length > 0;
const unique = list => Array.isArray(list) && list.every(identifier) && new Set(list).size === list.length;
const localPath = value => typeof value === "string" && /^\/[a-z0-9][a-z0-9_/-]*$/.test(value);

export function validateMatrix(matrix) {
  const fail = field => { throw new Error("Invalid installation roles.json " + field); };
  if (matrix?.version !== 1 || !Array.isArray(matrix.roles) || !Array.isArray(matrix.sections)) fail("version or lists");
  const roles = matrix.roles.map(r => r?.id), sections = matrix.sections.map(s => s?.id);
  if (!unique(roles) || !roles.includes("admin") || !roles.includes("client")) fail("roles");
  if (!unique(sections) || !sections.includes("home")) fail("sections");
  for (const section of matrix.sections) {
    if (!label(section.label) || !["ready", "module", "soon"].includes(section.status)
        || (section.status === "module" && !localPath(section.href))
        || (section.health !== undefined && !localPath(section.health))) fail("section " + section.id);
  }
  if (matrix.menuLabels !== undefined && (!matrix.menuLabels || typeof matrix.menuLabels !== "object"
      || Array.isArray(matrix.menuLabels) || !Object.values(matrix.menuLabels).every(label))) fail("menu labels");
  if (matrix.areas !== undefined) {
    const areas = matrix.areas;
    if (!Array.isArray(areas) || !unique(areas.map(area => area?.id))
        || areas.some(area => !label(area.label) || !Array.isArray(area.entries))
        || !unique(areas.flatMap(area => area.entries))
        || areas.some(area => area.entries.some(id => !sections.includes(id) || ["home", "plan", "administration"].includes(id))))
      fail("menu areas");
  }
  const destinations = new Set(["clients", ...matrix.sections.filter(s => s.status !== "soon" && s.id !== "administration").map(s => s.id)]);
  // Published tools change without a rebuild. Validate their names here and resolve them against the live registry.
  // An installed application's place is a preference. Discovery and live grants still decide whether it appears.
  const destination = id => typeof id === "string" && (destinations.has(id) || (availableName(id) && Object.hasOwn(matrix.applications ?? {}, id))
    || (/^tool:[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(id) && availableName(id.slice(5))));
  for (const role of matrix.roles) {
    if (role.menu !== undefined && (!Array.isArray(role.menu) || !role.menu.every(destination)
        || new Set(role.menu).size !== role.menu.length || !role.menu.includes("home") || role.id === "client"))
      fail("menu for " + role.id);
    if (!label(role.label) || !role.access || typeof role.access !== "object" || Array.isArray(role.access)
        || Object.entries(role.access).some(([id, level]) => !sections.includes(id) || !["full", "partial", "none"].includes(level)))
      fail("access for " + role.id);
  }
  if (!unique(matrix.departments) || matrix.departments.some(id => !label(matrix.departmentLabels?.[id] ?? matrix.roles.find(r => r.id === id)?.label)))
    fail("departments");
  const admins = matrix.administrators ?? [];
  if (!unique(admins) || admins.some(id => id === "client" || !roles.includes(id))) fail("administrators");
  return matrix;
}

export function loadInstallation(file = installationFile("roles.json"), report) {
  let source;
  try { source = readFileSync(file, "utf8"); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    source = readFileSync(new URL("../deploy/example/roles.json", import.meta.url), "utf8");
  }
  const matrix = validateMatrix(JSON.parse(source));
  const icon = SITE.installation?.clientIcon;
  if (typeof icon === "string" && Object.hasOwn(ICONS, icon)) matrix.clientIcon = icon;
  const applications = discover(dirname(file), matrix, report);
  const configured = Object.keys(matrix.applications ?? {}).filter(availableName);
  delete matrix.applications;
  // A static build can outlive every application and even the policy itself.
  const base = configured.length ? structuredClone(matrix) : matrix;
  if (configured.length) {
    // Neither the fallback snapshot nor an invalid or removed manifest leaves a dangling menu ID.
    const installed = new Set(applications.filter(app => app.page).map(app => app.id));
    const builtIn = id => !configured.includes(id) || matrix.sections.some(section => section.id === id);
    for (const role of base.roles) if (role.menu) role.menu = role.menu.filter(builtIn);
    for (const role of matrix.roles) if (role.menu) role.menu = role.menu.filter(id => builtIn(id) || installed.has(id));
  }
  for (const app of applications) {
    if (!app.page) continue;
    const chosen = SITE.installation?.applicationIcons?.[app.id];
    const icon = typeof chosen === "string" && Object.hasOwn(ICONS, chosen) ? chosen : "apps";
    matrix.sections.push({ id: app.id, label: app.label, group: "applications", status: "module", icon,
      description: app.manifest.descripcion, href: app.manifest.ruta, health: app.health });
    for (const role of matrix.roles) role.access[app.id] = app.roles.includes(role.id) ? "full" : "none";
  }
  return { matrix, base, applications, configured };
}

export const loadMatrix = file => loadInstallation(file).matrix;
// Anybody with a session may read it, a guest too: the menu of a role does not say which tools it has.
export const withoutTools = menu => menu?.filter(id => !id.startsWith("tool:"));
export const publicRoles = matrix => JSON.stringify({ ...matrix, roles: matrix.roles.map(role => role.menu ? { ...role, menu: withoutTools(role.menu) } : role),
  sections: matrix.sections.map(({ preferences, ...section }) => section) });

// Plane-backed sections cannot be re-enabled by a stale assignment or a saved override.
export function installedMatrix(matrix, services) {
  if (services.plane && services.correo && services.vault) return matrix;
  const absent = new Set(services.plane ? [] : ["plan", "results", "studio", "paid"]);
  if (!INSTALLATION.vista) absent.add("webs");
  const sections = matrix.sections.filter(s => !absent.has(s.id)).map(({ preferences, ...s }) =>
    preferences && services.correo ? { ...s, preferences } : s);
  const roles = matrix.roles.map(role => ({ ...role, access: Object.fromEntries(Object.entries(role.access).filter(([id]) => !absent.has(id))),
    ...(role.menu && { menu: role.menu.filter(id => !absent.has(id)) }) }));
  const areas = matrix.areas?.map(area => ({ ...area, entries: area.entries.filter(id => !absent.has(id)) }));
  return { ...matrix, sections, roles, areas, ...(!services.plane ? { note: "" } : {}) };
}
const installation = loadInstallation();
export const MATRIX = installedMatrix(installation.matrix, SERVICES);
export const BASE_MATRIX = installedMatrix(installation.base, SERVICES);
export const { applications: APPLICATIONS, configured: CONFIGURED } = installation;
export const PROFILE_OPTIONS = {
  roles: Object.fromEntries(MATRIX.roles.filter(r => r.id !== "client").map(r => [r.id, r.label])),
  departments: Object.fromEntries(MATRIX.departments.map(id => [id, MATRIX.departmentLabels?.[id] ?? MATRIX.roles.find(r => r.id === id).label])),
};
