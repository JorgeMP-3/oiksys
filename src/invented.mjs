// The two invented people that whoever administers tries a tool as before publishing it (oiksys-handed-in.v1, «As an invented
// person»). Their clients and figures are those of the kit (devkit/simulator/), also in a company with real ones. Their page is
// given no address of a real read: each one is asked here, and what has no invented answer is an error. Nothing here
// receives the database, the session or a way out.
import { ApiError, HANDLERS as ADS } from "../devkit/simulator/ads.mjs";
import { BUILT_INS } from "../devkit/modules/catalogue.mjs";
import { HANDLERS as OWN, shownApps } from "../devkit/simulator/own.mjs";
import T from "../public/_frame/v1/es-handed-in.js";

const ANSWERS = { ...ADS, ...OWN }, BASE = "/api/bff/v1/handed-in";
const ROUTE = /^\/api\/bff\/v1\/handed-in\/([0-9a-f]{64})\/([a-z]+)\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/;
const reads = (app, clients) => [app, { leer: clients }];
const person = (alias, clients, n) => ({ alias, id: `00000000-0000-4000-8000-00000000b00${n}`, clients, name: T.invented[alias], role: null, has_piece: clients.includes("norte"),
  permissions: Object.fromEntries(["clientes", "anuncios", "crm", "plane"].map((app) => reads(app, clients))) });
/** With no client in common: what one sees, the other does not. */
export const PEOPLE = [person("vera", ["norte", "levante"], 1), person("leo", ["sur"], 2)];

export const inventedPerson = (alias) => PEOPLE.find((one) => one.alias === alias) ?? null;
/** `{ digest, person, capability }` of the address of an invented read, or null. */
export const inventedRoute = (path) => { const [, digest, alias, capability] = ROUTE.exec(path) ?? []; return digest ? { digest, person: inventedPerson(alias), capability } : null; };

/** The box of a trial, with the addresses of its invented reads instead of the real ones. What goes in the path of a real one goes in the query. */
export const inventedBox = (own, catalogue, digest, { alias }, base = BASE) => ({ v: own.v, id: own.id, nombre: own.nombre, version: own.version, acceso: own.acceso,
  capacidades: Object.fromEntries(Object.entries(own.capacidades).map(([id, { version }]) => {
    const { query, pathParams } = catalogue.get(`${id}@${version}`);
    return [id, { version, ruta: `${base}/${digest}/${alias}/${id}`, query: [...query, ...pathParams], patrones: {} }];
  })) });
/** What a tool declares and has no invented answer, for the page to say it. */
export const unanswered = (manifest) => manifest.capacidades.map((one) => one.id).filter((id) => !Object.hasOwn(ANSWERS, id));

/** The answer to a read of one of them, `{ status, body }`. */
export function inventedAnswer({ manifest, catalogue, person, capability, search, now }) {
  const fail = (status, code) => ({ status, body: { error: { code } } });
  const declared = manifest.capacidades.find((one) => one.id === capability), known = declared && catalogue.get(`${declared.id}@${declared.version}`);
  if (!person || !known || known.tipo === "accion") return fail(404, "not_found");
  if (!Object.hasOwn(ANSWERS, capability)) return fail(503, "no_invented_answer");
  const rest = new URLSearchParams(search), args = [];
  for (const name of known.pathParams) {
    const values = rest.getAll(name), pattern = known.patrones[name];
    if (values.length !== 1 || !values[0] || (pattern && !new RegExp(pattern, "u").test(values[0]))) return fail(400, "invalid_request");
    args.push(values[0]); rest.delete(name);
  }
  try { return { status: 200, body: ANSWERS[capability]({ person, search: rest, args, now, people: PEOPLE, tools: [manifest], apps: shownApps(BUILT_INS) }) }; }
  catch (error) { if (error instanceof ApiError) return fail(error.status, error.code); throw error; }
}
