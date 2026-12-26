// oiksys-modulo.v1, installation application. No module code is imported or run.
// The same reader can be used by the standalone kit with a copy of the installation.
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BUILT_INS, RESERVED } from "./catalogue.mjs";

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const plain = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
const id = value => typeof value === "string" && /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(value) && !Object.hasOwn(Object.prototype, value);
const check = (ok, field) => { if (!ok) throw new Error(field); };
function fields(value, name, required, optional = []) {
  check(object(value), name || "manifest");
  const prefix = name ? name + "." : "";
  for (const key of required) check(Object.hasOwn(value, key), prefix + key);
  for (const key of Object.keys(value)) check(required.includes(key) || optional.includes(key), prefix + JSON.stringify(key));
}
const unique = (values, valid, max = 50) => Array.isArray(values) && values.length <= max
  && values.every(valid) && new Set(values).size === values.length;

// A root path also owns /api/<path>/. Never let an application take an existing
// route, an identity purpose or a built-in permission even when it has no page.
const reserved = new Set([...RESERVED, ...BUILT_INS.flatMap(m => [m.id, m.path]),
  "bff", "proxy", "oiksys", "oiksys-sonda", "oiksys-mcp-connect", "oiksys-plane-mcp-credential", "herramienta",
  "capacidades", "whatsapp-binding", "kit", "inicio", "movil", "bienvenida", "art", "ads", "boards",
  "next", "apps", "clients", "clientes", "sections", "views", "work", "company", "conectar", "conexiones", "brand", "vendor", "webs",
  "login", "logout", "healthz", "herramientas", "shell", "aplicaciones", "guias", "noticias", "incidencias", "tu-proyecto",
  "problems", "profile", "roles", "tools", "tray", "home", "plan", "administration", "permisos", "identity", "auth", "admin", "administracion", "studio", "results", "paid"]);

const titleKey = title => title.trim().normalize("NFKC").toLowerCase();
const builtInTitles = new Set([...BUILT_INS.flatMap(m => [m.id, m.label].filter(Boolean)), "Administración", "Incidencias", "Correo", "Clientes"].map(titleKey));

export const availableName = name => id(name) && !reserved.has(name);

export function application(m) {
  fields(m, "", ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno",
    "capacidades", "permisos", "datos_propios", "publicacion", "servidor", "acceso", "interfaz"]);
  check(m.schema === "oiksys-modulo.v1", "schema");
  check(m.tipo === "aplicacion", "tipo");
  check(availableName(m.nombre), "nombre");
  check(plain(m.titulo, 60) && !/oiksys|nexo/i.test(m.titulo) && !builtInTitles.has(titleKey(m.titulo)), "titulo");
  check(plain(m.descripcion, 280), "descripcion");
  check(typeof m.version === "string" && /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(m.version), "version");
  fields(m.dueno, "dueno", ["nombre", "correo"]);
  check(plain(m.dueno.nombre, 120), "dueno.nombre");
  check(plain(m.dueno.correo, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.dueno.correo), "dueno.correo");
  check(unique(m.capacidades, c => {
    fields(c, "capacidades", ["id", "version"]);
    return typeof c.id === "string" && /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(c.id)
      && typeof c.version === "string" && /^[1-9]\d{0,3}$/.test(c.version);
  }) && new Set(m.capacidades.map(c => c.id)).size === m.capacidades.length, "capacidades");
  check(unique(m.permisos, p => typeof p === "string" && /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(p))
    && m.permisos.every((p, i) => !i || p > m.permisos[i - 1]), "permisos");
  if (m.datos_propios !== null) {
    const data = m.datos_propios;
    fields(data, "datos_propios", ["base", "que", "datos_personales", "retencion_dias"]);
    check(plain(data.base, 60), "datos_propios.base");
    check(plain(data.que, 280), "datos_propios.que");
    check(typeof data.datos_personales === "boolean", "datos_propios.datos_personales");
    check(Number.isSafeInteger(data.retencion_dias) && data.retencion_dias > 0, "datos_propios.retencion_dias");
  }
  const group = m.publicacion?.nivel === "grupo";
  fields(m.publicacion, "publicacion", group ? ["nivel", "roles"] : ["nivel"]);
  check(["general", "personal", "grupo"].includes(m.publicacion.nivel), "publicacion.nivel");
  if (group) check(unique(m.publicacion.roles, r => typeof r === "string" && /^[a-z][a-z0-9_-]{0,40}$/.test(r) && r !== "client")
    && m.publicacion.roles.length, "publicacion.roles");

  const path = typeof m.ruta === "string" && m.ruta.slice(1, -1);
  check(availableName(path) && m.ruta === "/" + path + "/", "ruta");
  const endpoint = url => typeof url === "string" && url.startsWith("/api" + m.ruta)
    && url.length <= 200 && /^\/api\/[a-z0-9-]+(?:\/[a-z0-9_-]+)+$/.test(url);
  const server = m.servidor;
  fields(server, "servidor", ["salud", "protegida", "timeout_s"]);
  check(endpoint(server.salud), "servidor.salud");
  check(endpoint(server.protegida) && server.protegida !== server.salud, "servidor.protegida");
  check(Number.isInteger(server.timeout_s) && server.timeout_s >= 1 && server.timeout_s <= 60, "servidor.timeout_s");
  fields(m.acceso, "acceso", ["por_cliente", "acciones"]);
  check(typeof m.acceso.por_cliente === "boolean", "acceso.por_cliente");
  const labels = m.acceso.acciones;
  check(object(labels) && Object.keys(labels).length && Object.keys(labels).length <= 32, "acceso.acciones");
  const actions = Object.keys(labels);
  for (const action of actions) check(/^[a-z][a-z0-9-]{0,31}$/.test(action) && !Object.hasOwn(Object.prototype, action)
    && plain(labels[action], 60), "acceso.acciones." + JSON.stringify(action));
  const ui = m.interfaz;
  fields(ui, "interfaz", ["menu"], ["inicio", "cliente", "busqueda"]);
  check(typeof ui.menu === "boolean", "interfaz.menu");
  // What Inicio and a client's page read goes with the page of the application and the grant `leer`: without them the portal
  // never asks for it, and nothing else would say so.
  const asked = (field, more = []) => {
    const missing = [[ui.menu, '"menu": true'], [actions.includes("leer"), 'an action called "leer"'], ...more].filter(([there]) => !there).map(([, what]) => what);
    check(!missing.length, `interfaz.${field} (it needs ${missing.join(" and ")})`);
  };
  if ("inicio" in ui) { check(endpoint(ui.inicio), "interfaz.inicio"); asked("inicio"); }
  if ("cliente" in ui) {
    check(endpoint(ui.cliente), "interfaz.cliente");
    asked("cliente", [[m.acceso.por_cliente, '"por_cliente": true']]);
  }
  if ("busqueda" in ui) check(unique(ui.busqueda, a => actions.includes(a)), "interfaz.busqueda");
  return { id: m.nombre, label: m.titulo, path, page: ui.menu, perClient: m.acceso.por_cliente,
    actions, labels, health: server.salud, protected: server.protegida, timeout: server.timeout_s, manifest: m };
}

function readApplication(dir, name, policy, matrix) {
  const field = "roles.json applications." + name;
  fields(policy, field, ["roles"], ["agents"]);
  check(unique(policy.roles, r => r !== "client" && matrix.roles.some(role => role.id === r)), field + ".roles");
  check(!("agents" in policy) || typeof policy.agents === "boolean", field + ".agents");
  const folder = join(dir, "modules", name), file = join(folder, "oiksys-modulo.json");
  check(lstatSync(join(dir, "modules")).isDirectory() && lstatSync(folder).isDirectory(), "folder");
  const stat = lstatSync(file);
  check(stat.isFile() && stat.size <= 65536, "file");
  let manifest;
  try { manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file))); }
  catch { throw new Error("JSON"); }
  const app = application(manifest);
  check(app.id === name && !matrix.sections.some(s => s.id === name), "nombre");
  check(!matrix.sections.some(s => s.href?.split("/")[1] === app.path), "ruta");
  check(!matrix.sections.some(s => s.status === "module" && titleKey(s.label) === titleKey(app.label)), "titulo");
  check(!policy.agents || (app.perClient && app.actions.includes("leer")), field + ".agents");
  return { ...app, roles: policy.roles, agent: policy.agents === true };
}

// The installation is an allowlist. Only open a file after validating its directory
// name. A missing, ambiguous or malformed entry never admits a partial application.
export function discover(dir, matrix, report = console.error) {
  if (matrix.applications === undefined) return [];
  if (!object(matrix.applications)) { report("Invalid " + join(dir, "roles.json") + " field applications"); return []; }
  const result = [], owners = new Map();
  const invalid = (name, field) => report(`The application "${name}" is left out. Invalid ${join(dir, "modules", name, "oiksys-modulo.json")} field ${field}`);
  for (const [name, policy] of Object.entries(matrix.applications)) {
    if (!availableName(name)) { report("Invalid roles.json applications." + JSON.stringify(name)); continue; }
    try {
      const app = readApplication(dir, name, policy, matrix);
      // Installation order breaks ties. A rejected file never claims either name.
      const collision = owners.has(app.id) ? "nombre" : owners.has(app.path) ? "ruta" : null;
      if (collision) {
        const owner = owners.get(collision === "nombre" ? app.id : app.path);
        invalid(name, collision + " (already claimed by " + owner + ")");
        continue;
      }
      owners.set(app.id, app.id);
      owners.set(app.path, app.id);
      result.push(app);
    } catch (error) { invalid(name, error.code ?? error.message); }
  }
  return result;
}
