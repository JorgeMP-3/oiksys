// The simulator behaves like OikSys: a signed identity, people with their permissions and the same errors.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSigner } from "../simulator/identity.mjs";
import { start } from "../simulator/server.mjs";
import { CLIENTS } from "../simulator/data.mjs";
import { ORIGIN } from "../installation.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let sim;
before(async () => (sim = await start({ port: 0, silent: true, tools: [path.join(DEVKIT, "examples", "client-summary")] })));
after(() => sim.close());

const get = async (route, person = "ana", fault) => {
  const cookie = [`oiksys_sim_persona=${person}`, fault ? `oiksys_sim_fallo=${fault}` : ""].filter(Boolean).join("; ");
  const r = await fetch(sim.url + route, { headers: { cookie }, redirect: "manual" });
  const contentType = r.headers.get("content-type") ?? "";
  return { status: r.status, body: contentType.includes("json") ? await r.json() : await r.text(), headers: r.headers };
};
const clientsOf = async (person = "ana") => (await get("/api/anuncios/v1/clients", person)).body.clients;

test('synthetic action: stale preview and repeatable receipt', async () => {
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
  const post = async (body, person = 'ana', fault = '') => {
    const response = await fetch(sim.url + '/_sim/acciones', { method: 'POST', headers: {
      'content-type': 'application/json', cookie: `oiksys_sim_persona=${person}; oiksys_sim_fallo=${fault}`
    }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const client = CLIENTS[0], ad = client.ads[0];
  const body = { modo: 'vista_previa', capacidad: 'anuncios.comentar',
    params: { client_id: client.oiksys_id, ad_id: ad.id }, cuerpo: { body: 'Synthetic comment' } };
  assert.equal((await post(body, 'bruno')).status, 403);
  assert.equal((await post({ ...body, params: { ...body.params, ad_id: 'unknown' } })).status, 404);
  assert.equal((await post({ ...body, cuerpo: { body: 'x'.repeat(501) } })).status, 400);
  const preview = await post(body);
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.detalles, [{ etiqueta: 'Comentario', valor: 'Synthetic comment' }]);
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
  const server = await start({ port: 0, silent: true, actionClock: () => clock });
  try {
    const person = { id: '00000000-0000-4000-8000-00000000a001', member_type: 'team', authorization_version: 'test' };
    const client = CLIENTS[0], ad = client.ads[0];
    const url = `${server.url}/api/anuncios/v1/clients/${client.oiksys_id}/ads/${ad.id}/comments/accion`;
    const post = async (body, key) => {
      const headers = { 'content-type': 'application/json', 'x-oiksys-identity': server.signer.sign(person, 'anuncios', { canal: 'herramienta', herramienta: '00000000-0000-4000-8000-000000000001', ...(key ? { intento: key } : {}) }) };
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
    const noAttempt = server.signer.sign(person, 'anuncios', { canal: 'herramienta', herramienta: '00000000-0000-4000-8000-000000000001' });
    const denied = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-oiksys-identity': noAttempt, 'Idempotency-Key': key }, body: JSON.stringify({ modo: 'consultar', confirm_token: token }) });
    assert.equal(denied.status, 403);
  } finally { await server.close(); }
});

test("the identity has the shape of oiksys.identity.v1 and is refused for another module or when it has expired", () => {
  let t = 1_800_000_000;
  const f = createSigner({ now: () => t });
  const jwt = f.sign({ id: "p1", member_type: "team", authorization_version: "v" }, "anuncios");
  const [header, claims] = jwt.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));
  assert.deepEqual([header.alg, header.typ], ["RS256", "oiksys.identity.v1+jwt"]);
  assert.equal(claims.iss, ORIGIN);
  assert.equal(claims.exp - claims.iat, 15);
  assert.equal(f.verify(jwt, "anuncios").ok, true);
  assert.equal(f.verify(jwt, "crm").reason, "audience");
  const [a, b, c] = jwt.split(".");
  assert.equal(f.verify(`${a}.${b}.${c.slice(0, -4)}AAAA`, "anuncios").reason, "signature");
  assert.equal(createSigner({ now: () => t }).verify(jwt, "anuncios").reason, "header", "another key");
  t += 15;
  assert.equal(f.verify(jwt, "anuncios").reason, "expired");
});

test("each person sees what is theirs", async () => {
  assert.equal((await clientsOf("ana")).length, 4);
  assert.deepEqual((await clientsOf("bruno")).map((c) => c.name), ["Óptica Nortelia (sintético)"]);
  assert.deepEqual(await clientsOf("carla"), []);
  assert.equal((await get("/api/anuncios/v1/clients", "invitado")).status, 403);
  assert.equal((await get("/api/anuncios/v1/clients", "nobody")).status, 401);
});

test("a client you do not see or without figures gives 404, as in OikSys", async () => {
  const all = await clientsOf("ana");
  const south = all.find((c) => c.name.includes("Sur"));
  const centre = all.find((c) => c.mode === "shadow");
  assert.equal((await get(`/api/anuncios/v1/clients/${south.id}/totals`, "bruno")).status, 404);
  assert.equal((await get(`/api/anuncios/v1/clients/${centre.id}/totals`)).status, 404);
  assert.equal((await get(`/api/anuncios/v1/clients/00000000-0000-4000-8000-ffffffffffff/totals`)).status, 404);
});

test("plane.encargos asks for plane:leer and the OikSys ID", async () => {
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  assert.equal((await get(`/api/anuncios/v1/clients/${north.oiksys_id}/encargos`)).status, 200);
  assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/encargos`)).status, 404, "not with the UUID");
  const bruno = await get(`/api/anuncios/v1/clients/${north.oiksys_id}/encargos`, "bruno");
  assert.deepEqual([bruno.status, bruno.body], [403, { error: { code: "forbidden" } }]);
});

test("plane.encargo: synthetic detail, permissions and absence", async () => {
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${north.oiksys_id}/encargos`;
  const list = await get(base);
  const route = `${base}/${list.body.results[0].id}`;
  const detail = await get(route);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.schema_version, "oiksys-ads.encargo.v1");
  assert.deepEqual(detail.body.work_item, { ...list.body.results[0], state: null });
  assert.deepEqual(detail.body.ads, []);
  assert.equal((await get(route, "bruno")).status, 403);
  assert.equal((await get(route, "invitado")).status, 403);
  assert.equal((await get(route, "nobody")).status, 401);
  assert.equal((await get(`${base}/00000000-0000-4000-8000-ffffffffffff`)).status, 404);
  assert.equal((await get(`${route}?x=1`)).status, 400);
  assert.equal((await get(route, "ana", "identidad")).status, 503);
});

test("parameters: unknown, repeated or badly formed give 400", async () => {
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${north.id}/totals`;
  for (const q of ["?x=1", "?period=last_7_days&period=month", "?period=semana", "?from=2026-10-01&to=2026-10-02", "?period=custom&from=2026-10-05&to=2026-10-01"])
    assert.equal((await get(base + q)).status, 400, q);
  assert.equal((await get(`${base}?period=custom&from=2026-10-01&to=2026-10-07`)).status, 200);
});

test("the wall pages with a cursor tied to the filters", async () => {
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  const base = `/api/anuncios/v1/clients/${north.id}/ads`;
  const p1 = (await get(`${base}?limit=2`)).body;
  assert.equal(p1.results.length, 2);
  assert.ok(p1.next_cursor);
  const p2 = (await get(`${base}?limit=2&cursor=${p1.next_cursor}`)).body;
  assert.notEqual(p2.results[0].id, p1.results[0].id);
  assert.equal((await get(`${base}?limit=2&order=name&cursor=${p1.next_cursor}`)).status, 409);
  assert.equal((await get(`${base}?cursor=xx`)).status, 400);
});

test("failures are simulated and never come out as zero", async () => {
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  assert.deepEqual((await get("/api/anuncios/v1/clients", "ana", "identidad")).body, { error: { code: "identity_unavailable" } });
  assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/crm`, "ana", "crm")).status, 503);
  assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/totals`, "ana", "crm")).status, 200);
});

test("read only, and only what the catalogue has", async () => {
  const r = await fetch(`${sim.url}/api/anuncios/v1/clients`, { method: "POST", headers: { cookie: "oiksys_sim_persona=ana" } });
  assert.equal(r.status, 405);
  const north = (await clientsOf()).find((c) => c.name.includes("Norte"));
  assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/comments`)).status, 404);
  assert.equal((await get("/api/crm/v1/clients")).status, 404);
  assert.equal((await get("/internal/identity/v1/me")).status, 404);
});

test("a tool is served at /m/<name>/ with the CSP of the shell and connect-src limited to its capabilities", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-csp-"));
  cpSync(path.join(DEVKIT, "examples", "client-summary", "oiksys-modulo.json"), path.join(dir, "oiksys-modulo.json"));
  mkdirSync(path.join(dir, "dist"));
  writeFileSync(path.join(dir, "dist", "index.html"), "<!doctype html><head><title>x</title></head>");
  const other = await start({ port: 0, silent: true, tools: [dir] });
  try {
    const r = await fetch(`${other.url}/m/resumen-clientes/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<script type="module" src="\/_shell\/v1\/shell\.js"><\/script><\/head>/, "the build comes without the bar, and the simulator puts it");
    const csp = r.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self'; style-src 'self'/);
    assert.match(csp, /connect-src [^;]*\/api\/bff\/v1\/clientes;/, "the exact list");
    assert.doesNotMatch(csp, /'unsafe/);
    assert.equal((await fetch(`${other.url}/m/resumen-clientes`, { redirect: "manual" })).status, 302);
    assert.equal((await fetch(`${other.url}/m/resumen-clientes/..%2F..%2Foiksys-modulo.json`)).status, 404);
    assert.equal((await fetch(`${other.url}/m/other/`)).status, 404);
  } finally {
    await other.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bff.clientes filters by person and tells failures", async () => {
  const route = "/api/bff/v1/clientes";
  for (const [person, count] of [["ana", 4], ["bruno", 1], ["carla", 0]]) {
    const r = await get(route, person);
    assert.equal(r.status, 200);
    assert.equal(r.body.clients.length, count);
    for (const client of r.body.clients) assert.match(client.id, /^cl_[0-9a-hjkmnp-tv-z]{26}$/);
  }
  assert.equal((await get(route, "nobody")).status, 401);
  assert.equal((await get(route, "invitado")).status, 403);
  assert.equal((await get(route, "ana", "identidad")).status, 503);
  assert.equal((await get(`${route}?x=1`)).status, 400);
});

test("bff.my-permissions: only the caller's own grants, no person data, same ids as bff.clientes", async () => {
  const route = "/api/bff/v1/my-permissions";
  const scope = (body, app, action) => body.apps.find((a) => a.id === app).actions[action];
  const ana = await get(route, "ana"), bruno = await get(route, "bruno"), carla = await get(route, "carla");
  for (const r of [ana, bruno, carla]) {
    assert.equal(r.status, 200);
    assert.equal(r.body.schema_version, "oiksys.bff-my-permissions.v1");
    assert.deepEqual(r.body.apps.map((a) => a.id), ["plane", "anuncios", "crm", "tableros", "mcp", "reception", "clientes", "context"]);
    assert.doesNotMatch(JSON.stringify(r.body), /00000000-0000-4000|prueba|alias|rol/i);
  }
  const ofAna = (await get("/api/bff/v1/clientes", "ana")).body.clients.map((c) => c.id).sort();
  assert.deepEqual(scope(ana.body, "anuncios", "leer"), { all: true, clients: ofAna });
  assert.deepEqual(scope(bruno.body, "anuncios", "leer"), { all: false, clients: (await get("/api/bff/v1/clientes", "bruno")).body.clients.map((c) => c.id) });
  assert.deepEqual(scope(bruno.body, "plane", "leer"), { all: false, clients: [] });
  assert.deepEqual(scope(carla.body, "mcp", "leer"), { all: false, clients: [] });
  assert.equal((await get(route, "nobody")).status, 401);
  assert.equal((await get(route, "invitado")).status, 403);
  assert.equal((await get(route, "ana", "identidad")).status, 503);
  assert.equal((await get(`${route}?persona=bruno`)).status, 400);
});

test("bff.my-tools: the tools the caller can use, with no person data", async () => {
  const route = "/api/bff/v1/my-tools";
  const r = await get(route, "carla");
  assert.equal(r.status, 200);
  assert.equal(r.body.schema_version, "oiksys.bff-my-tools.v1");
  assert.deepEqual(r.body.tools.map((t) => t.path), ["/m/resumen-clientes/"]);
  for (const t of r.body.tools) assert.deepEqual(Object.keys(t), ["name", "title", "description", "path"]);
  assert.doesNotMatch(JSON.stringify(r.body), /@|correo|dueno/);
  assert.equal((await get(route, "nobody")).status, 401);
  assert.equal((await get(route, "invitado")).status, 403);
  assert.equal((await get(route, "ana", "identidad")).status, 503);
  assert.equal((await get(`${route}?x=1`)).status, 400);
});

test("bff.my-pieces: simulated Plane connection and pieces belong to each person before catalogue repin", async t => {
  const directory = mkdtempSync(path.join(tmpdir(), "pieces-catalogue-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const route = "/api/bff/v1/my-pieces", catalogue = path.join(directory, "catalogue.json");
  writeFileSync(catalogue, JSON.stringify({ paths: { [route]: { get: { "x-oiksys-capacidad": { id: "bff.my-pieces", version: "1" } } } } }));
  const service = await start({ port: 0, silent: true, cataloguePath: catalogue });
  t.after(() => service.close());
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
  assert.match((await get('/_sim/', 'ines')).body, /alias=ines&amp;volver=/);
  const { body } = await get('/api/bff/v1/my-clients', 'ines');
  const client = CLIENTS.find(c => c.alias === 'sur');
  assert.deepEqual(body.clients, [{ id: client.oiksys_id, name: client.name, plane_project_id: null, directory_only: true }]);
  const { apps } = (await get('/api/bff/v1/my-permissions', 'ines')).body;
  assert.deepEqual(apps.find(a => a.id === 'clientes').actions, {
    leer: { all: false, clients: [client.oiksys_id] },
    editar: { all: false, clients: [] },
    borrar: { all: false, clients: [] }
  });
  assert.deepEqual((await get('/api/bff/v1/clientes', 'ines')).body.clients, []);
});

test('bff.my-clients: synthetic client visibility follows the viewer', async () => {
  const ana = await get('/api/bff/v1/my-clients', 'ana');
  const bruno = await get('/api/bff/v1/my-clients', 'bruno');
  const carla = await get('/api/bff/v1/my-clients', 'carla');
  assert.equal(ana.status, 200); assert.ok(ana.body.clients.length > bruno.body.clients.length);
  assert.equal(bruno.body.plane_membership_known, false);
  assert.equal(bruno.body.clients.length, 1);
  assert.match(bruno.body.clients[0].name, /Norte/);
  assert.equal(bruno.body.clients[0].plane_project_id, null);
  assert.equal(ana.body.plane_membership_known, true);
  assert.ok(ana.body.clients.some(c => c.plane_project_id !== null));
  assert.deepEqual(carla.body.clients, []);
  assert.equal((await get('/api/bff/v1/my-clients', 'invitado')).status, 403);
});

test("ads and CRM reads provide figures, empty data and denied or failed reads", async () => {
  const visible = (await get("/api/bff/v1/clientes")).body.clients;
  const north = visible.find(c => c.name.includes("Norte"));
  const results = await Promise.all(visible.map(async c => ({
    ads: await get(`/api/anuncios/v1/clients/${c.id}/totals`),
    crm: await get(`/api/anuncios/v1/clients/${c.id}/crm`),
  })));
  assert.ok(results.some(r => r.ads.status === 200 && r.ads.body.groups.length));
  assert.ok(results.some(r => r.crm.status === 200 && r.crm.body.sources.length));
  const levante = (await clientsOf()).find(c => c.name.includes("Calamiga"));
  assert.deepEqual((await get(`/api/anuncios/v1/clients/${levante.id}/totals`)).body.groups, []);
  assert.deepEqual((await get(`/api/anuncios/v1/clients/${levante.id}/crm`)).body.sources, []);
  for (const read of ["totals", "crm"]) {
    assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/${read}`, "carla")).status, 404);
    assert.equal((await get(`/api/anuncios/v1/clients/${north.id}/${read}`, "ana", "identidad")).status, 503);
  }
});
