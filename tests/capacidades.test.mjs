import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { disponibles, leerCatalogo, catalogoEmpaquetado } from '../src/capacidades.mjs';
import { catalogoDeCaja, configDeCaja } from '../src/herramientas.mjs';
import { peticion } from '../public/herramientas/rele.js';
import { createBffServer } from '../src/server.mjs';
import { ClientRegistry } from '../src/clientes.mjs';
import { tokenHash } from '../src/permisos.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';

const SHA = 'a'.repeat(40), OWNER = '00000000-0000-4000-8000-000000000001', USER = '00000000-0000-4000-8000-000000000002', GUEST = '00000000-0000-4000-8000-000000000003';
const MCP_TOKEN = 'mcp-token-para-prueba-123', OTHER_TOKEN = 'otro-token-para-prueba-123';
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
function foto() {
  const cap = { id:'anuncios.totales', version:'1', dueno:'anuncios', contrato:'oiksys-ads.totals.v1', documento:'https://example.test/contrato',
    tipo:'lectura', acceso:'persona', visibilidad:'equipo', estabilidad:'estable', datos_personales:false,
    por_cliente:true, permisos:['anuncios:leer','plane:leer'], puertas:[{ruta:'/internal/secreto'}] };
  return { oiksys_sha:SHA, catalogo:{openapi:'3.1.0',info:{'x-oiksys-catalogo':'oiksys-capacidades.v1'},paths:{
    '/api/anuncios/v1/clients/{client_id}/totals':{get:{operationId:cap.id, summary:'Totales del cliente', 'x-oiksys-capacidad':cap}}
  }} };
}

test('la foto incluida en el build es válida y tiene SHA completo', async () => {
  const empaquetado = await catalogoEmpaquetado();
  assert.match(leerCatalogo(empaquetado).sha, /^[0-9a-f]{40}$/);
  const docker = await readFile(new URL('../deploy/bff/Dockerfile', import.meta.url), 'utf8');
  assert.match(docker, /COPY catalogo\/ catalogo\//);
  const compose = await readFile(new URL('../deploy/bff/compose.yaml', import.meta.url), 'utf8');
  assert.match(compose, /OIKSYS_BFF_CAPACIDADES: \${OIKSYS_BFF_CAPACIDADES:-0}/);
});

test('foto: rechaza formas no públicas y nunca copia puertas internas', () => {
  const f = foto();
  assert.doesNotMatch(JSON.stringify(leerCatalogo(f)), /\/internal\/secreto/);
  const cap = f.catalogo.paths['/api/anuncios/v1/clients/{client_id}/totals'].get['x-oiksys-capacidad'];
  for (const [key,value] of [['visibilidad','servicio'], ['datos_personales',true], ['permisos',[]], ['version',1], ['dueno','crm']]) {
    const previous = cap[key]; cap[key] = value; assert.throws(() => leerCatalogo(f)); cap[key] = previous;
  }
  f.catalogo.paths['/internal/secreto'] = f.catalogo.paths['/api/anuncios/v1/clients/{client_id}/totals'];
  assert.throws(() => leerCatalogo(f));
});

test('team actions are validated but excluded from the read catalogue', () => {
  const f = foto(), cap = { id: 'anuncios.probar', version: '1', dueno: 'anuncios', contrato: 'synthetic.v1',
    documento: 'https://example.test/contract', tipo: 'accion', acceso: 'persona', visibilidad: 'equipo', estabilidad: 'estable',
    datos_personales: false, por_cliente: false, permisos: ['anuncios:editar'], consumidores: [],
    accion: { vista_previa: true, confirmacion: 'confirm_token', idempotencia: 'Idempotency-Key', deshacer: false,
      auditoria: 'actor', efecto_externo: null } };
  const operation = { operationId: cap.id, summary: 'Probar', 'x-oiksys-capacidad': cap };
  f.catalogo.paths['/api/anuncios/v1/demo'] = { post: operation };
  assert.equal(leerCatalogo(f).capacidades.length, 1);
  const caja = catalogoDeCaja(f);
  assert.equal(caja.get('anuncios.probar@1').tipo, 'accion');
  const config = configDeCaja({ id: USER, nombre: 'demo', titulo: 'Demo', version: '1.0.0', capacidades: [{ id: 'anuncios.probar', version: '1' }] }, caja, { accionesHabilitadas: true });
  assert.equal(peticion(config, { v: 1, id: '1', capacidad: 'anuncios.probar' }, 'https://example.test').respuesta.code, 'caja_fuera_del_manifiesto');
  for (const [key, invalid] of [['vista_previa', false], ['confirmacion', null], ['idempotencia', 'other'], ['auditoria', '']]) {
    const old = cap.accion[key]; cap.accion[key] = invalid;
    assert.throws(() => leerCatalogo(f)); assert.equal(catalogoDeCaja(f).size, 0); cap.accion[key] = old;
  }
  delete f.catalogo.paths['/api/anuncios/v1/demo'];
  cap.dueno = 'eventos';
  f.catalogo.paths['/api/eventos/v1/demo'] = { post: operation };
  assert.throws(() => leerCatalogo(f));
  assert.equal(catalogoDeCaja(f).size, 0);
});

test('filtra por la intersección de permisos en una sola foto y falla cerrado', async () => {
  const A='cl_00000000000000000000000001', B='cl_00000000000000000000000002', tx={};
  const scopes = { anuncios:{todos:false,clientes:[A,B]}, plane:{todos:false,clientes:[B]} };
  const store={ snapshot: async fn => fn(tx), comprobarCatalogo: async (_id, received) => assert.equal(received, tx), clients: async (_id, app, _action, received) => {
    assert.equal(received, tx); return scopes[app];
  }};
  const output=await disponibles(foto(),store,USER);
  assert.deepEqual(output.capacidades[0].alcance,{todos:false,clientes:[B]});
  assert.doesNotMatch(JSON.stringify(output),/\/internal\/secreto/);
  scopes.plane={todos:false,clientes:[]}; assert.deepEqual((await disponibles(foto(),store,USER)).capacidades,[]);
  scopes.plane={todos:true,clientes:[A,B]}; scopes.anuncios={todos:true,clientes:[A,B]};
  assert.deepEqual((await disponibles(foto(),store,USER)).capacidades[0].alcance,{todos:true,clientes:[A,B]});
  scopes.plane={todos:true,clientes:['no-es-cliente']}; await assert.rejects(disponibles(foto(),store,USER));
  store.snapshot=async()=>{throw new Error('sin base');}; await assert.rejects(disponibles(foto(),store,USER));
});

async function bff(t, enabled, getCatalog = async()=>foto()) {
  const db=await testDb(t), tokens=new Map(), now=Date.parse('2026-11-06T10:00:00Z');
  const services = new Map([['mcp', MCP_TOKEN], ['otro', OTHER_TOKEN]].map(([name, token]) => [name, {name, hash:Buffer.from(tokenHash(token),'hex')}]));
  const server=createBffServer({key:randomBytes(32),secret:'s'.repeat(40),ownerIds:[OWNER],matrix,workspace:'demo',dist:await tempDir(t,'catalogo-bff-'),capacidades:enabled,
    permisos:{services}, identity:{isInternalRequest:async()=>true}},
    {db,now:()=>now,catalogo:getCatalog,fetchImpl:async(_url,options)=>{
      const id=tokens.get(options.headers.authorization.slice(7));
      return Response.json({schema_version:'nexo-me.v1',user:{id,display_name:'Persona'},workspace:{slug:'demo',role:id===GUEST?5:15},projects:[]});
    }});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
  for (const id of [OWNER,USER]) await server.roleStore.seen({id,display_name:'Persona',is_guest:false});
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)",[USER,OWNER]);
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

test('BFF HTTP: flag, sesión, invitado, alcance, revocación y error de permisos', async t => {
  const off=await bff(t,false); assert.equal((await fetch(off.base+'/api/capacidades/v1')).status,404);
  const f=await bff(t,true); assert.equal((await fetch(f.base+'/api/capacidades/v1')).status,401);
  assert.equal((await f.as(GUEST)).status,403); assert.equal((await f.as(USER,'/api/capacidades/v1?x=1')).status,400);
  const response=await f.as(USER); assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'private, no-store');
  const body=await response.json(); assert.equal(body.catalogo_sha,SHA); assert.deepEqual(body.capacidades[0].alcance,{todos:false,clientes:[f.B]});
  await f.put([{kind:'persona',user_id:USER,app:'plane',action:'leer',clients:[]}]);
  assert.deepEqual((await (await f.as(USER)).json()).capacidades,[]);
  f.server.permisosStore.clients=async()=>{throw new Error('sin registro');};
  assert.equal((await f.as(USER)).status,503);
});

test('descubrimiento interno comparte cálculo y solo admite MCP', async t => {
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


test('catálogo vacío: la base de permisos y registro se leen y fallan cerrado', async t => {
  const empty=()=>{const f=foto();f.catalogo.paths={};return f;};
  const ok=await bff(t,true,async()=>empty());
  assert.deepEqual((await (await ok.as(USER)).json()).capacidades,[]);
  const badPermisos=await bff(t,true,async()=>empty());
  await badPermisos.db.run('ALTER TABLE permisos_persona RENAME TO permisos_persona_inaccesible');
  assert.equal((await badPermisos.as(USER)).status,503);
  const badRegistro=await bff(t,true,async()=>empty());
  await badRegistro.db.run('ALTER TABLE oiksys_client_registry RENAME TO oiksys_client_registry_inaccesible');
  assert.equal((await badRegistro.as(USER)).status,503);
});

test('alcance ilegible responde 503 sin cambiar la denegación de permisos.v1', async t => {
  const f=await bff(t,true);
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='plane' AND action='leer'", ['["no-es-un-id"]',USER]);
  assert.equal((await f.server.permisosStore.check(USER,'plane','leer')).permitido,false);
  assert.equal((await f.as(USER)).status,503);
  const empty=()=>{const doc=foto();doc.catalogo.paths={};return doc;};
  const g=await bff(t,true,async()=>empty());
  await g.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='plane' AND action='leer'", ['["no-es-un-id"]',USER]);
  assert.equal((await g.as(USER)).status,503);
});

test('plantilla de rol ilegible también falla cerrado', async t => {
  const f=await bff(t,true);
  await f.put([{kind:'rol',role:'paid',app:'crm',action:'leer',clients:'*'}]);
  await f.db.run("UPDATE permisos_rol SET clients=$1 WHERE role='paid' AND app='crm' AND action='leer'", ['["no-es-un-id"]']);
  assert.equal((await f.as(USER)).status,503);
});


test('clientes del BFF: permiso por persona, revocación y fallo cerrado', async t => {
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


test('la capacidad del BFF pasa por el catálogo de la caja y su relé', async () => {
  const spec=JSON.parse(await readFile(new URL('../openapi/bff.v1.json',import.meta.url),'utf8'));
  const path='/api/bff/v1/clientes';
  const doc=foto(); doc.catalogo.paths={ [path]:spec.paths[path] };
  assert.equal(leerCatalogo(doc).capacidades[0].id,'bff.clientes');
  const config=configDeCaja({nombre:'ejemplo',version:'1',capacidades:[{id:'bff.clientes',version:'1'}]},catalogoDeCaja(doc));
  assert.equal(peticion(config,{v:1,id:'1',capacidad:'bff.clientes'},'https://oiksys.example').url,'https://oiksys.example'+path);
  const proxy=await readFile(new URL('../deploy/proxy/Caddyfile',import.meta.url),'utf8');
  assert.match(proxy,/handle \{\s*import bff_proxy\s*\}/);
});


// The snapshot pin tracks the reviewed OikSys catalogue commit.
const OIKSYS_SHA = 'b9f5a2ca212511733ca021c7bbc45b02d8f48348';

test('la foto incorpora encargos y la caja construye sus dos peticiones', async () => {
  const foto = await catalogoEmpaquetado();
  assert.equal(foto.oiksys_sha, OIKSYS_SHA);
  const caja = catalogoDeCaja(foto), ids = ['plane.encargos', 'plane.encargo'];
  const alcance = { anuncios: {todos:true,clientes:[]}, plane: {todos:false,clientes:[]} };
  const store = { snapshot: fn => fn({}), comprobarCatalogo: async () => {}, clients: async (_id, app) => alcance[app] };
  assert.ok(!(await disponibles(foto, store, USER)).capacidades.some(cap => ids.includes(cap.id)));
  alcance.plane = {todos:true,clientes:[]};
  assert.deepEqual((await disponibles(foto, store, USER)).capacidades.filter(cap => ids.includes(cap.id)).map(cap => cap.id), ids);
  const config = configDeCaja({nombre:'ejemplo', version:'1', capacidades:ids.map(id => ({id,version:'1'}))}, caja);
  const client_id = 'cl_00000000000000000000000001', work_item_id = '00000000-0000-4000-8000-000000000001';
  for (const id of ids) {
    assert.ok(leerCatalogo(foto).capacidades.some(cap => cap.id === id));
    const parametros = id === 'plane.encargo' ? {client_id,work_item_id} : {client_id};
    const result = peticion(config, {v:1,id:'1',capacidad:id, params:parametros}, 'https://oiksys.example');
    assert.equal(result.url, `https://oiksys.example/api/anuncios/v1/clients/${client_id}/encargos${id === 'plane.encargo' ? `/${work_item_id}` : ''}`);
    assert.equal(peticion(config, {v:1,id:'2',capacidad:id,params:{...parametros,client_id:'../interno'}}, 'https://oiksys.example').respuesta.status, 400);
  }
});


test('the snapshot offers the Ads team reads only with anuncios:leer, and the box calls the person routes (#843)', async () => {
  const foto = await catalogoEmpaquetado();
  const ids = ['anuncios.totales', 'crm.resultados'];
  const alcance = { anuncios: {todos:false,clientes:[]}, plane: {todos:true,clientes:[]} };
  const store = { snapshot: fn => fn({}), comprobarCatalogo: async () => {}, clients: async (_id, app) => alcance[app] };
  assert.ok(!(await disponibles(foto, store, USER)).capacidades.some(cap => ids.includes(cap.id)));
  alcance.anuncios = {todos:false,clientes:['cl_00000000000000000000000001']};
  assert.deepEqual((await disponibles(foto, store, USER)).capacidades.filter(cap => ids.includes(cap.id)).map(cap => cap.id).sort(), ids);
  const config = configDeCaja({nombre:'ejemplo', version:'1', capacidades:ids.map(id => ({id,version:'1'}))}, catalogoDeCaja(foto));
  const client_id = 'cl_00000000000000000000000001';
  for (const [id, ruta] of [['anuncios.totales', 'totals'], ['crm.resultados', 'crm']]) {
    assert.ok(leerCatalogo(foto).capacidades.some(c => c.id === id));
    const cap = foto.catalogo.paths[`/api/anuncios/v1/clients/{client_id}/${ruta}`].get['x-oiksys-capacidad'];
    assert.deepEqual([cap.id, cap.visibilidad, cap.acceso, cap.estabilidad, cap.permisos], [id, 'equipo', 'persona', 'estable', ['anuncios:leer']]);
    assert.equal(peticion(config, {v:1,id:'1',capacidad:id,params:{client_id}}, 'https://oiksys.example').url,
      `https://oiksys.example/api/anuncios/v1/clients/${client_id}/${ruta}`);
  }
});


test('my permissions over HTTP: own data only, guests 403, fails closed with 503 (#749)', async t => {
  const f = await bff(t, true), path = '/api/bff/v1/my-permissions', OTHER = '00000000-0000-4000-8000-000000000004';
  assert.equal((await fetch(f.base + path)).status, 401);
  assert.equal((await f.as(GUEST, path)).status, 403);
  assert.equal((await f.as(USER, `${path}?persona=${OWNER}`)).status, 400);
  await f.server.roleStore.seen({ id: OTHER, display_name: 'Otra Persona', is_guest: false });
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [OTHER, OWNER]);
  await f.put([{ kind: 'persona', user_id: OTHER, app: 'crm', action: 'leer', clients: [P1] }, { kind: 'persona', user_id: OTHER, app: 'mcp', action: 'leer', clients: '*' }]);
  const scope = (body, app, action) => body.apps.find(a => a.id === app).actions[action];
  const response = await f.as(USER, path);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const mine = await response.json(), other = await (await f.as(OTHER, path)).json();
  assert.equal(mine.schema_version, 'oiksys.bff-my-permissions.v1');
  assert.deepEqual(mine.apps.map(a => a.id), ['plane', 'anuncios', 'crm', 'tableros', 'mcp', 'reception']);
  // Two people, each sees only their own grants.
  assert.deepEqual(scope(mine, 'anuncios', 'leer'), { all: false, clients: [f.A, f.B].sort() });
  assert.deepEqual(scope(mine, 'plane', 'leer'), { all: false, clients: [f.B] });
  assert.deepEqual([scope(mine, 'crm', 'leer'), scope(mine, 'mcp', 'leer')], [{ all: false, clients: [] }, { all: false, clients: [] }]);
  assert.deepEqual([scope(other, 'crm', 'leer'), scope(other, 'mcp', 'leer')], [{ all: false, clients: [f.A] }, { all: true, clients: [] }]);
  assert.deepEqual([scope(other, 'anuncios', 'leer'), scope(other, 'plane', 'leer')], [{ all: false, clients: [] }, { all: false, clients: [] }]);
  // No names, emails, person ids (their own included), role or grant source.
  for (const body of [mine, other])
    assert.doesNotMatch(JSON.stringify(body), new RegExp(`${USER}|${OTHER}|${OWNER}|Persona|@|paid|admin|role|user_id|fuente|source`, 'i'));
  // Revocation shows at once; an unreadable exception or table is 503, never an assumed grant.
  await f.put([{ kind: 'persona', user_id: USER, app: 'anuncios', action: 'leer', clients: [] }]);
  assert.deepEqual(scope(await (await f.as(USER, path)).json(), 'anuncios', 'leer'), { all: false, clients: [] });
  await f.db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='plane' AND action='leer'", ['["ilegible"]', USER]);
  assert.equal((await f.as(USER, path)).status, 503);
  assert.equal((await f.as(OTHER, path)).status, 200, 'another person is not affected');
  await f.db.run('ALTER TABLE permisos_persona RENAME TO permisos_persona_inaccesible');
  assert.equal((await f.as(OTHER, path)).status, 503);
});


test('the self-reads are team reads in the catalogue and the box builds their requests (#749)', async () => {
  const spec = JSON.parse(await readFile(new URL('../openapi/bff.v1.json', import.meta.url), 'utf8'));
  const own = { 'bff.my-tools': '/api/bff/v1/my-tools', 'bff.my-permissions': '/api/bff/v1/my-permissions' };
  const doc = foto(); doc.catalogo.paths = Object.fromEntries(Object.values(own).map(path => [path, spec.paths[path]]));
  assert.deepEqual(leerCatalogo(doc).capacidades.map(c => [c.id, c.permisos, c.por_cliente]), Object.keys(own).map(id => [id, [], false]));
  // Listed for any team person, with no permission at all, and with no client scope to intersect.
  const store = { snapshot: fn => fn({}), comprobarCatalogo: async () => {}, clients: async () => assert.fail('no permission to check'),
    check: async () => assert.fail('no permission to check') };
  const listed = (await disponibles(doc, store, USER)).capacidades;
  assert.deepEqual(listed.map(c => [c.id, c.alcance]), Object.keys(own).map(id => [id, { todos: true, clientes: [] }]));
  store.comprobarCatalogo = async () => { throw new Error('sin permisos'); };
  await assert.rejects(disponibles(doc, store, USER));
  const config = configDeCaja({ nombre: 'ejemplo', version: '1', capacidades: Object.keys(own).map(id => ({ id, version: '1' })) }, catalogoDeCaja(doc));
  for (const [id, path] of Object.entries(own))
    assert.equal(peticion(config, { v: 1, id: '1', capacidad: id }, 'https://oiksys.example').url, 'https://oiksys.example' + path);
  // persona still needs a permission; propio can have neither a permission nor a client scope.
  const cap = doc.catalogo.paths[own['bff.my-tools']].get['x-oiksys-capacidad'];
  for (const change of [{ permisos: ['anuncios:leer'] }, { por_cliente: true }, { acceso: 'persona' }, { datos_personales: true }]) {
    const previous = { ...cap }; Object.assign(cap, change);
    assert.throws(() => leerCatalogo(doc), /catalogo_invalido/, JSON.stringify(change));
    Object.keys(cap).forEach(k => delete cap[k]); Object.assign(cap, previous);
  }
  assert.equal(leerCatalogo(doc).capacidades.length, 2);
});


test('the snapshot offers the self-reads to any team person with no permission, and the box calls them (#749)', async () => {
  const foto = await catalogoEmpaquetado();
  const own = { 'bff.my-tools': '/api/bff/v1/my-tools', 'bff.my-permissions': '/api/bff/v1/my-permissions', 'bff.my-clients': '/api/bff/v1/my-clients', 'bff.my-pieces': '/api/bff/v1/my-pieces' };
  for (const [id, path] of Object.entries(own)) {
    const cap = foto.catalogo.paths[path].get['x-oiksys-capacidad'];
    assert.deepEqual([cap.id, cap.acceso, cap.permisos, cap.por_cliente, cap.visibilidad, cap.datos_personales], [id, 'propio', [], false, 'equipo', false]);
  }
  // No grant at all: the self-reads are still listed, the permission reads are not.
  const store = { snapshot: fn => fn({}), comprobarCatalogo: async () => {},
    clients: async () => ({ todos: false, clientes: [] }), check: async () => ({ permitido: false }) };
  const listed = (await disponibles(foto, store, USER)).capacidades;
  assert.deepEqual(listed.map(c => c.id).sort(), Object.keys(own).sort());
  assert.ok(listed.every(c => c.alcance.todos === true && c.alcance.clientes.length === 0));
  const config = configDeCaja({ nombre: 'ejemplo', version: '1', capacidades: Object.keys(own).map(id => ({ id, version: '1' })) }, catalogoDeCaja(foto));
  for (const [id, path] of Object.entries(own))
    assert.equal(peticion(config, { v: 1, id: '1', capacidad: id }, 'https://oiksys.example').url, 'https://oiksys.example' + path);
});
