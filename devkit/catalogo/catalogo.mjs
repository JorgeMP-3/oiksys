// Reads the catalogue of capabilities (capacidades.openapi.json) and leaves it as an easy list. The simulator, `devkit
// comprobar` and `devkit preparar` (which writes each tool's types) use it.
import { installedModules } from "../installation.mjs";
import { BUILT_INS, ACTIONS, ACTION_OWNERS } from "../modules/catalogue.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RUTA_CATALOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), "capacidades.openapi.json");

const CAMPOS = ["id", "version", "dueno", "contrato", "permisos", "por_cliente", "estabilidad", "datos_personales"];
const ID = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;


/** @returns {{documento: object, capacidades: Array<object>}} */
export function cargarCatalogo(ruta = RUTA_CATALOGO) {
  const documento = JSON.parse(readFileSync(ruta, "utf8"));
  const capacidades = [];
  for (const [ruta_, operaciones] of Object.entries(documento.paths ?? {})) {
    for (const [metodo, op] of Object.entries(operaciones)) {
      const c = op["x-oiksys-capacidad"];
      if (!c) throw new Error(`${metodo.toUpperCase()} ${ruta_}: le falta x-oiksys-capacidad`);
      capacidades.push({
        ...c,
        metodo: metodo.toUpperCase(),
        ruta: ruta_,
        parametros: (op.parameters ?? []).map((p) => resolver(documento, p)).map((p) => ({ nombre: p.name, en: p.in })),
      });
    }
  }
  return { documento, capacidades };
}

function resolver(documento, nodo) {
  if (!nodo.$ref) return nodo;
  return nodo.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], documento);
}

/** Errors in the shape of the catalogue. Empty if it is right. */
export function validarCatalogo({ documento, capacidades }) {
  const { apps } = installedModules();
  const owners = [...ACTION_OWNERS, ...apps.map(m => m.id)];
  const permissions = new Set([...BUILT_INS, ...apps].filter(m => m.label).flatMap(m => (m.actions ?? ACTIONS).map(action => `${m.id}:${action}`)));
  const errores = [];
  if (documento.info?.["x-oiksys-catalogo"] !== "oiksys-capacidades.v1") errores.push("info.x-oiksys-catalogo no es oiksys-capacidades.v1");
  const vistos = new Set();
  for (const c of capacidades) {
    const donde = `${c.metodo} ${c.ruta}`;
    for (const k of CAMPOS) if (!(k in c)) errores.push(`${donde}: falta ${k}`);
    if (!ID.test(c.id ?? "")) errores.push(`${donde}: id «${c.id}» no es <área>.<nombre>`);
    const pair = `${c.id}@${c.version}`;
    if (vistos.has(pair)) errores.push(`${donde}: id y versión repetidos ${pair}`);
    vistos.add(pair);
    const action = c.tipo === 'accion', a = c.accion;
    if (action ? c.metodo !== 'POST' || !owners.includes(c.dueno) || c.acceso !== 'persona' || c.visibilidad !== 'equipo' || c.estabilidad !== 'estable'
      || c.datos_personales !== false || typeof c.documento !== 'string' || !/^https:\/\//.test(c.documento)
      || !Array.isArray(c.consumidores) || !a || a.vista_previa !== true || a.confirmacion !== 'confirm_token'
      || a.idempotencia !== 'Idempotency-Key' || !Object.hasOwn(a, 'deshacer') || typeof a.auditoria !== 'string' || !a.auditoria.trim()
      || !Object.hasOwn(a, 'efecto_externo') || ![null, 'meta', 'plane', 'correo'].includes(a.efecto_externo) : c.metodo !== 'GET')
      errores.push(`${donde}: método o protección de la capacidad inválidos`);
    if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*\//.test(c.ruta) || c.ruta.split('/')[2] !== c.dueno
      || /\/(internal|servicio|ingesta)\//.test(c.ruta)) errores.push(`${donde}: solo rutas públicas del dueño /api/…`);
    // A self-read (acceso: propio, oiksys-capacidades.v1 §3) has no permission and no client scope: it only returns
    // the caller's own data. Every other capability needs at least one app:acción.
    if (c.acceso === "propio") {
      if (!Array.isArray(c.permisos) || c.permisos.length || c.por_cliente !== false || c.datos_personales !== false)
        errores.push(`${donde}: una lectura propia no lleva permisos, ni cliente, ni datos personales`);
    } else if (!Array.isArray(c.permisos) || c.permisos.length === 0 || !c.permisos.every((p) => permissions.has(p)))
      errores.push(`${donde}: permisos tienen que ser app:acción`);
    if (!["estable", "prueba"].includes(c.estabilidad)) errores.push(`${donde}: estabilidad «${c.estabilidad}»`);
    if (typeof c.version !== "string" || !/^\d+$/.test(c.version)) errores.push(`${donde}: version tiene que ser una cadena con un número`);
    const operacion = documento.paths[c.ruta][c.metodo.toLowerCase()];
    if (operacion.operationId !== c.id) errores.push(`${donde}: operationId distinto del id`);
  }
  return errores;
}

/** A regular expression that recognizes a capability's path with its path parameters. */
export function patronDeRuta(ruta) {
  const cuerpo = ruta.split(/\{[^}]+\}/).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^/]+)");
  return new RegExp(`^${cuerpo}$`);
}
