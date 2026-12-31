// Capability scope audit of the BFF. Driven by the catalogue source
// `openapi/bff.v1.json`: every capability declared there (`x-oiksys-capacidad`) is its own test case, or is listed in
// EXEMPT with a reason; a capability with neither fails the coverage test.
//
// What is proven, by class (`acceso` in the catalogue):
// - administracion: no session 401; a team person who does not administer 403; a guest 403; an administrator passes.
//   A refused write changes nothing.
// - persona (per client): a guest 403; a person with no grant gets no client; a person granted one `cl_` gets only
//   that client, and the panel store was asked for (person, declared app, declared action).
// - propio: a guest 403; each person only gets their own data and there is no way to name another person.
// - servicio: no credential 401, a wrong one 401, a credential without the scope 403, not the proxy peer 404, the
//   right credential passes. Where the door answers about a person (`scope: person…`), the person's grant decides.
// The panel decision endpoint (`/internal/permisos/v1/comprobar`) has its own direct proofs: every other provider
// depends on it.
//
// A proof that does not hold today is kept and wrapped in `finding(...)`: it passes only while the assertion fails,
// so the file is green, each finding is explicit, and fixing the product makes the marker fail (strict).
// Synthetic people, clients and tokens; the real BFF server on PGlite; a fake Plane `/nexo/me`. No network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createBffServer } from '../src/server.mjs';
import { look } from '../deploy/herramientas/collector.mjs';
import { publishCopy } from '../deploy/example/repositories.mjs';
import { ClientRegistry, parseRegistryServices } from '../src/clients.mjs';
import { parseServices, tokenHash } from '../src/permissions.mjs';
import { OidcClient } from '../src/auth-oidc/client.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { attachToolFixtures, toolManifest, publishTool } from '../test-support/tools.mjs';
import { AGENTS } from '../test-support/connected-agents.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';

const CATALOGUE = JSON.parse(await readFile(new URL('../openapi/bff.v1.json', import.meta.url), 'utf8'));
const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));

// Every capability of the catalogue source: HTTP operations and events (webhooks).
function declared(doc) {
  const out = [];
  for (const [kind, group] of [['path', doc.paths ?? {}], ['webhook', doc.webhooks ?? {}]])
    for (const [path, operations] of Object.entries(group))
      for (const [method, operation] of Object.entries(operations)) {
        const cap = operation?.['x-oiksys-capacidad'];
        if (cap) out.push({ id: cap.id, kind, path, method: method.toUpperCase(), cap });
      }
  return out;
}
const DECLARED = declared(CATALOGUE), BY_ID = new Map(DECLARED.map(entry => [entry.id, entry]));

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// OWNER administers. ANA: Ads · read on client A only (and CRM · read on B). BEA: team, no grant at all.
// CAROL: Ads · read on "*". DORA: team, only the target of the administrator's writes. GUEST: a client (guest).
const OWNER = U(1), ANA = U(2), BEA = U(3), GUEST = U(4), CAROL = U(5), DORA = U(6), NOBODY = U(99);
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
const ORPHAN_PROJECT = '99999999-9999-4999-8999-999999999999', PLANE_PERSON = '77777777-7777-4777-8777-777777777777';
const MISSING_CLIENT = 'cl_00000000000000000000000009';
const ORIGIN = 'https://oiksys.example', ISSUER = 'https://id.oiksys.test/application/o/oiksys-app/';
const NOW = Date.parse('2026-11-05T14:36:00+01:00');
const TOKENS = { anuncios: 'anuncios-' + 'a'.repeat(40), crm: 'crm-' + 'c'.repeat(40), mcp: 'mcp-' + 'm'.repeat(40), jev: 'jev-' + 'j'.repeat(40) };
const SERVICES = JSON.stringify({
  anuncios: { token_sha256: tokenHash(TOKENS.anuncios), apps: ['anuncios'], directorio: 'read', client_registry: 'read' },
  crm: { token_sha256: tokenHash(TOKENS.crm), apps: ['crm'] },
  mcp: { token_sha256: tokenHash(TOKENS.mcp), apps: ['*'], scopes: ['identidad:resolve'] },
  'jev-productor': { token_sha256: tokenHash(TOKENS.jev), apps: [], jev: 'productor' },
});
// The catalogue snapshot the discovery door filters: one per-client read that needs Ads · read.
const SNAPSHOT = { oiksys_sha: 'a'.repeat(40), catalogo: { openapi: '3.1.0', info: { 'x-oiksys-catalogo': 'oiksys-capacidades.v1' }, paths: {
  '/api/anuncios/v1/clients/{client_id}/totals': { get: { operationId: 'anuncios.totales', summary: 'Client totals', 'x-oiksys-capacidad': {
    id: 'anuncios.totales', version: '1', dueno: 'anuncios', contrato: 'oiksys-ads.totals.v1', documento: 'https://example.test/contract',
    tipo: 'lectura', acceso: 'persona', visibilidad: 'equipo', estabilidad: 'estable', datos_personales: false, por_cliente: true,
    permisos: ['anuncios:leer'] } } } } } };
const JEV_STATE = {
  schema_version: 'oiksys.jev-estado.v1', generado_en: '2026-11-05T14:35:10+01:00',
  pasada: { id: '2026-11-05T14:30:00+01:00', perfil: 'analysis-jev.v2-images.v1' },
  ajustes: { origen: 'bff', imagenes: true, fotogramas: false },
  presupuestos: [{ id: 'mensual', gastado_nano: 1_234_000_000, limite_nano: 38e9, techo_nano: null },
    { id: 'visual_mensual', gastado_nano: 400_000_000, limite_nano: 15e9, techo_nano: 15e9 },
    { id: 'visual_diario', gastado_nano: 20_000_000, limite_nano: 500_000_000, techo_nano: 500_000_000 }],
  experimentos: [{ id: 'fotogramas', gastado_nano: 1e9, techo_nano: 1e9 }],
  resultado: { estado: 'budget_exhausted', clientes: 8, agotadas: 2, fallidas: 0 },
};

// One repository with one tool handed in, for a role that nobody here has: publishing it changes what no person of these reaches.
const HANDED = {
  list: async () => ({ more: false, repositories: [{ id: 700, name: 'handed', private: true, archived: false }] }),
  versions: async () => ({ versions: [{ version: '0.1.0', commit: 'c'.repeat(40) }], more: false, nearly: null }),
  files: async () => new Map(Object.entries({
    'oiksys-modulo.json': JSON.stringify(toolManifest('handed', { dueno: { nombre: 'Nora Ejemplo', correo: 'nora@oiksys.example' }, capacidades: [], permisos: [], publicacion: { nivel: 'grupo', roles: ['studio'] } })),
    'src/App.tsx': 'export {};', 'dist/assets/app-AbCd1234.js': 'export {};',
    'dist/index.html': '<!doctype html><html lang="es"><title>x</title><script type="module" src="/m/handed/assets/app-AbCd1234.js"></script>',
  }).map(([path, text]) => [path, Buffer.from(text)])),
};

let f;
const cleanups = [], shim = { after: fn => cleanups.push(fn) };

before(async () => {
  const db = await testDb(shim), tokens = new Map(), proxy = { on: true };
  const dir = await tempDir(shim, 'capability-scope-bff-'), tools = join(dir, 'tools'), dist = join(dir, 'dist');
  await mkdir(tools); await mkdir(dist);
  attachToolFixtures(shim, tools, db);
  // The collector of the example company: looking leaves its time, and publishing copies what was brought.
  let looks = 0;
  const kept = join(tools, '.handed-in'), collector = { look: () => look({ dir: kept, source: HANDED, now: () => ++looks }), publish: publishCopy(() => ({ server, toolsRoot: tools })) };
  const server = createBffServer({ key: randomBytes(32), secret: 's'.repeat(40), ownerIds: [OWNER], matrix, workspace: 'demo', dist,
    websDir: join(dir, 'webs'), capabilities: true, tools: { dir: tools },
    permissions: { services: parseServices(SERVICES) }, clientRegistry: { services: parseRegistryServices(SERVICES) },
    identity: { isInternalRequest: async (_req, peer) => peer === 'proxy' && proxy.on },
    // Most capabilities use a Plane session. Invitation reads also require an OikSys session with MFA.
    oidc: { client: new OidcClient({ secret: 'synthetic-' + 'o'.repeat(48), issuer: ISSUER, redirectUri: ORIGIN + '/auth/oidc/callback', internalOrigin: 'http://127.0.0.1:9' }), signIn: false },
    accountsGateway: { async send() { throw new Error('no IAM in this test'); } },
    // Off by default: on here so that the proof of every administration operation meets its check and not a 404.
    adoptedResend: true, whatsappBinding: { key: randomBytes(32) }, personalTokens: true, agents: AGENTS },
  { db, collector, now: () => NOW, catalogue: async () => SNAPSHOT, fetchImpl: async (url, options) => {
    const id = tokens.get(options.headers.authorization.slice(7));
    // Plane answers /nexo/estudio as the session's own person: Ana has one piece on P1, everybody else none.
    if (new URL(url).pathname.endsWith('/nexo/estudio')) {
      assert.equal(new URL(url).searchParams.get('mine'), '1', 'only the caller\'s own pieces are asked for');
      const piece = { work_item: { id: 'piece-ana', key: 'EX-1', name: 'Synthetic', href: '/demo/browse/EX-1/' },
        project: { id: P1 }, phase: 'briefing', due_date: null, assignees: [{ id }] };
      return Response.json({ schema_version: 'nexo-estudio.v2', pending: id === ANA ? [piece] : [], to_review: [],
        next_cursor: { pending: null, to_review: null } });
    }
    return Response.json({ schema_version: 'nexo-me.v1', user: { id, display_name: id === ANA ? 'Ana' : id === BEA ? 'Bea' : 'Person' },
      workspace: { slug: 'demo', role: id === GUEST ? 5 : 15 }, projects: [] });
  } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  cleanups.push(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  for (const [id, name] of [[OWNER, 'Owner'], [ANA, 'Ana'], [BEA, 'Bea'], [CAROL, 'Carol'], [DORA, 'Dora']])
    await server.roleStore.seen({ id, display_name: name, is_guest: false });
  await server.roleStore.seen({ id: GUEST, display_name: 'Guest', is_guest: true });
  for (const id of [ANA, BEA]) await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0) ON CONFLICT DO NOTHING", [id]);
  for (const id of [ANA, BEA, CAROL, DORA]) await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [id, OWNER]);
  const registry = new ClientRegistry(db, () => NOW), ok = async () => true, c = {};
  for (const [key, name, project] of [['A', 'Alpha', P1], ['B', 'Beta', P2], ['C', 'Gamma', undefined], ['D', 'Delta', undefined]])
    c[key] = (await registry.create(OWNER, { name, ...(project ? { plane_project_id: project } : {}) }, ok)).id;
  const store = server.permisosStore, owner = { id: OWNER, is_owner: true, role: 'admin', can_manage_roles: true };
  const { version } = (await store.read(owner)).body;
  assert.equal((await store.update(owner, { version, changes: [
    { kind: 'persona', user_id: ANA, app: 'anuncios', action: 'leer', clients: [c.A] },
    { kind: 'persona', user_id: ANA, app: 'crm', action: 'leer', clients: [c.B] },
    { kind: 'persona', user_id: CAROL, app: 'anuncios', action: 'leer', clients: '*' },
    // The list «Clientes» is the limit of every application by client (oiksys.permisos.v1).
    { kind: 'persona', user_id: ANA, app: 'clientes', action: 'leer', clients: [c.A, c.B] },
    { kind: 'persona', user_id: CAROL, app: 'clientes', action: 'leer', clients: '*' },
  ] }, tx => server.roleStore.effective({ id: OWNER, is_guest: false }, tx))).status, 200);
  // A row the panel would never write: a "*" exception on a guest. It must grant nothing.
  await db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer',$2,$3,$4)", [GUEST, JSON.stringify('*'), OWNER, NOW]);
  // One published tool, usable by Ana only.
  await publishTool(tools, toolManifest('summary'));
  const [tool] = await db.query("SELECT id FROM tool_registry WHERE name='summary'");
  await db.run('INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,$4)', [ANA, tool.id, OWNER, NOW]);
  assert.equal((await collector.look()).state, 'ok');
  const [handed] = JSON.parse(await readFile(join(kept, 'index.json'), 'utf8')).repositories;
  assert.ok(handed.versions['0.1.0'].digest, JSON.stringify(handed));
  // A person of the own login linked to a Plane user, for the identity bridge door.
  const map = new IdentityMap({ db, now: () => NOW });
  await map.linkPlaneUser(ISSUER, OWNER, OWNER, OWNER);
  const linked = await map.createUser(ISSUER, 'synthetic-sub', OWNER);
  await map.linkPlane(linked.id, PLANE_PERSON, OWNER);

  // Every call the BFF makes to its own panel store while a request runs.
  const asked = [];
  for (const method of ['clients', 'check']) {
    const original = store[method].bind(store);
    store[method] = (...args) => { asked.push({ method, person: args[0], app: args[1], action: args[2], client: method === 'check' ? args[3] : undefined }); return original(...args); };
  }
  const base = `http://127.0.0.1:${server.address().port}`;
  async function session(id, oidc) {
    if (oidc) {
      const created = await server.sessionStore.create({ provider: 'oidc', issuer: ISSUER, subject: id, user: { id }, mfa: true });
      return `__Host-nexo=${created.cookie}`;
    }
    const token = randomUUID(); tokens.set(token, id);
    const created = await server.sessionStore.create({ access_token: token, refresh_token: 'r', expires_at: NOW + 3600000, scope: 'nexo', user: { id } });
    return `__Host-nexo=${created.cookie}`;
  }
  // A request as a person (null: no session). Writes carry the Origin and the CSRF token of that same session.
  async function as(id, method, path, body, oidc = false) {
    const headers = {};
    if (id) {
      headers.cookie = await session(id, oidc);
      if (!['GET', 'HEAD'].includes(method)) {
        const info = await fetch(base + '/auth/session', { headers });
        assert.equal(info.status, 200, 'the session of the synthetic person is valid');
        Object.assign(headers, { origin: ORIGIN, 'x-csrf-token': (await info.json()).csrf_token });
      }
    }
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    // After a refused write, the same cookie, Origin and token still close the session: the refusal was not the CSRF check.
    response.csrfHeld = async () => (await fetch(base + '/auth/logout', { method: 'POST', headers })).status === 200;
    return response;
  }
  const service = (token, method, path, body) => fetch(base + path, { method,
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const json = async response => { const text = await response.text(); try { return JSON.parse(text); } catch { return text; } };
  // What a refused write must leave untouched.
  const fingerprint = async () => await readFile(join(kept, 'index.json'), 'utf8') + JSON.stringify(await db.query(`SELECT (SELECT count(*)::int FROM permisos_audit) AS permisos,
    (SELECT count(*)::int FROM role_access_audit) AS access, (SELECT count(*)::int FROM settings_audit) AS settings,
    (SELECT count(*)::int FROM oiksys_clients) AS clients, (SELECT revision::text FROM oiksys_client_registry) AS revision,
    (SELECT count(*)::int FROM permisos_persona) AS grants, (SELECT count(*)::int FROM tool_bundles) AS bundles, (SELECT count(*)::int FROM oiksys_tool_returns) AS returns, (SELECT count(*)::int FROM tool_registry WHERE withdrawn_at IS NOT NULL) AS withdrawn`));
  f = { handed: { repository: handed.id, digest: handed.versions['0.1.0'].digest }, db, server, base, c, as, service, json, proxy, asked, fingerprint, linked: linked.id };
});
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

const fill = (template, params = {}) => template.replace(/\{(\w+)\}/g, (_all, name) => {
  assert.ok(Object.hasOwn(params, name), `path parameter ${name} has a synthetic value`);
  return encodeURIComponent(params[name]);
});
const query = values => '?' + new URLSearchParams(values);
// Strict expected failure: green only while the proof fails; when the product is fixed, this fails and the marker goes.
function finding(name, reason, proof) {
  test(`${name} [finding: ${reason}]`, async t => {
    await assert.rejects(proof, assert.AssertionError, 'this finding no longer reproduces: remove the marker and keep the proof');
    t.diagnostic(`FINDING: ${reason}`);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// acceso: administracion. `ok`: the administrator's status. `params`/`body` are built with the administrator's view,
// and the very same request is sent as a non-administrator and as a guest first.
const version = async path => (await f.json(await f.as(OWNER, 'GET', path))).version;
const ADMIN = {
  'permisos.administracion': {},
  'permisos.administracion_editar': { body: async () => ({ version: await version('/api/admin/permisos'),
    changes: [{ kind: 'persona', user_id: DORA, app: 'tableros', action: 'leer', clients: [f.c.C] }] }) },
  'acceso.administracion': {},
  'acceso.administracion_editar': { body: async () => {
    const current = await f.json(await f.as(OWNER, 'GET', '/api/admin/access'));
    const section = current.sections.find(s => s.editable).id, level = current.access.paid[section] === 'none' ? 'read' : 'none';
    return { version: current.version, changes: [{ role: 'paid', section, level }] };
  } },
  'configuracion.administracion': {},
  'configuracion.administracion_editar': { body: async () => ({ version: await version('/api/admin/config'), values: { 'personas.incluir_clientes': true } }) },
  'clientes.registro': {},
  'clientes.crear': { ok: 201, body: async () => ({ name: 'Created by the administrator proof' }) },
  'clientes.editar': { params: () => ({ id: f.c.D }), body: async () => {
    const list = await f.json(await f.as(OWNER, 'GET', '/api/admin/client-registry'));
    return { version: list.clients.find(client => client.id === f.c.D).version, name: 'Delta renamed' };
  } },
  'clientes.vinculos_plane': { params: () => ({ id: f.c.A }) },
  'personas.clientes': {},
  'personas.directorio': {},
  'auditoria.registro': {},
  'jev.panel': {},
  'identidades.listar': {},
  'mfa.personas': {},
  'roles.personas': {},
  'invitaciones.listar': { oidc: true },
  'bff.handed-in': {},
  'bff.handed-in-look': { body: async () => ({}) },
  'bff.handed-in-return': { body: async () => ({ ...f.handed, reason: 'It says nothing of the month', reader: null }) },
  'bff.handed-in-publish': { body: async () => f.handed },
  'bff.handed-in-withdraw': { body: async () => { const { tools: [tool] } = await f.json(await f.as(OWNER, 'GET', '/api/admin/handed-in')); return { repository: f.handed.repository, version: '0.1.0', ...(tool.holds ? { holds: tool.holds } : {}) }; } },
  'bff.handed-in-access': { params: () => ({ digest: f.handed.digest }) },
};

// acceso: persona, per client.
const PERSON = {
  'bff.clientes': { list: body => body.clients.map(client => client.id) },
};

// acceso: propio. `own(person)`: what the answer must be for that person, proving it is theirs and nobody else's.
const SELF = {
  'bff.my-tools': { own: async (id, body) => assert.deepEqual(body.tools.map(tool => tool.name), id === ANA ? ['summary'] : [],
    'only the tools granted to the caller') },
  'bff.my-name': { own: async (id, body) => assert.deepEqual([body.id, body.name], [id, id === ANA ? 'Ana' : 'Bea']) },
  // Nobody here writes what is known of a client: each one only knows of themselves. Whom else, in my-team.test.mjs.
  'bff.my-team': { own: async (id, body) => assert.deepEqual(body.people, [{ id, name: id === ANA ? 'Ana' : 'Bea' }]) },
  'bff.my-permissions': { own: async (id, body) => {
    const ads = body.apps.find(app => app.id === 'anuncios').actions, crm = body.apps.find(app => app.id === 'crm').actions;
    assert.deepEqual([ads.leer, crm.leer], id === ANA ? [{ all: false, clients: [f.c.A] }, { all: false, clients: [f.c.B] }]
      : [{ all: false, clients: [] }, { all: false, clients: [] }], 'the caller\'s own grants');
    // The team reads through an agent until somebody takes it away (oiksys.permisos.v1). Nothing else is given in advance.
    const given = body.apps.flatMap(app => Object.entries(app.actions).filter(([, a]) => a.all !== false || a.clients.length).map(([action]) => app.id + '.' + action));
    if (id === BEA) assert.deepEqual(given, ['mcp.leer'], 'deny by default');
  } },
  'bff.my-pieces': { own: async (id, body) => {
    assert.equal(body.vinculado, true, 'a Plane session is linked');
    assert.deepEqual(body.pending.map(piece => [piece.id, piece.client_id]), id === ANA ? [['piece-ana', f.c.A]] : [],
      'only the caller\'s own pieces, with the client linked to their project');
  } },
  'bff.my-clients': { own: async (id, body) => assert.deepEqual(body.clients.map(client => client.id).sort(),
    id === ANA ? [f.c.A, f.c.B].sort() : [], 'only the clients the caller reaches (Ads · read on A, CRM · read on B)') },
};

// acceso: servicio. `token`: the credential with the scope; `lacking`: a valid credential without it (403).
// `scope`: whether the door answers about a person. `person(call)`: the per-person proofs, when it does.
const members = body => [...(body.personas ?? []).map(p => p.user_id), ...(body.sin_correo ?? [])];
const SERVICE = {
  'capacidades.persona': { token: 'mcp', lacking: 'anuncios', params: () => ({ persona: ANA }), scope: 'person + client',
    person: async call => {
      const ana = await f.json(await call({ persona: ANA }));
      assert.deepEqual(ana.capacidades.map(cap => [cap.id, cap.alcance]), [['anuncios.totales', { todos: false, clientes: [f.c.A] }]], 'only the granted client');
      assert.deepEqual((await f.json(await call({ persona: BEA }))).capacidades, [], 'no grant, no capability');
      assert.equal((await call({ persona: GUEST })).status, 404, 'a guest is not found');
      assert.equal((await call({ persona: NOBODY })).status, 404, 'an unknown person is not found');
    } },
  'permisos.persona': { token: 'anuncios', lacking: 'jev', params: () => ({ user_id: ANA }), scope: 'person + client',
    person: async call => {
      const ana = await f.json(await call({ user_id: ANA }));
      assert.deepEqual([ana.member_type, ana.permisos], ['team', { anuncios: { leer: [f.c.A] } }], 'only the granted client, only the apps of the credential');
      const bea = await f.json(await call({ user_id: BEA }));
      assert.deepEqual([bea.member_type, bea.permisos], ['team', {}], 'no grant: nothing');
      const guest = await f.json(await call({ user_id: GUEST }));
      assert.deepEqual([guest.member_type, guest.role, guest.permisos], ['client', null, {}], 'a guest has no permissions, whatever the stored rows say');
      const nobody = await f.json(await call({ user_id: NOBODY }));
      assert.deepEqual([nobody.member_type, nobody.permisos], [null, {}], 'an unknown person has none');
    } },
  'permisos.comprobar': { token: 'anuncios', lacking: 'crm', scope: 'person + client',
    path: () => query({ persona: ANA, app: 'anuncios', accion: 'leer', cliente: f.c.A }) },
  'permisos.clientes': { token: 'anuncios', lacking: 'crm', scope: 'person + client',
    path: () => query({ persona: ANA, app: 'anuncios', accion: 'leer' }),
    person: async (_call, raw) => {
      const list = async person => f.json(await raw(query({ persona: person, app: 'anuncios', accion: 'leer' })));
      assert.deepEqual([(await list(ANA)).todos, (await list(ANA)).clientes], [false, [f.c.A]], 'only the granted client');
      assert.deepEqual((await list(BEA)).clientes, [], 'no grant, no client');
      assert.deepEqual([(await list(GUEST)).todos, (await list(GUEST)).clientes], [false, []], 'a guest gets none');
      assert.deepEqual((await list(NOBODY)).clientes, [], 'an unknown person gets none');
      const all = await list(CAROL);
      assert.equal(all.todos, true); assert.ok([f.c.A, f.c.B, f.c.C].every(id => all.clientes.includes(id)), '"*" lists the active clients');
      assert.ok(all.clientes.every(id => /^cl_/.test(id)), 'only cl_ IDs, never a Plane project UUID');
    } },
  'clientes.registro_servicio': { token: 'anuncios', lacking: 'crm', scope: 'none: the whole registry, for a service' },
  'directorio.destinatarios': { token: 'anuncios', lacking: 'crm', scope: 'person',
    path: () => query({ app: 'anuncios', accion: 'leer' }),
    person: async (_call, raw) => {
      const body = await f.json(await raw(query({ app: 'anuncios', accion: 'leer' }))), ids = members(body);
      assert.ok(ids.includes(ANA) && ids.includes(CAROL), 'people with the grant are recipients');
      assert.ok(!ids.includes(BEA) && !ids.includes(GUEST), 'no grant or a guest: never a recipient');
      assert.deepEqual(members(await f.json(await raw(query({ app: 'anuncios', accion: 'editar' })))), [], 'the action asked decides: nobody may edit');
    } },
  'directorio.nombres': { token: 'anuncios', lacking: 'crm', scope: 'person',
    path: () => query({ app: 'anuncios' }),
    person: async (_call, raw) => {
      const ids = (await f.json(await raw(query({ app: 'anuncios' })))).personas.map(p => p.user_id);
      assert.deepEqual(ids.sort(), [ANA, CAROL].sort(), 'only people with a grant on that app: not Bea, not the guest');
    } },
  'identidad.plane_persona': { token: 'mcp', lacking: 'anuncios', params: () => ({ uuid: PLANE_PERSON }), scope: 'none: resolves a Plane user to an OikSys person',
    person: async call => {
      assert.equal((await f.json(await call({ uuid: PLANE_PERSON }))).user_id, f.linked);
      assert.equal((await call({ uuid: NOBODY })).status, 404, 'an unlinked Plane user is not found');
    } },
  'jev.ajustes': { token: 'jev', lacking: 'anuncios', scope: 'none: settings of a host producer' },
  'jev.estado': { token: 'jev', lacking: 'anuncios', body: () => JEV_STATE, scope: 'none: state left by a host producer' },
};

const EXEMPT = {
  'oiksys.cliente.cambiado': 'event (webhook of oiksys.eventos.v1), not an HTTP door of the BFF: delivery and its per-subscription permission belong to the Eventos module',
};
const CLASSES = { administracion: ADMIN, persona: PERSON, propio: SELF, servicio: SERVICE };

test('coverage: every capability of openapi/bff.v1.json is exercised or exempt with a reason', () => {
  const exercised = Object.values(CLASSES).flatMap(group => Object.keys(group));
  assert.equal(new Set(DECLARED.map(entry => entry.id)).size, DECLARED.length, 'capability IDs are unique');
  for (const { id, cap, kind } of DECLARED) {
    const covered = exercised.includes(id), exempt = Object.hasOwn(EXEMPT, id);
    assert.ok(covered !== exempt, `${id}: ${covered ? 'both exercised and exempt' : 'neither exercised nor exempt: add its proof or its reason'}`);
    if (exempt) { assert.ok(EXEMPT[id].length > 20, `${id}: the exemption has a reason`); continue; }
    assert.equal(kind, 'path', `${id}: only HTTP operations are exercised`);
    assert.ok(Object.hasOwn(CLASSES[cap.acceso] ?? {}, id), `${id}: proven as "${cap.acceso}", the access class the catalogue declares`);
  }
  for (const id of [...exercised, ...Object.keys(EXEMPT)]) assert.ok(BY_ID.has(id), `${id}: still in the catalogue`);
  const count = access => DECLARED.filter(entry => entry.kind === 'path' && entry.cap.acceso === access).length;
  assert.deepEqual({ administracion: count('administracion'), persona: count('persona'), propio: count('propio'), servicio: count('servicio') },
    { administracion: Object.keys(ADMIN).length, persona: Object.keys(PERSON).length, propio: Object.keys(SELF).length, servicio: Object.keys(SERVICE).length });
});

// Also the operations that are not a capability of the catalogue, so that none is left without its proof.
test('every operation under /api/admin/: 401 without a session, 403 for a person of the team who does not administer and for a guest, and nothing changes', async () => {
  const admin = Object.entries(CATALOGUE.paths).filter(([path]) => path.startsWith('/api/admin/'))
    .flatMap(([path, item]) => Object.keys(item).map(method => [method.toUpperCase(), path.replace('{id}', NOBODY).replace('{digest}', f.handed.digest)]));
  assert.ok(admin.length > 0);
  const before = await f.fingerprint();
  await Promise.all(admin.map(async ([method, path]) => {
    const body = ['GET', 'DELETE'].includes(method) ? undefined : {};
    assert.equal((await f.as(null, method, path, body)).status, 401, `${method} ${path}: no session`);
    for (const person of [BEA, GUEST]) {
      const response = await f.as(person, method, path, body);
      assert.equal(response.status, 403, `${method} ${path}: ${person === BEA ? 'team' : 'guest'}`);
      if (method !== 'GET') assert.ok(await response.csrfHeld(), `${method} ${path}: refused by who they are, not by the token`);
    }
  }));
  assert.equal(await f.fingerprint(), before, 'nothing was written');
});

for (const { id, path, method, cap, kind } of DECLARED) {
  if (kind !== 'path') continue;

  if (cap.acceso === 'administracion' && ADMIN[id]) test(`${id} (administracion): 401 without session, 403 for a non-administrator and for a guest, an administrator passes`, async () => {
    const spec = ADMIN[id], target = fill(path, spec.params?.()), body = await spec.body?.(), write = !['GET', 'HEAD'].includes(method);
    assert.deepEqual(cap.permisos, [], 'no app:action grant is declared: the gate is who administers');
    assert.equal((await f.as(null, method, target, body)).status, 401, 'no session');
    const untouched = await f.fingerprint();
    for (const [who, label] of [[BEA, 'a team person who does not administer'], [GUEST, 'a guest']]) {
      const response = await f.as(who, method, target, body);
      assert.equal(response.status, 403, `${label} is refused`);
      assert.deepEqual(await f.json(response), { error: 'forbidden' });
      if (write) assert.equal(await response.csrfHeld(), true, `${label}: refused by the role gate, not by the CSRF check`);
    }
    assert.equal(await f.fingerprint(), untouched, 'a refused request writes nothing');
    if (spec.oidc) assert.equal((await f.as(OWNER, method, target, body)).status, 403, 'legacy Plane session');
    const passed = await f.as(OWNER, method, target, body, spec.oidc);
    assert.equal(passed.status, spec.ok ?? 200, `an administrator passes: ${JSON.stringify(await f.json(passed.clone()))}`);
    if (write) assert.notEqual(await f.fingerprint(), untouched, 'the administrator\'s write is applied');
  });

  if (cap.acceso === 'persona' && PERSON[id]) test(`${id} (persona, per client): guest 403, no grant no client, one grant only that client`, async () => {
    const spec = PERSON[id], [app, action] = cap.permisos[0].split(':');
    assert.deepEqual([cap.permisos.length, cap.por_cliente], [1, true]);
    assert.equal((await f.as(null, method, path)).status, 401, 'no session');
    assert.equal((await f.as(GUEST, method, path)).status, 403, 'a guest is refused');
    // 1. No grant. The catalogue documents no 404 for this list read: the denial is an empty list, never a client.
    const none = await f.as(BEA, method, path);
    assert.equal(none.status, 200); assert.deepEqual(spec.list(await f.json(none)), [], 'no grant, no client');
    // 3. Granted on A only (and CRM · read on B, which is another app): only A, and the panel store was asked.
    f.asked.length = 0;
    const one = await f.as(ANA, method, path);
    assert.equal(one.status, 200);
    const ids = spec.list(await f.json(one));
    assert.deepEqual(ids, [f.c.A], 'only the client of the grant');
    assert.ok(ids.every(client => /^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(client)), 'clients are cl_ IDs');
    assert.deepEqual(f.asked.filter(q => q.method === 'clients').map(q => [q.person, q.app, q.action]), [[ANA, app, action]],
      'the panel store was asked for this person, the declared app and the declared action');
    const all = spec.list(await f.json(await f.as(CAROL, method, path)));
    assert.ok([f.c.A, f.c.B, f.c.C].every(client => all.includes(client)), '"*" opens every active client');
  });

  if (cap.acceso === 'propio' && SELF[id]) test(`${id} (propio): guest 403, each person only their own data`, async () => {
    assert.equal((await f.as(null, method, path)).status, 401, 'no session');
    assert.equal((await f.as(GUEST, method, path)).status, 403, 'a guest is refused');
    for (const who of [ANA, BEA]) {
      f.asked.length = 0;
      const response = await f.as(who, method, path);
      assert.equal(response.status, 200);
      const body = await f.json(response);
      await SELF[id].own(who, body);
      assert.ok(f.asked.every(q => q.person === who), 'the panel store is only asked about the caller');
      assert.doesNotMatch(JSON.stringify(body).replaceAll(cap.datos_personales ? who : 'none', ''), /0000-4000-8000/, 'no identifier of another person in the answer');
    }
    // There is no way to name another person: any parameter is refused.
    assert.equal((await f.as(BEA, method, path + query({ persona: ANA }))).status, 400, 'no parameter selects another person');
  });

  if (cap.acceso === 'servicio' && SERVICE[id]) test(`${id} (servicio; scope: ${SERVICE[id].scope}): credential, scope and peer`, async () => {
    const spec = SERVICE[id], body = spec.body?.();
    const raw = (suffix, token = TOKENS[spec.token]) => f.service(token, method, path.replace(/\{.*$/, '') + suffix, body);
    const call = (params, token = TOKENS[spec.token]) => f.service(token, method, fill(path, params) + (spec.path?.() ?? ''), body);
    const target = spec.params?.();
    assert.equal((await call(target, null)).status, 401, 'no credential');
    assert.equal((await call(target, 'not-a-known-service-token-0000')).status, 401, 'an unknown credential');
    assert.equal((await call(target, TOKENS[spec.lacking])).status, 403, `the "${spec.lacking}" credential lacks the scope`);
    f.proxy.on = false;
    try { assert.equal((await call(target)).status, 404, 'not the proxy peer: the door does not exist'); } finally { f.proxy.on = true; }
    // A person's session is not a service credential.
    const cookie = await f.as(OWNER, method, fill(path, target) + (spec.path?.() ?? ''), body);
    assert.ok([401, 403].includes(cookie.status), `an administrator's session without the credential is refused (${cookie.status})`);
    const passed = await call(target);
    assert.equal(passed.status, 200, `the right credential passes: ${JSON.stringify(await f.json(passed.clone()))}`);
    if (spec.person) await spec.person(call, raw);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The panel decision (`GET /internal/permisos/v1/comprobar`, oiksys.permisos.v1): what every module asks.
const decide = async (person, client, { app = 'anuncios', accion: action = 'leer', token = TOKENS.mcp } = {}) => {
  const response = await f.service(token, 'GET', '/internal/permisos/v1/comprobar' + query({ persona: person, app, accion: action, ...(client === undefined ? {} : { cliente: client }) }));
  assert.equal(response.status, 200, `/comprobar answers: ${JSON.stringify(await f.json(response.clone()))}`);
  return (await response.json()).permitido;
};

test('panel decision: a person without the grant is denied, with its source', async () => {
  const response = await f.service(TOKENS.anuncios, 'GET', '/internal/permisos/v1/comprobar' + query({ persona: BEA, app: 'anuncios', accion: 'leer', cliente: f.c.A }));
  assert.deepEqual(await response.json(), { schema_version: 'oiksys.permisos.v1', permitido: false, fuente: 'ninguna' });
  assert.equal(await decide(NOBODY, f.c.A), false, 'an unknown person');
});

test('panel decision: a guest is denied, even with a "*" row stored for them', async () => {
  assert.equal((await f.db.query("SELECT clients FROM permisos_persona WHERE user_id=$1 AND app='anuncios' AND action='leer'", [GUEST]))[0].clients, '"*"');
  for (const client of [f.c.A, f.c.B, undefined]) assert.equal(await decide(GUEST, client), false);
});

test('panel decision: a grant on one cl_ is true only for that cl_, that app and that action', async () => {
  assert.equal(await decide(ANA, f.c.A), true, 'the granted client');
  assert.equal(await decide(ANA, f.c.B), false, 'another client');
  assert.equal(await decide(ANA, f.c.C), false, 'a client with no Plane link');
  assert.equal(await decide(ANA, undefined), false, 'no client: only "*" answers yes');
  assert.equal(await decide(ANA, f.c.A, { accion: 'editar' }), false, 'read does not give edit');
  assert.equal(await decide(ANA, f.c.A, { accion: 'borrar' }), false, 'read does not give delete');
  assert.equal(await decide(ANA, f.c.A, { app: 'crm' }), false, 'Ads on A does not give CRM on A');
  assert.equal(await decide(ANA, f.c.B, { app: 'crm' }), true, 'CRM · read on B is its own grant');
  assert.equal(await decide(ANA, f.c.A, { app: 'tableros' }), false, 'nor another app');
});

test('panel decision: "*" is true for existing clients and false for a cl_ that does not exist', async () => {
  for (const client of [f.c.A, f.c.B, f.c.C]) assert.equal(await decide(CAROL, client), true);
  assert.equal(await decide(CAROL, undefined), true, 'no client: "*" answers yes');
  assert.equal(await decide(CAROL, MISSING_CLIENT), false, 'a cl_ of no client is denied, also with "*"');
  assert.equal(await decide(ANA, MISSING_CLIENT), false);
  assert.equal(await decide(CAROL, f.c.A, { accion: 'editar' }), false, '"*" on read is not "*" on edit');
});

test('panel decision: a malformed client, a client on an app that is not per client, or an extra parameter is 400', async () => {
  const get = values => f.service(TOKENS.mcp, 'GET', '/internal/permisos/v1/comprobar' + query(values));
  for (const client of ['alpha', 'cl_short', P1.slice(0, -1), 'plane:' + P1])
    assert.equal((await get({ persona: ANA, app: 'anuncios', accion: 'leer', cliente: client })).status, 400, client);
  assert.equal((await get({ persona: ANA, app: 'mcp', accion: 'leer', cliente: f.c.A })).status, 400);
  assert.equal((await get({ persona: ANA, app: 'anuncios', accion: 'leer', cliente: f.c.A, proyecto: P1 })).status, 400);
  assert.equal((await get({ persona: 'ana', app: 'anuncios', accion: 'leer', cliente: f.c.A })).status, 400);
});

test('panel decision: a Plane project UUID never widens a grant (another client\'s project, an orphan project)', async () => {
  assert.equal(await decide(ANA, P2), false, 'the project of client B, with a grant on A only');
  assert.equal(await decide(ANA, ORPHAN_PROJECT), false, 'a project of no client, with a grant on A only');
  assert.equal(await decide(BEA, P1), false, 'the project of client A, with no grant');
  assert.equal(await decide(GUEST, P1), false, 'a guest');
});

// Rule of the system: `cl_…` identifies a client, never a Plane project UUID. The permissions still accept such a UUID
// (docs/capability-authorization.md, «What these checks do not cover»).
finding('panel decision: a Plane project UUID is not accepted as the client of a cl_ grant',
  'comprobar accepts the Plane project UUID of a linked client and answers permitido:true for a grant on its cl_ (check in src/permissions.mjs, clientAllowed in src/clients.mjs)',
  async () => {
    const response = await f.service(TOKENS.anuncios, 'GET', '/internal/permisos/v1/comprobar' + query({ persona: ANA, app: 'anuncios', accion: 'leer', cliente: P1 }));
    assert.ok(response.status === 400 || (await response.json()).permitido === false, 'a Plane project UUID is refused or denied');
  });
finding('panel decision: a Plane project UUID of no client is denied, also with "*"',
  'with a "*" grant, comprobar answers permitido:true for any well-formed UUID that is no client at all (canonical and clientAllowed in src/clients.mjs)',
  async () => {
    const response = await f.service(TOKENS.anuncios, 'GET', '/internal/permisos/v1/comprobar' + query({ persona: CAROL, app: 'anuncios', accion: 'leer', cliente: ORPHAN_PROJECT }));
    assert.ok(response.status === 400 || (await response.json()).permitido === false, 'an orphan UUID is refused or denied');
  });
