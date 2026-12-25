// The simulator behaves like OikSys: a signed identity, people with their permissions and the same errors.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crearFirmante } from "../simulador/identidad.mjs";
import { arrancar } from "../simulador/servidor.mjs";
import { CLIENTES } from "../simulador/datos.mjs";
import { ORIGIN } from "../installation.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let sim;
before(async () => (sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [path.join(DEVKIT, "ejemplos", "resumen-clientes")] })));
after(() => sim.cerrar());

const get = async (ruta, persona = "ana", fallo) => {
  const cookie = [`oiksys_sim_persona=${persona}`, fallo ? `oiksys_sim_fallo=${fallo}` : ""].filter(Boolean).join("; ");
  const r = await fetch(sim.url + ruta, { headers: { cookie }, redirect: "manual" });
  const tipo = r.headers.get("content-type") ?? "";
  return { status: r.status, cuerpo: tipo.includes("json") ? await r.json() : await r.text(), cabeceras: r.headers };
};
const clientes = async (persona = "ana") => (await get("/api/anuncios/v1/clients", persona)).cuerpo.clients;

test('acción sintética: vista desactualizada y recibo repetible', async () => {
  const post = async body => {
    const response = await fetch(sim.url + '/_sim/acciones', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'oiksys_sim_persona=ana' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const stale = await post({ modo: 'vista_previa', capacidad: 'simulador.marcar', params: {}, cuerpo: { desactualizar: true } });
  const rejected = await post({ modo: 'confirmar', confirmacion: stale.body.confirmacion });
  assert.equal(rejected.status, 409); assert.equal(rejected.body.error.code, 'vista_previa_desactualizada');
  const fresh = await post({ modo: 'vista_previa', capacidad: 'simulador.marcar', params: {}, cuerpo: {} });
  const receipt = await post({ modo: 'confirmar', confirmacion: fresh.body.confirmacion });
  assert.equal(receipt.status, 200);
  assert.deepEqual(await post({ modo: 'confirmar', confirmacion: fresh.body.confirmacion }), receipt);
});


test('comment action previews synthetic targets, enforces permissions and produces a repeatable receipt', async () => {
  const post = async (body, persona = 'ana', fault = '') => {
    const response = await fetch(sim.url + '/_sim/acciones', { method: 'POST', headers: {
      'content-type': 'application/json', cookie: `oiksys_sim_persona=${persona}; oiksys_sim_fallo=${fault}`
    }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const client = CLIENTES[0], ad = client.anuncios[0];
  const body = { modo: 'vista_previa', capacidad: 'anuncios.comentar',
    params: { client_id: client.oiksys_id, ad_id: ad.id }, cuerpo: { body: 'Comentario sintético' } };
  assert.equal((await post(body, 'bruno')).status, 403);
  assert.equal((await post({ ...body, params: { ...body.params, ad_id: 'unknown' } })).status, 404);
  assert.equal((await post({ ...body, cuerpo: { body: 'x'.repeat(501) } })).status, 400);
  const preview = await post(body);
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.detalles, [{ etiqueta: 'Comentario', valor: 'Comentario sintético' }]);
  assert.equal('confirm_token' in preview.body, false);
  const request = { modo: 'confirmar', confirmacion: preview.body.confirmacion };
  assert.equal((await post(request, 'bruno')).status, 403);
  assert.equal((await post(request, 'ana', 'desactualizada')).body.error.code, 'vista_previa_desactualizada');
  const receipt = await post(request);
  assert.equal(receipt.status, 200); assert.equal(receipt.body.deshacer, true);
  assert.deepEqual(await post(request), receipt);
  assert.equal(JSON.stringify(receipt.body).includes('confirm_token'), false);
  const lost = await post(body), other = await post(body);
  const query = await post({ modo: 'consultar', confirmacion: lost.body.confirmacion });
  assert.equal(query.status, 404); assert.equal(query.body.error.code, 'no_aplicada');
  const late = await post({ modo: 'confirmar', confirmacion: lost.body.confirmacion });
  assert.equal(late.status, 409); assert.equal(late.body.error.code, 'vista_previa_desactualizada');
  assert.equal((await post({ modo: 'confirmar', confirmacion: other.body.confirmacion })).status, 200);
});

test('owner comment wire expires tokens, binds keys and closes lost attempts', async () => {
  let clock = 1_800_000_000_000;
  const server = await arrancar({ puerto: 0, silencioso: true, actionClock: () => clock });
  try {
    const persona = { id: '00000000-0000-4000-8000-00000000a001', member_type: 'team', authorization_version: 'test' };
    const client = CLIENTES[0], ad = client.anuncios[0];
    const url = `${server.url}/api/anuncios/v1/clients/${client.oiksys_id}/ads/${ad.id}/comments/accion`;
    const post = async (body, key) => {
      const headers = { 'content-type': 'application/json', 'x-oiksys-identity': server.firmante.firmar(persona, 'anuncios', { canal: 'herramienta', herramienta: '00000000-0000-4000-8000-000000000001', ...(key ? { intento: key } : {}) }) };
      if (key) headers['Idempotency-Key'] = key;
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const key = crypto.randomUUID();
    const preview = () => post({ modo: 'vista_previa', cuerpo: { body: 'Synthetic comment' } });
    const first = await preview(), second = await preview();
    assert.equal(first.status, 200); assert.notEqual(first.body.confirm_token, second.body.confirm_token);
    assert.equal(Date.parse(first.body.expira) - clock, 300000);
    const token = first.body.confirm_token;
    const apply = { modo: 'aplicar', confirm_token: token, cuerpo: { body: 'Synthetic comment' } };
    const receipt = await post(apply, key);
    assert.equal(receipt.status, 200);
    assert.deepEqual(await post(apply, key), receipt);
    assert.deepEqual(await post({ modo: 'consultar', confirm_token: token }, key), receipt);
    assert.equal((await post({ ...apply, cuerpo: { body: 'Changed' } }, key)).body.error.code, 'idempotencia_en_conflicto');
    assert.equal((await post({ ...apply, confirm_token: second.body.confirm_token }, key)).body.error.code, 'idempotencia_en_conflicto');
    const lost = (await preview()).body.confirm_token, independent = (await preview()).body.confirm_token, lostKey = crypto.randomUUID();
    assert.equal((await post({ modo: 'consultar', confirm_token: lost }, lostKey)).status, 404);
    assert.equal((await post({ ...apply, confirm_token: lost }, lostKey)).body.error.code, 'vista_previa_desactualizada');
    assert.equal((await post({ ...apply, confirm_token: independent }, crypto.randomUUID())).status, 200);
    const expired = (await preview()).body.confirm_token; clock += 300000;
    const expiry = await post({ ...apply, confirm_token: expired }, crypto.randomUUID());
    assert.equal(expiry.status, 410); assert.equal(expiry.body.error.code, 'vista_previa_caducada');
    const untrusted = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modo: 'vista_previa', cuerpo: { body: 'x' } }) });
    assert.equal(untrusted.status, 401);
    const noAttempt = server.firmante.firmar(persona, 'anuncios', { canal: 'herramienta', herramienta: '00000000-0000-4000-8000-000000000001' });
    const denied = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-oiksys-identity': noAttempt, 'Idempotency-Key': key }, body: JSON.stringify({ modo: 'consultar', confirm_token: token }) });
    assert.equal(denied.status, 403);
  } finally { await server.cerrar(); }
});

test("la identidad tiene la forma de oiksys.identity.v1 y se rechaza si no es para ese módulo o ha caducado", () => {
  let t = 1_800_000_000;
  const f = crearFirmante({ ahora: () => t });
  const jwt = f.firmar({ id: "p1", member_type: "team", authorization_version: "v" }, "anuncios");
  const [cab, claims] = jwt.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));
  assert.deepEqual([cab.alg, cab.typ], ["RS256", "oiksys.identity.v1+jwt"]);
  assert.equal(claims.iss, ORIGIN);
  assert.equal(claims.exp - claims.iat, 15);
  assert.equal(f.verificar(jwt, "anuncios").ok, true);
  assert.equal(f.verificar(jwt, "crm").motivo, "audiencia");
  const [a, b, c] = jwt.split(".");
  assert.equal(f.verificar(`${a}.${b}.${c.slice(0, -4)}AAAA`, "anuncios").motivo, "firma");
  assert.equal(crearFirmante({ ahora: () => t }).verificar(jwt, "anuncios").motivo, "cabecera", "otra clave");
  t += 15;
  assert.equal(f.verificar(jwt, "anuncios").motivo, "caducada");
});

test("cada persona ve lo suyo", async () => {
  assert.equal((await clientes("ana")).length, 4);
  assert.deepEqual((await clientes("bruno")).map((c) => c.name), ["Concesionario Ejemplo Norte (sintético)"]);
  assert.deepEqual(await clientes("carla"), []);
  assert.equal((await get("/api/anuncios/v1/clients", "invitado")).status, 403);
  assert.equal((await get("/api/anuncios/v1/clients", "nadie")).status, 401);
});

test("un cliente que no ves o sin cifras da 404, como en OikSys", async () => {
  const todos = await clientes("ana");
  const sur = todos.find((c) => c.name.includes("Sur"));
  const centro = todos.find((c) => c.mode === "shadow");
  assert.equal((await get(`/api/anuncios/v1/clients/${sur.id}/totals`, "bruno")).status, 404);
  assert.equal((await get(`/api/anuncios/v1/clients/${centro.id}/totals`)).status, 404);
  assert.equal((await get(`/api/anuncios/v1/clients/00000000-0000-4000-8000-ffffffffffff/totals`)).status, 404);
});

test("plane.encargos pide plane:leer y el ID de OikSys", async () => {
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  assert.equal((await get(`/api/anuncios/v1/clients/${norte.oiksys_id}/encargos`)).status, 200);
  assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/encargos`)).status, 404, "con el UUID no");
  const bruno = await get(`/api/anuncios/v1/clients/${norte.oiksys_id}/encargos`, "bruno");
  assert.deepEqual([bruno.status, bruno.cuerpo], [403, { error: { code: "forbidden" } }]);
});

test("plane.encargo: detalle sintético, permisos y ausencia", async () => {
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${norte.oiksys_id}/encargos`;
  const lista = await get(base);
  const ruta = `${base}/${lista.cuerpo.results[0].id}`;
  const detalle = await get(ruta);
  assert.equal(detalle.status, 200);
  assert.equal(detalle.cuerpo.schema_version, "oiksys-ads.encargo.v1");
  assert.deepEqual(detalle.cuerpo.work_item, { ...lista.cuerpo.results[0], state: null });
  assert.deepEqual(detalle.cuerpo.ads, []);
  assert.equal((await get(ruta, "bruno")).status, 403);
  assert.equal((await get(ruta, "invitado")).status, 403);
  assert.equal((await get(ruta, "nadie")).status, 401);
  assert.equal((await get(`${base}/00000000-0000-4000-8000-ffffffffffff`)).status, 404);
  assert.equal((await get(`${ruta}?x=1`)).status, 400);
  assert.equal((await get(ruta, "ana", "identidad")).status, 503);
});

test("parámetros: desconocidos, repetidos o mal formados dan 400", async () => {
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${norte.id}/totals`;
  for (const q of ["?x=1", "?period=last_7_days&period=month", "?period=semana", "?from=2026-10-01&to=2026-10-02", "?period=custom&from=2026-10-05&to=2026-10-01"])
    assert.equal((await get(base + q)).status, 400, q);
  assert.equal((await get(`${base}?period=custom&from=2026-10-01&to=2026-10-07`)).status, 200);
});

test("el muro pagina con un cursor ligado a los filtros", async () => {
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${norte.id}/ads`;
  const p1 = (await get(`${base}?limit=2`)).cuerpo;
  assert.equal(p1.results.length, 2);
  assert.ok(p1.next_cursor);
  const p2 = (await get(`${base}?limit=2&cursor=${p1.next_cursor}`)).cuerpo;
  assert.notEqual(p2.results[0].id, p1.results[0].id);
  assert.equal((await get(`${base}?limit=2&order=name&cursor=${p1.next_cursor}`)).status, 409);
  assert.equal((await get(`${base}?cursor=xx`)).status, 400);
});

test("las caídas se simulan y nunca salen como cero", async () => {
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  assert.deepEqual((await get("/api/anuncios/v1/clients", "ana", "identidad")).cuerpo, { error: { code: "identity_unavailable" } });
  assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/crm`, "ana", "crm")).status, 503);
  assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/totals`, "ana", "crm")).status, 200);
});

test("solo lectura y solo lo del catálogo", async () => {
  const r = await fetch(`${sim.url}/api/anuncios/v1/clients`, { method: "POST", headers: { cookie: "oiksys_sim_persona=ana" } });
  assert.equal(r.status, 405);
  const norte = (await clientes()).find((c) => c.name.includes("Norte"));
  assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/comments`)).status, 404);
  assert.equal((await get("/api/crm/v1/clients")).status, 404);
  assert.equal((await get("/internal/identity/v1/me")).status, 404);
});

test("una herramienta se sirve en /m/<nombre>/ con la CSP del shell y connect-src limitado a sus capacidades", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-csp-"));
  cpSync(path.join(DEVKIT, "ejemplos", "resumen-clientes", "oiksys-modulo.json"), path.join(dir, "oiksys-modulo.json"));
  mkdirSync(path.join(dir, "dist"));
  writeFileSync(path.join(dir, "dist", "index.html"), "<!doctype html><head><title>x</title></head>");
  const otro = await arrancar({ puerto: 0, silencioso: true, herramientas: [dir] });
  try {
    const r = await fetch(`${otro.url}/m/resumen-clientes/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<script type="module" src="\/_shell\/v1\/shell\.js"><\/script><\/head>/, "the build comes without the bar, and the simulator puts it");
    const csp = r.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self'; style-src 'self'/);
    assert.match(csp, /connect-src [^;]*\/api\/bff\/v1\/clientes;/, "la lista, exacta");
    assert.doesNotMatch(csp, /'unsafe/);
    assert.equal((await fetch(`${otro.url}/m/resumen-clientes`, { redirect: "manual" })).status, 302);
    assert.equal((await fetch(`${otro.url}/m/resumen-clientes/..%2F..%2Foiksys-modulo.json`)).status, 404);
    assert.equal((await fetch(`${otro.url}/m/otra/`)).status, 404);
  } finally {
    await otro.cerrar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test("bff.clientes filtra por persona y comunica fallos", async () => {
  const ruta = "/api/bff/v1/clientes";
  for (const [persona, cantidad] of [["ana", 4], ["bruno", 1], ["carla", 0]]) {
    const r = await get(ruta, persona);
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.clients.length, cantidad);
    for (const cliente of r.cuerpo.clients) assert.match(cliente.id, /^cl_[0-9a-hjkmnp-tv-z]{26}$/);
  }
  assert.equal((await get(ruta, "nadie")).status, 401);
  assert.equal((await get(ruta, "invitado")).status, 403);
  assert.equal((await get(ruta, "ana", "identidad")).status, 503);
  assert.equal((await get(`${ruta}?x=1`)).status, 400);
});


test("bff.my-permissions: only the caller's own grants, no person data, same ids as bff.clientes", async () => {
  const ruta = "/api/bff/v1/my-permissions";
  const alcance = (cuerpo, app, accion) => cuerpo.apps.find((a) => a.id === app).actions[accion];
  const ana = await get(ruta, "ana"), bruno = await get(ruta, "bruno"), carla = await get(ruta, "carla");
  for (const r of [ana, bruno, carla]) {
    assert.equal(r.status, 200);
    assert.equal(r.cuerpo.schema_version, "oiksys.bff-my-permissions.v1");
    assert.deepEqual(r.cuerpo.apps.map((a) => a.id), ["plane", "anuncios", "crm", "tableros", "mcp", "reception", "clientes"]);
    assert.doesNotMatch(JSON.stringify(r.cuerpo), /00000000-0000-4000|prueba|alias|rol/i);
  }
  const deAna = (await get("/api/bff/v1/clientes", "ana")).cuerpo.clients.map((c) => c.id).sort();
  assert.deepEqual(alcance(ana.cuerpo, "anuncios", "leer"), { all: true, clients: deAna });
  assert.deepEqual(alcance(bruno.cuerpo, "anuncios", "leer"), { all: false, clients: (await get("/api/bff/v1/clientes", "bruno")).cuerpo.clients.map((c) => c.id) });
  assert.deepEqual(alcance(bruno.cuerpo, "plane", "leer"), { all: false, clients: [] });
  assert.deepEqual(alcance(carla.cuerpo, "mcp", "leer"), { all: false, clients: [] });
  assert.equal((await get(ruta, "nadie")).status, 401);
  assert.equal((await get(ruta, "invitado")).status, 403);
  assert.equal((await get(ruta, "ana", "identidad")).status, 503);
  assert.equal((await get(`${ruta}?persona=bruno`)).status, 400);
});

test("bff.my-tools: the tools the caller can use, with no person data", async () => {
  const ruta = "/api/bff/v1/my-tools";
  const r = await get(ruta, "carla");
  assert.equal(r.status, 200);
  assert.equal(r.cuerpo.schema_version, "oiksys.bff-my-tools.v1");
  assert.deepEqual(r.cuerpo.tools.map((t) => t.path), ["/m/resumen-clientes/"]);
  for (const t of r.cuerpo.tools) assert.deepEqual(Object.keys(t), ["name", "title", "description", "path"]);
  assert.doesNotMatch(JSON.stringify(r.cuerpo), /@|correo|dueno/);
  assert.equal((await get(ruta, "nadie")).status, 401);
  assert.equal((await get(ruta, "invitado")).status, 403);
  assert.equal((await get(ruta, "ana", "identidad")).status, 503);
  assert.equal((await get(`${ruta}?x=1`)).status, 400);
});


test("bff.my-pieces: simulated Plane connection and pieces belong to each person before catalogue repin", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "pieces-catalogue-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const route = "/api/bff/v1/my-pieces", catalogue = path.join(directory, "catalogue.json");
  writeFileSync(catalogue, JSON.stringify({ paths: { [route]: { get: { "x-oiksys-capacidad": { id: "bff.my-pieces", version: "1" } } } } }));
  const service = await arrancar({ puerto: 0, silencioso: true, rutaCatalogo: catalogue });
  t.after(() => service.cerrar());
  const read = async alias => {
    const response = await fetch(service.url + route, { headers: { cookie: `oiksys_sim_persona=${alias}` } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const [ana, bruno, carla] = await Promise.all([read("ana"), read("bruno"), read("carla")]);
  assert.equal(ana.vinculado, true); assert.equal(ana.pending.length, 1);
  assert.equal(bruno.vinculado, false); assert.deepEqual(bruno.pending, []); assert.deepEqual(bruno.to_review, []);
  assert.equal(carla.vinculado, true); assert.deepEqual(carla.pending, []); assert.deepEqual(carla.to_review, []);
  assert.doesNotMatch(JSON.stringify([bruno, carla]), /DEMO-1/);
});

test('the directory alone opens the client reference but leaves application data closed', async () => {
  const { cuerpo } = await get('/api/bff/v1/my-clients', 'ines');
  const client = CLIENTES.find(c => c.alias === 'sur');
  assert.deepEqual(cuerpo.clients, [{ id: client.oiksys_id, name: client.name, plane_project_id: null, directory_only: true }]);
  const { apps } = (await get('/api/bff/v1/my-permissions', 'ines')).cuerpo;
  assert.deepEqual(apps.find(a => a.id === 'clientes').actions, {
    leer: { all: false, clients: [client.oiksys_id] },
    editar: { all: false, clients: [] },
    borrar: { all: false, clients: [] }
  });
  assert.deepEqual((await get('/api/bff/v1/clientes', 'ines')).cuerpo.clients, []);
});

test('bff.my-clients: synthetic client visibility follows the viewer', async () => {
  const ana = await get('/api/bff/v1/my-clients', 'ana');
  const bruno = await get('/api/bff/v1/my-clients', 'bruno');
  const carla = await get('/api/bff/v1/my-clients', 'carla');
  assert.equal(ana.status, 200); assert.ok(ana.cuerpo.clients.length > bruno.cuerpo.clients.length);
  assert.equal(bruno.cuerpo.plane_membership_known, false);
  assert.equal(bruno.cuerpo.clients.length, 1);
  assert.match(bruno.cuerpo.clients[0].name, /Norte/);
  assert.equal(bruno.cuerpo.clients[0].plane_project_id, null);
  assert.equal(ana.cuerpo.plane_membership_known, true);
  assert.ok(ana.cuerpo.clients.some(c => c.plane_project_id !== null));
  assert.deepEqual(carla.cuerpo.clients, []);
  assert.equal((await get('/api/bff/v1/my-clients', 'invitado')).status, 403);
});


test("ads and CRM reads provide figures, empty data and denied or failed reads", async () => {
  const visible = (await get("/api/bff/v1/clientes")).cuerpo.clients;
  const norte = visible.find(c => c.name.includes("Norte"));
  const results = await Promise.all(visible.map(async c => ({
    ads: await get(`/api/anuncios/v1/clients/${c.id}/totals`),
    crm: await get(`/api/anuncios/v1/clients/${c.id}/crm`),
  })));
  assert.ok(results.some(r => r.ads.status === 200 && r.ads.cuerpo.groups.length));
  assert.ok(results.some(r => r.crm.status === 200 && r.crm.cuerpo.sources.length));
  const levante = (await clientes()).find(c => c.name.includes("Levante"));
  assert.deepEqual((await get(`/api/anuncios/v1/clients/${levante.id}/totals`)).cuerpo.groups, []);
  assert.deepEqual((await get(`/api/anuncios/v1/clients/${levante.id}/crm`)).cuerpo.sources, []);
  for (const read of ["totals", "crm"]) {
    assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/${read}`, "carla")).status, 404);
    assert.equal((await get(`/api/anuncios/v1/clients/${norte.id}/${read}`, "ana", "identidad")).status, 503);
  }
});
