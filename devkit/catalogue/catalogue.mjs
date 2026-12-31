// Reads the catalogue of capabilities (capabilities.openapi.json) and leaves it as an easy list. The simulator, `devkit
// comprobar` and `devkit preparar` (which writes each tool's types) use it.
import { installedModules } from "../installation.mjs";
import { namesAllowed } from "../modules/box.mjs";
import { BUILT_INS, ACTIONS, ACTION_OWNERS } from "../modules/catalogue.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CATALOGUE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "capabilities.openapi.json");

const FIELDS = ["id", "version", "dueno", "contrato", "permisos", "por_cliente", "estabilidad", "datos_personales"];
const ID = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

/**
 * The catalogue as a list. Each capability keeps the field names of its contract (x-oiksys-capacidad, in Spanish), and
 * `metodo`, `ruta` and `parametros` follow them: a tool's tests give this same shape to createBlockRelay.
 * @returns {{document: object, capabilities: Array<object>}}
 */
export function loadCatalogue(file = CATALOGUE_PATH) {
  const document = JSON.parse(readFileSync(file, "utf8"));
  const capabilities = [];
  for (const [route, operations] of Object.entries(document.paths ?? {})) {
    for (const [method, op] of Object.entries(operations)) {
      const c = op["x-oiksys-capacidad"];
      if (!c) throw new Error(`${method.toUpperCase()} ${route}: x-oiksys-capacidad is missing`);
      capabilities.push({
        ...c,
        metodo: method.toUpperCase(),
        ruta: route,
        parametros: (op.parameters ?? []).map((p) => resolve(document, p)).map((p) => ({ nombre: p.name, en: p.in })),
      });
    }
  }
  return { document, capabilities };
}

function resolve(document, node) {
  if (!node.$ref) return node;
  return node.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], document);
}

/** Errors in the shape of the catalogue. Empty if it is right. */
export function validateCatalogue({ document, capabilities }) {
  const { apps } = installedModules();
  const owners = [...ACTION_OWNERS, ...apps.map(m => m.id)];
  const permissions = new Set([...BUILT_INS, ...apps].filter(m => m.label).flatMap(m => (m.actions ?? ACTIONS).map(action => `${m.id}:${action}`)));
  const errors = [];
  if (document.info?.["x-oiksys-catalogo"] !== "oiksys-capacidades.v1") errors.push("info.x-oiksys-catalogo is not oiksys-capacidades.v1");
  const seen = new Set();
  for (const c of capabilities) {
    const where = `${c.metodo} ${c.ruta}`;
    for (const k of FIELDS) if (!(k in c)) errors.push(`${where}: ${k} is missing`);
    if (!ID.test(c.id ?? "")) errors.push(`${where}: the id "${c.id}" is not <area>.<name>`);
    const pair = `${c.id}@${c.version}`;
    if (seen.has(pair)) errors.push(`${where}: repeated id and version ${pair}`);
    seen.add(pair);
    const action = c.tipo === 'accion', a = c.accion;
    if (action ? c.metodo !== 'POST' || !owners.includes(c.dueno) || c.acceso !== 'persona' || c.visibilidad !== 'equipo' || c.estabilidad !== 'estable'
      || c.datos_personales !== false || typeof c.documento !== 'string' || !/^https:\/\//.test(c.documento)
      || !Array.isArray(c.consumidores) || !a || a.vista_previa !== true || a.confirmacion !== 'confirm_token'
      || a.idempotencia !== 'Idempotency-Key' || !Object.hasOwn(a, 'deshacer') || typeof a.auditoria !== 'string' || !a.auditoria.trim()
      || !Object.hasOwn(a, 'efecto_externo') || ![null, 'meta', 'plane', 'correo'].includes(a.efecto_externo) : c.metodo !== 'GET')
      errors.push(`${where}: the method or the protection of the capability is not valid`);
    if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*\//.test(c.ruta) || c.ruta.split('/')[2] !== c.dueno
      || /\/(internal|servicio|ingesta)\//.test(c.ruta)) errors.push(`${where}: only public routes of the owner, /api/…`);
    // A self-read (acceso: propio, oiksys-capacidades.v1 §3) has no permission and no client scope: it only returns
    // the caller's own data. Every other capability needs at least one app:action.
    if (c.acceso === "propio") {
      if (!Array.isArray(c.permisos) || c.permisos.length || c.por_cliente !== false || !namesAllowed(c))
        errors.push(`${where}: an own read has no permissions, no client and, unless it is one of the two of names, no personal data`);
    } else if (!Array.isArray(c.permisos) || c.permisos.length === 0 || !c.permisos.every((p) => permissions.has(p)))
      errors.push(`${where}: permisos have to be app:action`);
    if (!["estable", "prueba"].includes(c.estabilidad)) errors.push(`${where}: estabilidad "${c.estabilidad}"`);
    if (typeof c.version !== "string" || !/^\d+$/.test(c.version)) errors.push(`${where}: version has to be a string with a number`);
    const operation = document.paths[c.ruta][c.metodo.toLowerCase()];
    if (operation.operationId !== c.id) errors.push(`${where}: operationId is not the id`);
  }
  return errors;
}

/** A regular expression that recognizes a capability's path with its path parameters. */
export function routePattern(route) {
  const body = route.split(/\{[^}]+\}/).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^/]+)");
  return new RegExp(`^${body}$`);
}
