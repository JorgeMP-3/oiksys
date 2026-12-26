// Writes `capabilities.ts` of @oiksys/client from the catalogue: the path and parameters of each capability and the
// types of its answers. A tool gets autocompletion, and the compiler warns if it uses a field that does not exist.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "../catalogue/catalogue.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.join(HERE, "source");
const SOURCE_FILES = ["read.ts", "box.ts", "react.ts", "index.ts", "own.ts", "es.ts"];

const nameOf = (ref) => ref.split("/").pop();

/** From JSON Schema (what the catalogue uses) to a TypeScript type. */
function typeOf(s, indent = "") {
  if (s.$ref) return nameOf(s.$ref);
  if ("const" in s) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  const types = Array.isArray(s.type) ? s.type : [s.type ?? "object"];
  const parts = types.map((t) => {
    switch (t) {
      case "string": return "string";
      case "integer": case "number": return "number";
      case "boolean": return "boolean";
      case "null": return "null";
      case "array": return `${wrap(typeOf(s.items ?? {}, indent))}[]`;
      case "object": return objectType(s, indent);
      default: return "unknown";
    }
  });
  return parts.join(" | ");
}
const wrap = (t) => (/[|&]/.test(t) ? `(${t})` : t);

function objectType(s, indent) {
  const props = Object.entries(s.properties ?? {});
  if (!props.length && s.additionalProperties) return `Record<string, ${typeOf(s.additionalProperties, indent)}>`;
  if (!props.length) return "Record<string, unknown>";
  const req = new Set(s.required ?? []);
  const inside = indent + "  ";
  const lines = props.map(([k, v]) => {
    const doc = v.description ? `${inside}/** ${v.description} */\n` : "";
    return `${doc}${inside}${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : JSON.stringify(k)}${req.has(k) ? "" : "?"}: ${typeOf(v, inside)};`;
  });
  return `{\n${lines.join("\n")}\n${indent}}`;
}

function resolve(document, node) {
  return node.$ref ? node.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], document) : node;
}

/** The content of capabilities.ts. */
export function generateCapabilities(catalogue = loadCatalogue(), { unpublished = false } = {}) {
  const { document, capabilities } = catalogue;
  const out = [
    "// @oiksys/client, written by the kit from the catalogue of capabilities (catalogue/capabilities.openapi.json).",
    `// Catalogue ${document.info.version}. Do not edit it: ./devkit preparar writes it again.`,
    "",
  ];
  for (const [name, s] of Object.entries(document.components.schemas)) {
    if (s.description) out.push(`/** ${s.description} */`);
    out.push(`export type ${name} = ${typeOf(s)};`, "");
  }
  out.push("/** Each capability: its path in OikSys, its query parameters and the permissions it asks for. */");
  out.push("export const CAPABILITIES = {");
  for (const c of capabilities) {
    const query = c.parametros.filter((p) => p.en === "query").map((p) => p.nombre);
    out.push(
      `  ${JSON.stringify(c.id)}: { version: ${JSON.stringify(c.version)}, path: ${JSON.stringify(c.ruta)}, ` +
        `query: ${JSON.stringify(query)}, permissions: ${JSON.stringify(c.permisos)}, contract: ${JSON.stringify(c.contrato)}, kind: ${JSON.stringify(c.tipo === "accion" ? "action" : "read")}, published: ${!unpublished} },`,
    );
  }
  out.push("} as const;", "", "export type CapabilityId = keyof typeof CAPABILITIES;", "");

  out.push("/** The parameters of each capability: the ones in the path are required, the query ones optional. */");
  out.push("export interface CapabilityParams {");
  for (const c of capabilities) {
    const op = document.paths[c.ruta][c.metodo.toLowerCase()];
    const ps = (op.parameters ?? []).map((p) => resolve(document, p));
    const fields = ps.map((p) => `${p.name}${p.in === "path" ? "" : "?"}: ${typeOf(p.schema ?? {})}`);
    out.push(`  ${JSON.stringify(c.id)}: ${fields.length ? `{ ${fields.join("; ")} }` : "Record<string, never>"};`);
  }
  out.push("}", "");

  out.push("/** What each capability answers (the body of its 200). */");
  out.push("export interface CapabilityAnswers {");
  for (const c of capabilities) {
    const op = document.paths[c.ruta][c.metodo.toLowerCase()];
    const s = op.responses["200"].content["application/json"].schema;
    out.push(`  ${JSON.stringify(c.id)}: ${typeOf(s)};`);
  }
  out.push("}", "");
  return out.join("\n");
}

/** Every file of @oiksys/client: {name: content}. */
export function clientFiles(catalogue, { unpublished = false } = {}) {
  catalogue ??= loadCatalogue();
  if (!unpublished) {
    const f = { "capabilities.ts": generateCapabilities(catalogue) };
    for (const n of SOURCE_FILES) f[n] = readFileSync(path.join(SOURCE, n), "utf8");
    return f;
  }
  const simulator = loadCatalogue(path.join(HERE, "../simulator/unpublished-capabilities.openapi.json"));
  const publishedIds = new Set(catalogue.capabilities.map((cap) => cap.id));
  simulator.capabilities = simulator.capabilities.filter((cap) => !publishedIds.has(cap.id));
  const published = generateCapabilities(catalogue)
    .replace("export const CAPABILITIES = {", "const PUBLISHED = {")
    .replace("} as const;\n\nexport type CapabilityId = keyof typeof CAPABILITIES;", `} as const;

/** Unpublished simulator capabilities are available only in explicitly enabled development. */
declare const __OIKSYS_SIM_UNPUBLISHED__: boolean;
export const CAPABILITIES = { ...PUBLISHED, ...(typeof __OIKSYS_SIM_UNPUBLISHED__ !== "undefined" && __OIKSYS_SIM_UNPUBLISHED__ ? SIMULATOR : {} as typeof SIMULATOR) } as const;
export type CapabilityId = keyof typeof CAPABILITIES;`)
    .replace("export interface CapabilityParams {", "export interface CapabilityParams extends SimulatorParameters {")
    .replace("export interface CapabilityAnswers {", "export interface CapabilityAnswers extends SimulatorResponses {");
  const f = {
    "capabilities.ts": 'import { CAPABILITIES as SIMULATOR, type CapabilityParams as SimulatorParameters, type CapabilityAnswers as SimulatorResponses } from "./simulator";\n' + published,
    "simulator.ts": generateCapabilities(simulator, { unpublished: true }),
  };
  for (const n of SOURCE_FILES) f[n] = readFileSync(path.join(SOURCE, n), "utf8");
  return f;
}
