// Writes `capacidades.ts` of @oiksys/cliente from the catalogue: the path and parameters of each capability and the
// types of its answers. A tool gets autocompletion, and the compiler warns if it uses a field that does not exist.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cargarCatalogo } from "../catalogo/catalogo.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FUENTE = path.join(AQUI, "fuente");

const nombreDe = (ref) => ref.split("/").pop();

/** From JSON Schema (what the catalogue uses) to a TypeScript type. */
function tipo(s, sangria = "") {
  if (s.$ref) return nombreDe(s.$ref);
  if ("const" in s) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  const tipos = Array.isArray(s.type) ? s.type : [s.type ?? "object"];
  const partes = tipos.map((t) => {
    switch (t) {
      case "string": return "string";
      case "integer": case "number": return "number";
      case "boolean": return "boolean";
      case "null": return "null";
      case "array": return `${envolver(tipo(s.items ?? {}, sangria))}[]`;
      case "object": return objeto(s, sangria);
      default: return "unknown";
    }
  });
  return partes.join(" | ");
}
const envolver = (t) => (/[|&]/.test(t) ? `(${t})` : t);

function objeto(s, sangria) {
  const props = Object.entries(s.properties ?? {});
  if (!props.length && s.additionalProperties) return `Record<string, ${tipo(s.additionalProperties, sangria)}>`;
  if (!props.length) return "Record<string, unknown>";
  const req = new Set(s.required ?? []);
  const dentro = sangria + "  ";
  const lineas = props.map(([k, v]) => {
    const doc = v.description ? `${dentro}/** ${v.description} */\n` : "";
    return `${doc}${dentro}${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : JSON.stringify(k)}${req.has(k) ? "" : "?"}: ${tipo(v, dentro)};`;
  });
  return `{\n${lineas.join("\n")}\n${sangria}}`;
}

function resolver(documento, nodo) {
  return nodo.$ref ? nodo.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], documento) : nodo;
}

/** The content of capacidades.ts. */
export function generarCapacidades(catalogo = cargarCatalogo(), { unpublished = false } = {}) {
  const { documento, capacidades } = catalogo;
  const out = [
    "// @oiksys/cliente · generado por el devkit desde el catálogo de capacidades (catalogo/capacidades.openapi.json).",
    `// Catálogo ${documento.info.version}. No se edita a mano: ./devkit preparar lo vuelve a escribir.`,
    "",
  ];
  for (const [nombre, s] of Object.entries(documento.components.schemas)) {
    if (s.description) out.push(`/** ${s.description} */`);
    out.push(`export type ${nombre} = ${tipo(s)};`, "");
  }
  out.push("/** Cada capacidad: su ruta en OikSys, sus parámetros de consulta y lo que pide a quien mira. */");
  out.push("export const CAPACIDADES = {");
  for (const c of capacidades) {
    const query = c.parametros.filter((p) => p.en === "query").map((p) => p.nombre);
    out.push(
      `  ${JSON.stringify(c.id)}: { version: ${JSON.stringify(c.version)}, ruta: ${JSON.stringify(c.ruta)}, ` +
        `query: ${JSON.stringify(query)}, permisos: ${JSON.stringify(c.permisos)}, contrato: ${JSON.stringify(c.contrato)}, tipo: ${JSON.stringify(c.tipo ?? 'lectura')}, publicada: ${!unpublished} },`,
    );
  }
  out.push("} as const;", "", "export type IdCapacidad = keyof typeof CAPACIDADES;", "");

  out.push("/** Los parámetros de cada capacidad: los de la ruta, obligatorios; los de consulta, opcionales. */");
  out.push("export interface Parametros {");
  for (const c of capacidades) {
    const op = documento.paths[c.ruta][c.metodo.toLowerCase()];
    const ps = (op.parameters ?? []).map((p) => resolver(documento, p));
    const campos = ps.map((p) => `${p.name}${p.in === "path" ? "" : "?"}: ${tipo(p.schema ?? {})}`);
    out.push(`  ${JSON.stringify(c.id)}: ${campos.length ? `{ ${campos.join("; ")} }` : "Record<string, never>"};`);
  }
  out.push("}", "");

  out.push("/** Lo que responde cada capacidad (el cuerpo de su 200). */");
  out.push("export interface Respuestas {");
  for (const c of capacidades) {
    const op = documento.paths[c.ruta][c.metodo.toLowerCase()];
    const s = op.responses["200"].content["application/json"].schema;
    out.push(`  ${JSON.stringify(c.id)}: ${tipo(s)};`);
  }
  out.push("}", "");
  return out.join("\n");
}

/** Every file of @oiksys/cliente: {name: content}. */
export function ficherosCliente(catalogo, { unpublished = false } = {}) {
  catalogo ??= cargarCatalogo();
  if (!unpublished) {
    const f = { "capacidades.ts": generarCapacidades(catalogo) };
    for (const n of ["leer.ts", "caja.ts", "react.ts", "index.ts", "propia.ts"]) f[n] = readFileSync(path.join(FUENTE, n), "utf8");
    return f;
  }
  const simulator = cargarCatalogo(path.join(AQUI, "../simulador/capacidades-no-publicadas.openapi.json"));
  const publishedIds = new Set(catalogo.capacidades.map((cap) => cap.id));
  simulator.capacidades = simulator.capacidades.filter((cap) => !publishedIds.has(cap.id));
  const published = generarCapacidades(catalogo)
    .replace("export const CAPACIDADES = {", "const PUBLISHED = {")
    .replace("} as const;\n\nexport type IdCapacidad = keyof typeof CAPACIDADES;", `} as const;

/** Unpublished simulator capabilities are available only in explicitly enabled development. */
declare const __OIKSYS_SIM_UNPUBLISHED__: boolean;
export const CAPACIDADES = { ...PUBLISHED, ...(typeof __OIKSYS_SIM_UNPUBLISHED__ !== "undefined" && __OIKSYS_SIM_UNPUBLISHED__ ? SIMULATOR : {} as typeof SIMULATOR) } as const;
export type IdCapacidad = keyof typeof CAPACIDADES;`)
    .replace("export interface Parametros {", "export interface Parametros extends SimulatorParameters {")
    .replace("export interface Respuestas {", "export interface Respuestas extends SimulatorResponses {");
  const f = {
    "capacidades.ts": 'import { CAPACIDADES as SIMULATOR, type Parametros as SimulatorParameters, type Respuestas as SimulatorResponses } from "./simulador";\n' + published,
    "simulador.ts": generarCapacidades(simulator, { unpublished: true }),
  };
  for (const n of ["leer.ts", "caja.ts", "react.ts", "index.ts", "propia.ts"]) f[n] = readFileSync(path.join(FUENTE, n), "utf8");
  return f;
}
