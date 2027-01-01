import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { availableCapabilities, readCatalogue, packagedCatalogue, packagedFrom } from '../src/capabilities.mjs';
import { readBoxCatalogue, boxConfig } from '../src/tools.mjs';
import { readRequest } from '../public/herramientas/rele.js';
import { createBffServer } from '../src/server.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { tokenHash } from '../src/permissions.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';
import { wholeList } from '../test-support/whole-list.mjs';

const SHA = 'a'.repeat(40), OWNER = '00000000-0000-4000-8000-000000000001', USER = '00000000-0000-4000-8000-000000000002', GUEST = '00000000-0000-4000-8000-000000000003';
const MCP_TOKEN = 'mcp-token-para-prueba-123', OTHER_TOKEN = 'otro-token-para-prueba-123';
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
function snapshot() {
  const cap = { id:'anuncios.totales', version:'1', dueno:'anuncios', contrato:'oiksys-ads.totals.v1', documento:'https://example.test/contrato',
    tipo:'lectura', acceso:'persona', visibilidad:'equipo', estabilidad:'estable', datos_personales:false,
    por_cliente:true, permisos:['anuncios:leer','plane:leer'], puertas:[{ruta:'/internal/secreto'}] };
  return { oiksys_sha:SHA, catalogo:{openapi:'3.1.0',info:{'x-oiksys-catalogo':'oiksys-capacidades.v1'},paths:{
    '/api/anuncios/v1/clients/{client_id}/totals':{get:{operationId:cap.id, summary:'Totales del cliente', 'x-oiksys-capacidad':cap}}
  }} };
}

test('the snapshot included in the build is valid and has a complete SHA', async () => {
  const packaged = await packagedCatalogue();
  assert.match(readCatalogue(packaged).sha, /^[0-9a-f]{40}$/);
});

test('snapshot: rejects forms that are not public and never copies internal doors', () => {
  const f = snapshot();
  assert.doesNotMatch(JSON.stringify(readCatalogue(f)), /\/internal\/secreto/);
  const cap = f.catalogo.paths['/api/anuncios/v1/clients/{client_id}/totals'].get['x-oiksys-capacidad'];
  for (const [key,value] of [['visibilidad','servicio'], ['datos_personales',true], ['permisos',[]], ['version',1], ['dueno','crm']]) {
    const previous = cap[key]; cap[key] = value; assert.throws(() => readCatalogue(f)); cap[key] = previous;
  }
  f.catalogo.paths['/internal/secreto'] = f.catalogo.paths['/api/anuncios/v1/clients/{client_id}/totals'];
  assert.throws(() => readCatalogue(f));
});

test('team actions are validated but excluded from the read catalogue', () => {
  const f = snapshot(), cap = { id: 'anuncios.probar', version: '1', dueno: 'anuncios', contrato: 'synthetic.v1',
    documento: 'https://example.test/contract', tipo: 'accion', acceso: 'persona', visibilidad: 'equipo', estabilidad: 'estable',
    datos_personales: false, por_cliente: false, permisos: ['anuncios:editar'], consumidores: [],
    accion: { vista_previa: true, confirmacion: 'confirm_token', idempotencia: 'Idempotency-Key', deshacer: false,
      auditoria: 'actor', efecto_externo: null } };
  const operation = { operationId: cap.id, summary: 'Probar', 'x-oiksys-capacidad': cap };
  f.catalogo.paths['/api/anuncios/v1/demo'] = { post: operation };
  assert.equal(readCatalogue(f).capacidades.length, 1);
  const box = readBoxCatalogue(f);
  assert.equal(box.get('anuncios.probar@1').tipo, 'accion');
  const config = boxConfig({ id: USER, nombre: 'demo', titulo: 'Demo', version: '1.0.0', capacidades: [{ id: 'anuncios.probar', version: '1' }] }, box, { actionsEnabled: true });
  assert.equal(readRequest(config, { v: 1, id: '1', capacidad: 'anuncios.probar' }, 'https://example.test').answer.code, 'caja_fuera_del_manifiesto');
  for (const [key, invalid] of [['vista_previa', false], ['confirmacion', null], ['idempotencia', 'other'], ['auditoria', '']]) {
    const old = cap.accion[key]; cap.accion[key] = invalid;
    assert.throws(() => readCatalogue(f)); assert.equal(readBoxCatalogue(f).size, 0); cap.accion[key] = old;
  }
  delete f.catalogo.paths['/api/anuncios/v1/demo'];
  cap.dueno = 'eventos';
  f.catalogo.paths['/api/eventos/v1/demo'] = { post: operation };
  assert.throws(() => readCatalogue(f));
  assert.equal(readBoxCatalogue(f).size, 0);
});

test('filters by the intersection of permissions in a single snapshot and fails closed', async () => {
  const A='cl_00000000000000000000000001', B='cl_00000000000000000000000002', tx={};
  const scopes = { anuncios:{todos:false,clientes:[A,B]}, plane:{todos:false,clientes:[B]} };
  const store={ snapshot: async fn => fn(tx), checkCatalogue: async (_id, received) => assert.equal(received, tx), clients: async (_id, app, _action, received) => {
    assert.equal(received, tx); return scopes[app];
  }};
  const output=await availableCapabilities(snapshot(),store,USER);
  assert.deepEqual(output.capacidades[0].alcance,{todos:false,clientes:[B]});
  assert.doesNotMatch(JSON.stringify(output),/\/internal\/secreto/);
  scopes.plane={todos:false,clientes:[]}; assert.deepEqual((await availableCapabilities(snapshot(),store,USER)).capacidades,[]);
  scopes.plane={todos:true,clientes:[A,B]}; scopes.anuncios={todos:true,clientes:[A,B]};
  assert.deepEqual((await availableCapabilities(snapshot(),store,USER)).capacidades[0].alcance,{todos:true,clientes:[A,B]});
  scopes.plane={todos:true,clientes:['no-es-cliente']}; await assert.rejects(availableCapabilities(snapshot(),store,USER));
  store.snapshot=async()=>{throw new Error('no database');}; await assert.rejects(availableCapabilities(snapshot(),store,USER));
});

async function bff(t, enabled, getCatalog = async()=>snapshot()) {
  const db=await testDb(t), tokens=new Map(), now=Date.parse('2026-11-06T10:00:00Z');
  const services = new Map([['mcp', MCP_TOKEN], ['otro', OTHER_TOKEN]].map(([name, token]) => [name, {name, hash:Buffer.from(tokenHash(token),'hex')}]));
  const server=createBffServer({key:randomBytes(32),secret:'s'.repeat(40),ownerIds:[OWNER],matrix,workspace:'demo',dist:await tempDir(t,'catalogo-bff-'),capabilities:enabled,
    permissions: {services}, identity:{isInternalRequest:async()=>true}},
    {db,now:()=>now,catalogue:getCatalog,fetchImpl:async(_url,options)=>{
      const id=tokens.get(options.headers.authorization.slice(7));
      return Response.json({schema_version:'nexo-me.v1',user:{id,display_name:'Persona'},workspace:{slug:'demo',role:id===GUEST?5:15},projects:[]});
    }});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
  for (const id of [OWNER,USER]) await server.roleStore.seen({id,display_name:'Persona',is_guest:false});
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)",[USER,OWNER]);
  await wholeList(db,{roles:['paid']});
  const registry=new ClientRegistry(db,()=>now), a=await registry.create(OWNER,{name:'A',plane_project_id:P1},async()=>true), b=await registry.create(OWNER,{name:'B',plane_project_id:P2},async()=>true);
  const store=server.permisosStore, owner={id:OWNER,is_owner:true,role:'admin',can_manage_roles:true};
  const authorized=tx=>server.roleStore.effective({id:OWNER,is_guest:false},tx);
  async function put(changes) { const {version}=(await store.read(owner)).body; assert.equal((await store.update(owner,{version,changes},authorized)).status,200); }
  await put([{kind:'persona',user_id:USER,app:'anuncios',action:'leer',clients:[P1,P2]},{kind:'persona',user_id:USER,app:'plane',action:'leer',clients:[P2]}]);
  const base=`http://127.0.0.1:${server.address().port}`;
  async function as(id,path='/api/capacidades/v1') {
    const token=randomUUID();tokens.set(token,id);
    const session=await server.sessionStore.create({access_token:token,refresh_token:'r',expires_at:now+3600000,scope:'nexo',user:{id}});
    return fetch(base+path,{headers:{cookie:`__Host-nexo=${session.cookie}`}});
  }
  return {db,server,base,as,put,A:a.id,B:b.id};
}

test('BFF over HTTP: flag, session, guest, scope, revocation and permissions error', async t => {
  const off=await bff(t,false); assert.equal((await fetch(off.base+'/api/capacidades/v1')).status,404);
  const f=await bff(t,true); assert.equal((await fetch(f.base+'/api/capacidades/v1')).status,401);
  assert.equal((await f.as(GUEST)).status,403); assert.equal((await f.as(USER,'/api/capacidades/v1?x=1')).status,400);
  const response=await f.as(USER); assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'private, no-store');
  const body=await response.json(); assert.equal(body.catalogo_sha,SHA); assert.deepEqual(body.capacidades[0].alcance,{todos:false,clientes:[f.B]});
  await f.put([{kind:'persona',user_id:USER,app:'plane',action:'leer',clients:[]}]);
  assert.deepEqual((await (await f.as(USER)).json()).capacidades,[]);
  f.server.permisosStore.clients=async()=>{throw new Error('no registry');};
  assert.equal((await f.as(USER)).status,503);
});

test('internal discovery shares the computation and only admits MCP', async t => {
  const path = `/internal/capacidades/v1/personas/${USER}`;
  const call = (f, target=path, token=MCP_TOKEN) => fetch(f.base+target,{headers:{authorization:`Bearer ${token}`}});
  const off = await bff(t,false); assert.equal((await call(off)).status,404);
  const f = await bff(t,true);
  assert.equal((await call(f,path,OTHER_TOKEN)).status,403);
  assert.equal((await call(f,path,'token-invalido-123456')).status,401);
  assert.equal((await call(f,path+'?x=1')).status,400);
  assert.equal((await call(f,`/internal/capacidades/v1/personas/${randomUUID()}`)).status,404);
  await f.as(GUEST);
  assert.equal((await call(f,`/internal/capacidades/v1/personas/${GUEST}`)).status,404);
  const internal = await call(f), external = await f.as(USER);
  assert.equal(internal.status,200); assert.equal(internal.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await internal.json(),await external.json());
  await f.db.run('ALTER TABLE permisos_persona RENAME TO permisos_persona_inaccesible');
  assert.equal((await call(f)).status,503);
});


test('empty catalogue: the permissions and the registry are read all the same, and fail closed', async t => {
  const empty=()=>{const f=snapshot();f.catalogo.paths={};return f;};
  const ok=await bff(t,true,async()=>empty());
  assert.deepEqual((await (await ok.as(USER)).json()).capacidades,[]);
  const badPermissions=await bff(t,true,async()=>empty());
  await badPermissions.db.run('ALTER TABLE permisos_persona RENAME TO permisos_persona_inaccesible');
  assert.equal((await badPermissions.as(USER)).status,503);
  const badRegistry=await bff(t,true,async()=>empty());
  await badRegistry.db.run('ALTER TABLE oiksys_client_registry RENAME TO oiksys_client_registry_inaccesible');
  assert.equal((await badRegistry.as(USER)).status,503);
});

test('an unreadable scope is a no, as in permisos.v1; an unreadable list of clients answers 503', async t => {
  const f=await bff(t,true);
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='plane' AND action='leer'", ['["no-es-un-id"]',USER]);
  assert.equal((await f.server.permisosStore.check(USER,'plane','leer')).permitido,false);
  assert.deepEqual((await (await f.as(USER)).json()).capacidades,[]);
  const spoil=g=>g.db.run("INSERT INTO permisos_persona VALUES ($2,'clientes','leer',$1,$3,0) ON CONFLICT (user_id,app,action) DO UPDATE SET clients=excluded.clients", ['["no-es-un-id"]',USER,OWNER]);
  await spoil(f);
  assert.equal((await f.as(USER)).status,503);
  const empty=()=>{const doc=snapshot();doc.catalogo.paths={};return doc;};
  const g=await bff(t,true,async()=>empty());
  await spoil(g);
  assert.equal((await g.as(USER)).status,503);
});

test('an unreadable role template is a no, and the rest of what the role gives goes on', async t => {
  const f=await bff(t,true), before=await (await f.as(USER)).json();
  await f.put([{kind:'rol',role:'paid',app:'crm',action:'leer',clients:'*'}]);
  await f.db.run("UPDATE permisos_rol SET clients=$1 WHERE role='paid' AND app='crm' AND action='leer'", ['["no-es-un-id"]']);
  assert.ok(before.capacidades.length);
  assert.deepEqual(await (await f.as(USER)).json(),before);
});


test('clients of the BFF: permission by person, revocation and closed failure', async t => {
  const f=await bff(t,true), path='/api/bff/v1/clientes';
  assert.equal((await fetch(f.base+path)).status,401);
  assert.equal((await f.as(GUEST,path)).status,403);
  await f.put([{kind:'persona',user_id:USER,app:'anuncios',action:'leer',clients:[P1]}]);
  const r=await f.as(USER,path); assert.equal(r.status,200); assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await r.json(),{schema_version:'oiksys.bff-clientes.v1',clients:[{id:f.A,name:'A'}]});
  await f.put([{kind:'persona',user_id:USER,app:'anuncios',action:'leer',clients:[]}]);
  assert.deepEqual((await (await f.as(USER,path)).json()).clients,[]);
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='anuncios' AND action='leer'",['["ilegible"]',USER]);
  assert.equal((await f.as(USER,path)).status,503);
});


test('the capability of the BFF goes through the catalogue of the box and its relay', async () => {
  const spec=JSON.parse(await readFile(new URL('../openapi/bff.v1.json',import.meta.url),'utf8'));
  const path='/api/bff/v1/clientes';
  const doc=snapshot(); doc.catalogo.paths={ [path]:spec.paths[path] };
  assert.equal(readCatalogue(doc).capacidades[0].id,'bff.clientes');
  const config=boxConfig({nombre:'ejemplo',version:'1',capacidades:[{id:'bff.clientes',version:'1'}]},readBoxCatalogue(doc));
  assert.equal(readRequest(config,{v:1,id:'1',capacidad:'bff.clientes'},'https://oiksys.example').url,'https://oiksys.example'+path);
});


// The catalogue of the example installation is a sample: it is not pinned to any commit.
const SAMPLE_SHA = '0'.repeat(40);

test('the snapshot includes the work requests of Plane (plane.encargos) and the box builds its two requests', async () => {
  const snapshot = await packagedCatalogue();
  assert.equal(snapshot.oiksys_sha, SAMPLE_SHA);
  const box = readBoxCatalogue(snapshot), ids = ['plane.encargos', 'plane.encargo'];
  const scope = { anuncios: {todos:true,clientes:[]}, plane: {todos:false,clientes:[]} };
  const store = { snapshot: fn => fn({}), checkCatalogue: async () => {}, clients: async (_id, app) => scope[app] };
  assert.ok(!(await availableCapabilities(snapshot, store, USER)).capacidades.some(cap => ids.includes(cap.id)));
  scope.plane = {todos:true,clientes:[]};
  assert.deepEqual((await availableCapabilities(snapshot, store, USER)).capacidades.filter(cap => ids.includes(cap.id)).map(cap => cap.id), ids);
  const config = boxConfig({nombre:'ejemplo', version:'1', capacidades:ids.map(id => ({id,version:'1'}))}, box);
  const client_id = 'cl_00000000000000000000000001', work_item_id = '00000000-0000-4000-8000-000000000001';
  for (const id of ids) {
    assert.ok(readCatalogue(snapshot).capacidades.some(cap => cap.id === id));
    const parameters = id === 'plane.encargo' ? {client_id,work_item_id} : {client_id};
    const result = readRequest(config, {v:1,id:'1',capacidad:id, params:parameters}, 'https://oiksys.example');
    assert.equal(result.url, `https://oiksys.example/api/anuncios/v1/clients/${client_id}/encargos${id === 'plane.encargo' ? `/${work_item_id}` : ''}`);
    assert.equal(readRequest(config, {v:1,id:'2',capacidad:id,params:{...parameters,client_id:'../interno'}}, 'https://oiksys.example').answer.status, 400);
  }
});


test('the snapshot offers the Ads team reads only with anuncios:leer, and the box calls the person routes', async () => {
  const snapshot = await packagedCatalogue();
  const ids = ['anuncios.totales', 'crm.resultados'];
  const scope = { anuncios: {todos:false,clientes:[]}, plane: {todos:true,clientes:[]} };
  const store = { snapshot: fn => fn({}), checkCatalogue: async () => {}, clients: async (_id, app) => scope[app] };
  assert.ok(!(await availableCapabilities(snapshot, store, USER)).capacidades.some(cap => ids.includes(cap.id)));
  scope.anuncios = {todos:false,clientes:['cl_00000000000000000000000001']};
  assert.deepEqual((await availableCapabilities(snapshot, store, USER)).capacidades.filter(cap => ids.includes(cap.id)).map(cap => cap.id).sort(), ids);
  const config = boxConfig({nombre:'ejemplo', version:'1', capacidades:ids.map(id => ({id,version:'1'}))}, readBoxCatalogue(snapshot));
  const client_id = 'cl_00000000000000000000000001';
  for (const [id, path] of [['anuncios.totales', 'totals'], ['crm.resultados', 'crm']]) {
    assert.ok(readCatalogue(snapshot).capacidades.some(c => c.id === id));
    const cap = snapshot.catalogo.paths[`/api/anuncios/v1/clients/{client_id}/${path}`].get['x-oiksys-capacidad'];
    assert.deepEqual([cap.id, cap.visibilidad, cap.acceso, cap.estabilidad, cap.permisos], [id, 'equipo', 'persona', 'estable', ['anuncios:leer']]);
    assert.equal(readRequest(config, {v:1,id:'1',capacidad:id,params:{client_id}}, 'https://oiksys.example').url,
      `https://oiksys.example/api/anuncios/v1/clients/${client_id}/${path}`);
  }
});


test('my permissions over HTTP: own data only, guests 403, fails closed with 503', async t => {
  const f = await bff(t, true), path = '/api/bff/v1/my-permissions', OTHER = '00000000-0000-4000-8000-000000000004';
  assert.equal((await fetch(f.base + path)).status, 401);
  assert.equal((await f.as(GUEST, path)).status, 403);
  assert.equal((await f.as(USER, `${path}?persona=${OWNER}`)).status, 400);
  await f.server.roleStore.seen({ id: OTHER, display_name: 'Otra Persona', is_guest: false });
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [OTHER, OWNER]);
  await f.put([{ kind: 'persona', user_id: OTHER, app: 'crm', action: 'leer', clients: [P1] }, { kind: 'persona', user_id: OTHER, app: 'mcp', action: 'editar', clients: '*' }]);
  const scope = (body, app, action) => body.apps.find(a => a.id === app).actions[action];
  const response = await f.as(USER, path);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const mine = await response.json(), other = await (await f.as(OTHER, path)).json();
  assert.equal(mine.schema_version, 'oiksys.bff-my-permissions.v1');
  assert.deepEqual(mine.apps.map(a => a.id), ['plane', 'anuncios', 'crm', 'tableros', 'mcp', 'reception', 'clientes', 'context']);
  // Two people, each sees only their own grants.
  assert.deepEqual(scope(mine, 'anuncios', 'leer'), { all: false, clients: [f.A, f.B].sort() });
  assert.deepEqual(scope(mine, 'plane', 'leer'), { all: false, clients: [f.B] });
  assert.deepEqual([scope(mine, 'crm', 'leer'), scope(mine, 'mcp', 'editar')], [{ all: false, clients: [] }, { all: false, clients: [] }]);
  assert.deepEqual([scope(other, 'crm', 'leer'), scope(other, 'mcp', 'editar')], [{ all: false, clients: [f.A] }, { all: true, clients: [] }]);
  assert.deepEqual([scope(other, 'anuncios', 'leer'), scope(other, 'plane', 'leer')], [{ all: false, clients: [] }, { all: false, clients: [] }]);
  // No names, emails, person ids (their own included), role or grant source.
  for (const body of [mine, other])
    assert.doesNotMatch(JSON.stringify(body), new RegExp(`${USER}|${OTHER}|${OWNER}|Persona|@|paid|admin|role|user_id|fuente|source`, 'i'));
  const explain = '/api/bff/v1/profile-permissions';
  assert.equal((await f.as(GUEST, explain)).status, 403);
  assert.equal((await f.as(USER, explain + '?person=' + OTHER)).status, 400);
  const own = await (await f.as(USER, explain)).json(), theirs = await (await f.as(OTHER, explain)).json();
  assert.deepEqual(scope(own, 'plane', 'leer'), { all: false, clients: [f.B], origin: { kind: 'personal', by: 'Persona', at: Date.parse('2026-11-06T10:00:00Z') } });
  assert.deepEqual(scope(own, 'clientes', 'leer').origin, { kind: 'role' });
  assert.equal(scope(own, 'crm', 'leer').origin, undefined);
  assert.equal(scope(theirs, 'crm', 'leer').origin.kind, 'personal');
  assert.doesNotMatch(JSON.stringify(own), new RegExp(`${OWNER}|${OTHER}|Otra Persona|@|paid`));
  await f.db.run('UPDATE identities SET name=$1 WHERE user_id=$2', ['missing@example.test', OWNER]);
  assert.equal(scope(await (await f.as(USER, explain)).json(), 'plane', 'leer').origin.by, null);
  // Revocation shows at once; an unreadable exception is a no and an unreadable table is 503, never an assumed grant.
  await f.put([{ kind: 'persona', user_id: USER, app: 'anuncios', action: 'leer', clients: [] }]);
  assert.deepEqual(scope(await (await f.as(USER, path)).json(), 'anuncios', 'leer'), { all: false, clients: [] });
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='plane' AND action='leer'", ['["ilegible"]', USER]);
  assert.deepEqual(scope(await (await f.as(USER, path)).json(), 'plane', 'leer'), { all: false, clients: [] });
  assert.equal((await f.as(OTHER, path)).status, 200, 'another person is not affected');
  await f.db.run('ALTER TABLE permisos_persona RENAME TO permisos_persona_inaccesible');
  assert.equal((await f.as(OTHER, path)).status, 503);
});


test('the self-reads are team reads in the catalogue and the box builds their requests', async () => {
  const spec = JSON.parse(await readFile(new URL('../openapi/bff.v1.json', import.meta.url), 'utf8'));
  const own = { 'bff.my-tools': '/api/bff/v1/my-tools', 'bff.my-permissions': '/api/bff/v1/my-permissions' };
  const doc = snapshot(); doc.catalogo.paths = Object.fromEntries(Object.values(own).map(path => [path, spec.paths[path]]));
  assert.deepEqual(readCatalogue(doc).capacidades.map(c => [c.id, c.permisos, c.por_cliente]), Object.keys(own).map(id => [id, [], false]));
  // Listed for any team person, with no permission at all, and with no client scope to intersect.
  const store = { snapshot: fn => fn({}), checkCatalogue: async () => {}, clients: async () => assert.fail('no permission to check'),
    check: async () => assert.fail('no permission to check') };
  const listed = (await availableCapabilities(doc, store, USER)).capacidades;
  assert.deepEqual(listed.map(c => [c.id, c.alcance]), Object.keys(own).map(id => [id, { todos: true, clientes: [] }]));
  store.checkCatalogue = async () => { throw new Error('no permissions'); };
  await assert.rejects(availableCapabilities(doc, store, USER));
  const config = boxConfig({ nombre: 'ejemplo', version: '1', capacidades: Object.keys(own).map(id => ({ id, version: '1' })) }, readBoxCatalogue(doc));
  for (const [id, path] of Object.entries(own))
    assert.equal(readRequest(config, { v: 1, id: '1', capacidad: id }, 'https://oiksys.example').url, 'https://oiksys.example' + path);
  // persona still needs a permission; propio can have neither a permission nor a client scope.
  const cap = doc.catalogo.paths[own['bff.my-tools']].get['x-oiksys-capacidad'];
  for (const change of [{ permisos: ['anuncios:leer'] }, { por_cliente: true }, { acceso: 'persona' }, { datos_personales: true }]) {
    const previous = { ...cap }; Object.assign(cap, change);
    assert.throws(() => readCatalogue(doc), /catalogo_invalido/, JSON.stringify(change));
    Object.keys(cap).forEach(k => delete cap[k]); Object.assign(cap, previous);
  }
  assert.equal(readCatalogue(doc).capacidades.length, 2);
});

test('a company with only the portal offers the clients of whoever looks, and a file that cannot be understood, nothing', async t => {
  const folder = await tempDir(t, 'capabilities-'), file = join(folder, 'capabilities.json'), clients = '/api/bff/v1/my-clients', packagedCatalogue = () => packagedFrom(file);
  const offered = async () => [...readBoxCatalogue(await packagedCatalogue()).keys()].sort(), alone = ['bff.my-clients@1', 'bff.my-name@1', 'bff.my-team@1'];
  assert.deepEqual(await offered(), alone, 'as the installer leaves it, without the file');
  assert.equal(readCatalogue(await packagedCatalogue()).capacidades.length, 3);
  await writeFile(file, await readFile(new URL('../deploy/workshop/capabilities.json', import.meta.url)));
  assert.deepEqual(await offered(), alone, 'and with one that has nothing');
  // What it says is what the portal answers.
  const declared = JSON.parse(await readFile(new URL('../openapi/bff.v1.json', import.meta.url), 'utf8')).paths[clients].get, { get } = (await packagedCatalogue()).catalogo.paths[clients];
  assert.deepEqual([get.summary, get['x-oiksys-capacidad']], [declared.summary, declared['x-oiksys-capacidad']]);
  // The one of the installation counts.
  const own = JSON.parse(await readFile(file, 'utf8')); own.catalogo.paths = { [clients]: { get: { ...get, summary: 'Of the installation' } } };
  await writeFile(file, JSON.stringify(own));
  assert.equal((await packagedCatalogue()).catalogo.paths[clients].get.summary, 'Of the installation');
  // Also at another address: said twice, no tool would read anything.
  const there = '/api/bff/v1/clients-of-mine'; own.catalogo.paths = { [there]: { get } }; await writeFile(file, JSON.stringify(own));
  assert.deepEqual([await offered(), Object.keys((await packagedCatalogue()).catalogo.paths).includes(clients)], [alone, false]);
  assert.equal(readCatalogue(await packagedCatalogue()).capacidades.find(({ id }) => id === 'bff.my-clients').ruta, there);
  await writeFile(file, '{ half');
  await assert.rejects(packagedCatalogue());
});

test('the snapshot offers the self-reads to any team person with no permission, and the box calls them', async () => {
  const snapshot = await packagedCatalogue();
  const own = { 'bff.my-tools': '/api/bff/v1/my-tools', 'bff.my-permissions': '/api/bff/v1/my-permissions', 'bff.my-clients': '/api/bff/v1/my-clients', 'bff.my-pieces': '/api/bff/v1/my-pieces' };
  for (const [id, path] of Object.entries(own)) {
    const cap = snapshot.catalogo.paths[path].get['x-oiksys-capacidad'];
    assert.deepEqual([cap.id, cap.acceso, cap.permisos, cap.por_cliente, cap.visibilidad, cap.datos_personales], [id, 'propio', [], false, 'equipo', false]);
  }
  // No grant at all: the self-reads are still listed, the permission reads are not.
  const store = { snapshot: fn => fn({}), checkCatalogue: async () => {},
    clients: async () => ({ todos: false, clientes: [] }), check: async () => ({ permitido: false }) };
  const listed = (await availableCapabilities(snapshot, store, USER)).capacidades;
  // The two of names are added by the portal. In the file of an installation, a version of before would refuse all of it.
  const names = ['bff.my-name', 'bff.my-team'], file = JSON.parse(await readFile(new URL('../deploy/example/capabilities.json', import.meta.url), 'utf8'));
  assert.deepEqual(listed.map(c => c.id).sort(), [...Object.keys(own), ...names].sort());
  assert.equal(JSON.stringify(file).includes('"datos_personales":true'), false);
  const spec = JSON.parse(await readFile(new URL('../openapi/bff.v1.json', import.meta.url), 'utf8'));
  for (const name of names) {
    const { get } = snapshot.catalogo.paths['/api/' + name.replace('.', '/v1/')], declared = spec.paths['/api/' + name.replace('.', '/v1/')].get;
    assert.deepEqual([get.summary, get['x-oiksys-capacidad']], [declared.summary, declared['x-oiksys-capacidad']]);
    assert.ok(readBoxCatalogue(snapshot).has(name + '@1'));
  }
  assert.ok(listed.every(c => c.alcance.todos === true && c.alcance.clientes.length === 0));
  const config = boxConfig({ nombre: 'ejemplo', version: '1', capacidades: Object.keys(own).map(id => ({ id, version: '1' })) }, readBoxCatalogue(snapshot));
  for (const [id, path] of Object.entries(own))
    assert.equal(readRequest(config, { v: 1, id: '1', capacidad: id }, 'https://oiksys.example').url, 'https://oiksys.example' + path);
});
