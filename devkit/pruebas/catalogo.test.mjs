// The catalogue is well formed and the simulator serves each capability with the shape and contract it says.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { cargarCatalogo, validarCatalogo } from "../catalogo/catalogo.mjs";
import { generarCapacidades } from "../cliente/generar.mjs";
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrancar } from "../simulador/servidor.mjs";
import { validar } from "./esquema.mjs";

const catalogo = cargarCatalogo();
let sim;
before(async () => (sim = await arrancar({ puerto: 0, silencioso: true })));
after(() => sim.cerrar());

const get = async (ruta, persona = "ana") => {
  const r = await fetch(sim.url + ruta, { headers: { cookie: `oiksys_sim_persona=${persona}` } });
  return { status: r.status, cuerpo: await r.json(), cabeceras: r.headers };
};

test("el catálogo cumple oiksys-capacidades.v1", () => {
  assert.deepEqual(validarCatalogo(catalogo), []);
  assert.ok(catalogo.capacidades.some((c) => c.id === "bff.clientes"));
  const comment = catalogo.capacidades.find((c) => c.id === "anuncios.comentar");
  assert.equal(comment?.tipo, "accion");
  assert.equal(comment.accion.efecto_externo, null);
  for (const c of catalogo.capacidades) {
    assert.match(c.ruta, /^\/api\//);
    assert.doesNotMatch(c.ruta, /internal|8081/);
    assert.equal(c.datos_personales, false);
  }
});

test('unpublished action requires every broker protection and never enters the team catalogue', () => {
  const location = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../simulador/capacidades-no-publicadas.openapi.json');
  const synthetic = cargarCatalogo(location), action = synthetic.capacidades.find(c => c.id === 'simulador.marcar');
  assert.ok(action); assert.equal(catalogo.capacidades.some(c => c.id === action.id), false);
  assert.deepEqual(validarCatalogo({ ...synthetic, capacidades: [action] }), []);
  for (const invalid of [{ vista_previa: false }, { confirmacion: null }, { idempotencia: null }, { auditoria: '' }]) {
    const broken = { ...action, accion: { ...action.accion, ...invalid } };
    assert.ok(validarCatalogo({ ...synthetic, capacidades: [broken] }).length);
  }
});

test("el simulador sirve cada capacidad con su contrato y la forma del catálogo", async () => {
  const { cuerpo: lista } = await get("/api/anuncios/v1/clients");
  const norte = lista.clients.find((c) => c.name.includes("Norte"));
  const encargo = (await get(`/api/anuncios/v1/clients/${norte.oiksys_id}/encargos`)).cuerpo.results[0];
  for (const c of catalogo.capacidades.filter((cap) => cap.tipo !== "accion")) {
    const ruta = c.ruta.replace("{client_id}", norte.oiksys_id).replace("{work_item_id}", encargo.id);
    const { status, cuerpo, cabeceras } = await get(ruta);
    assert.equal(status, 200, `${c.id}: ${JSON.stringify(cuerpo)}`);
    assert.equal(cuerpo.schema ?? cuerpo.schema_version, c.contrato, `${c.id}: contrato`);
    assert.equal(cabeceras.get("cache-control"), "private, no-store");
    const esquema = catalogo.documento.paths[c.ruta].get.responses["200"].content["application/json"].schema;
    assert.deepEqual(validar(cuerpo, esquema, catalogo.documento), [], `${c.id}: forma`);
  }
});

test("los datos son sintéticos", async () => {
  const { cuerpo } = await get("/api/anuncios/v1/clients");
  for (const c of cuerpo.clients) assert.match(c.name, /\(sintético\)$/);
  const norte = cuerpo.clients.find((c) => c.name.includes("Norte"));
  const { cuerpo: tot } = await get(`/api/anuncios/v1/clients/${norte.id}/totals`);
  assert.equal(tot.groups[0].data_origin, "synthetic");
});

test("los tipos de @oiksys/cliente salen del catálogo", () => {
  const ts = generarCapacidades(catalogo);
  for (const c of catalogo.capacidades) assert.ok(ts.includes(JSON.stringify(c.id)), c.id);
  assert.match(ts, /export interface Respuestas/);
  assert.doesNotMatch(ts, /export type Error =/, "no se pisa el Error global");
});


test("self-reads (acceso: propio) carry no permission; persona still needs one", () => {
  const propias = catalogo.capacidades.filter((c) => c.acceso === "propio").map((c) => c.id).sort();
  assert.deepEqual(propias, ["bff.my-clients", "bff.my-permissions", "bff.my-pieces", "bff.my-tools"]);
  const con = (id, cambio) => ({ ...catalogo, capacidades: catalogo.capacidades.map((c) => (c.id === id ? { ...c, ...cambio } : c)) });
  for (const cambio of [{ permisos: ["anuncios:leer"] }, { por_cliente: true }, { datos_personales: true }])
    assert.equal(validarCatalogo(con("bff.my-tools", cambio)).length, 1, JSON.stringify(cambio));
  assert.match(validarCatalogo(con("bff.my-tools", { acceso: "persona" }))[0], /app:acción/);
  assert.match(validarCatalogo(con("bff.clientes", { permisos: [] }))[0], /app:acción/);
  assert.deepEqual(validarCatalogo(con("bff.clientes", { permisos: ["clientes:leer"] })), []);
  for (const action of ["editar", "borrar"])
    assert.match(validarCatalogo(con("bff.clientes", { permisos: [`clientes:${action}`] }))[0], /app:acción/);
});
