// The catalogue is well formed and the simulator serves each capability with the shape and contract it says.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue, validateCatalogue } from "../catalogue/catalogue.mjs";
import { generateCapabilities } from "../client/generate.mjs";
import es from "../bin/es.mjs";
import { start } from "../simulator/server.mjs";
import { validate } from "./schema.mjs";

const catalogue = loadCatalogue();
let sim;
before(async () => (sim = await start({ port: 0, silent: true })));
after(() => sim.close());

const get = async (route, person = "ana") => {
  const r = await fetch(sim.url + route, { headers: { cookie: `oiksys_sim_persona=${person}` } });
  return { status: r.status, body: await r.json(), headers: r.headers };
};

test("the catalogue follows oiksys-capacidades.v1", () => {
  assert.deepEqual(validateCatalogue(catalogue), []);
  assert.ok(catalogue.capabilities.some((c) => c.id === "bff.clientes"));
  const comment = catalogue.capabilities.find((c) => c.id === "anuncios.comentar");
  assert.equal(comment?.tipo, "accion");
  assert.equal(comment.accion.efecto_externo, null);
  for (const c of catalogue.capabilities) {
    assert.match(c.ruta, /^\/api\//);
    assert.doesNotMatch(c.ruta, /internal|8081/);
    assert.equal(c.datos_personales, ["bff.my-name", "bff.my-team"].includes(c.id), c.id);
  }
});

test('unpublished action requires every broker protection and never enters the team catalogue', () => {
  const location = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../simulator/unpublished-capabilities.openapi.json');
  const synthetic = loadCatalogue(location), action = synthetic.capabilities.find(c => c.id === 'simulador.marcar');
  assert.ok(action); assert.equal(catalogue.capabilities.some(c => c.id === action.id), false);
  assert.deepEqual(validateCatalogue({ ...synthetic, capabilities: [action] }), []);
  for (const invalid of [{ vista_previa: false }, { confirmacion: null }, { idempotencia: null }, { auditoria: '' }]) {
    const broken = { ...action, accion: { ...action.accion, ...invalid } };
    assert.ok(validateCatalogue({ ...synthetic, capabilities: [broken] }).length);
  }
});

test("the simulator serves each capability with its contract and the shape of the catalogue", async () => {
  const { body: list } = await get("/api/anuncios/v1/clients");
  const north = list.clients.find((c) => c.name.includes("Norte"));
  const workItem = (await get(`/api/anuncios/v1/clients/${north.oiksys_id}/encargos`)).body.results[0];
  for (const c of catalogue.capabilities.filter((cap) => cap.tipo !== "accion")) {
    const route = c.ruta.replace("{client_id}", north.oiksys_id).replace("{work_item_id}", workItem.id);
    const { status, body, headers } = await get(route);
    assert.equal(status, 200, `${c.id}: ${JSON.stringify(body)}`);
    assert.equal(body.schema ?? body.schema_version, c.contrato, `${c.id}: contract`);
    assert.equal(headers.get("cache-control"), "private, no-store");
    const schema = catalogue.document.paths[c.ruta].get.responses["200"].content["application/json"].schema;
    assert.deepEqual(validate(body, schema, catalogue.document), [], `${c.id}: shape`);
  }
});

test("the data is synthetic", async () => {
  const { body } = await get("/api/anuncios/v1/clients");
  for (const c of body.clients) assert.match(c.name, /\(sintético\)$/);
  const north = body.clients.find((c) => c.name.includes("Norte"));
  const { body: totals } = await get(`/api/anuncios/v1/clients/${north.id}/totals`);
  assert.equal(totals.groups[0].data_origin, "synthetic");
});

test("the types of @oiksys/client come from the catalogue", () => {
  const ts = generateCapabilities(catalogue);
  for (const c of catalogue.capabilities) assert.ok(ts.includes(JSON.stringify(c.id)), c.id);
  assert.match(ts, /export interface CapabilityAnswers/);
  assert.doesNotMatch(ts, /export type Error =/, "the global Error is not overwritten");
});

test("`devkit catalogo` has a line in Spanish for each capability", () => {
  assert.deepEqual(Object.keys(es.capabilities).sort(), catalogue.capabilities.map((c) => c.id).sort());
});

test("self-reads (acceso: propio) carry no permission; persona still needs one", () => {
  const selfReads = catalogue.capabilities.filter((c) => c.acceso === "propio").map((c) => c.id).sort();
  assert.deepEqual(selfReads, ["bff.my-clients", "bff.my-name", "bff.my-permissions", "bff.my-pieces", "bff.my-team", "bff.my-tools"]);
  const withChange = (id, change) => ({ ...catalogue, capabilities: catalogue.capabilities.map((c) => (c.id === id ? { ...c, ...change } : c)) });
  for (const change of [{ permisos: ["anuncios:leer"] }, { por_cliente: true }, { datos_personales: "yes" }, { datos_personales: true }])
    assert.equal(validateCatalogue(withChange("bff.my-tools", change)).length, 1, JSON.stringify(change));
  assert.match(validateCatalogue(withChange("bff.my-tools", { acceso: "persona" }))[0], /app:action/);
  assert.match(validateCatalogue(withChange("bff.clientes", { permisos: [] }))[0], /app:action/);
  assert.deepEqual(validateCatalogue(withChange("bff.clientes", { permisos: ["clientes:leer"] })), []);
  for (const action of ["editar", "borrar"])
    assert.match(validateCatalogue(withChange("bff.clientes", { permisos: [`clientes:${action}`] }))[0], /app:action/);
});
