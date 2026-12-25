import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { bff, publicar, manifiesto } from '../test-support/herramientas.mjs';
import { PUBLIC_ORIGIN } from '../src/oauth-client.mjs';
import { PermisosStore } from '../src/permisos.mjs';
import { RoleStore } from '../src/roles.mjs';
import { testDb } from '../test-support/pg.mjs';

const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url), 'utf8'));
const OWNER='00000000-0000-4000-8000-000000000001', ANA='00000000-0000-4000-8000-000000000002',
  BEA='00000000-0000-4000-8000-000000000003', GUEST='00000000-0000-4000-8000-000000000004';
const TOOL_NAME='resumen-clientes', OTHER_NAME='otra-herramienta', TOOL='11111111-1111-4111-8111-111111111111', OTHER='22222222-2222-4222-8222-222222222222';
const registry={publicadas:async()=>[{id:TOOL,nombre:TOOL_NAME,titulo:'Resumen',publicacion:{nivel:'general'}},
  {id:OTHER,nombre:OTHER_NAME,titulo:'Otra',publicacion:{nivel:'grupo',roles:['paid']}}]};

async function setup(t) {
  const db=await testDb(t), roles=new RoleStore(db,matrix,[OWNER]);
  const store=new PermisosStore(db,matrix,roles,()=>1000);
  await db.run("INSERT INTO tool_registry VALUES ($1,$2,'Resumen','active'),($3,$4,'Otra','active')", [TOOL, TOOL_NAME, OTHER, OTHER_NAME]);
  for (const [id,guest] of [[OWNER,false],[ANA,false],[BEA,false],[GUEST,true]]) await roles.seen({id,display_name:'Persona',is_guest:guest});
  for (const id of [ANA,BEA]) await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)",[id,OWNER]);
  const owner={id:OWNER,is_owner:true,role:'admin',can_manage_roles:true};
  const authorized=tx=>roles.effective({id:OWNER,is_guest:false},tx);
  async function put(changes, source=registry) {
    const {version}=(await store.read(owner)).body;
    return store.update(owner,{version,changes},authorized,source);
  }
  return {db,roles,store,owner,authorized,put};
}
const role=(value,tool=TOOL)=>({kind:'rol',role:'paid',herramienta:tool,action:'usar',permitido:value});
const person=(id,value,tool=TOOL)=>({kind:'persona',user_id:id,herramienta:tool,action:'usar',permitido:value});

test('use per tool: it denies by default, inherits and applies the exception by person', async t=>{
  const f=await setup(t), allowed=(id,tool=TOOL)=>f.store.puedeUsarHerramienta(id,tool);
  assert.equal(await allowed(ANA),false); assert.equal(await allowed(GUEST),false);
  assert.equal((await f.put([role(true)])).status,200);
  assert.equal(await allowed(ANA),true); assert.equal(await allowed(BEA),true); assert.equal(await allowed(ANA,OTHER),false);
  assert.equal((await f.put([person(ANA,false)])).status,200);
  assert.equal(await allowed(ANA),false); assert.equal(await allowed(BEA),true);
  assert.equal((await f.put([person(ANA,null)])).status,200); assert.equal(await allowed(ANA),true);
  assert.equal((await f.put([role(null),person(ANA,true)])).status,200);
  assert.equal(await allowed(ANA),true); assert.equal(await allowed(BEA),false);
  assert.equal(await allowed(ANA,'INVALIDO'),false);
  await f.db.run("INSERT INTO oiksys_users (id,plane_user_id,status,created) VALUES ($1,$1,'disabled',0)",[ANA]);
  assert.equal(await allowed(ANA),false);
});

test('administration: a single catalogue, atomic writes and audit/versions', async t=>{
  const f=await setup(t), before=(await f.store.read(f.owner)).body;
  assert.ok(!Object.hasOwn(before,'herramientas'), 'without a registry the existing panel does not break');
  const read=(await f.store.read(f.owner,registry)).body;
  assert.deepEqual(read.herramientas.map(x=>x.nombre),[OTHER_NAME,TOOL_NAME]);
  await f.db.run("UPDATE tool_registry SET title='Pending title' WHERE id=$1", [TOOL]);
  assert.equal((await f.store.read(f.owner,registry)).body.herramientas.find(tool=>tool.id === TOOL).titulo, 'Resumen');
  assert.deepEqual(read.herramientas_roles,{}); assert.deepEqual(read.herramientas_personas,{});
  const changes=[role(true),person(ANA,false),{kind:'rol',role:'paid',app:'anuncios',action:'leer',clients:'*'}];
  assert.equal((await f.put(changes)).status,200);
  const after=(await f.store.read(f.owner,registry)).body;
  assert.equal(after.version,before.version+3); assert.equal(after.herramientas_roles.paid[TOOL],true);
  assert.equal(after.herramientas_personas[ANA][TOOL],false); assert.equal(after.templates.paid.anuncios.leer,'*');
  const audit=await f.db.query("SELECT app,action,previous_clients,new_clients FROM permisos_audit WHERE action='usar' ORDER BY id");
  assert.deepEqual(audit.map(a=>[a.app,a.action,a.previous_clients,a.new_clients]),[[`herramientas:${TOOL}`,'usar',null,'true'],[`herramientas:${TOOL}`,'usar',null,'false']]);
  const [{n}]=await f.db.query("SELECT count(*)::int AS n FROM permisos_cambios WHERE tabla LIKE 'permisos_herramientas_%'"); assert.equal(n,2);
  assert.equal((await f.store.update(f.owner,{version:before.version,changes:[role(false)]},f.authorized,registry)).status,409);
  assert.equal((await f.put([role(true),role(false)])).status,400);
  const beforeInvalid=(await f.store.read(f.owner)).body.version;
  assert.equal((await f.put([role(true,'no-publicada'),{kind:'rol',role:'paid',app:'crm',action:'leer',clients:'*'}])).status,400);
  assert.equal((await f.store.read(f.owner)).body.version,beforeInvalid, 'no partial change');
  assert.equal((await f.put([role(true)],null)).status,503);
  await assert.rejects(f.store.read(f.owner,{publicadas:async()=>{throw new Error('no register');}}));
  const personal={publicadas:async()=>[{id:TOOL,nombre:TOOL_NAME,titulo:'Personal',publicacion:{nivel:'personal'}}]};
  const orphaned = (await f.store.read(f.owner,personal)).body;
  assert.ok(orphaned.herramientas.some(item => item.id === TOOL && item.state === 'unpublished'));
  assert.deepEqual(orphaned.herramientas_no_publicadas,[TOOL]);
  assert.equal(orphaned.herramientas_roles.paid[TOOL],true);
  assert.equal(orphaned.herramientas_personas[ANA][TOOL],false);
  assert.equal((await f.put([role(true)],personal)).status,400);
  assert.equal((await f.put([role(null),person(ANA,null)],personal)).status,200);
  assert.deepEqual((await f.store.read(f.owner,personal)).body.herramientas_no_publicadas,[]);
});

test('it does not let an administrator who is not an owner give themselves a permission', async t=>{
  const f=await setup(t), actor={id:ANA,can_manage_roles:true,is_owner:false,role:'paid'};
  const version=(await f.store.read(f.owner)).body.version;
  for (const changes of [[person(ANA,true)],[role(true)]])
    assert.equal((await f.store.update(actor,{version,changes},async()=>actor,registry)).status,403);
  assert.equal((await f.put([person(GUEST,true)])).status,400);
});

test('a failure of the database goes up; a person who has just become a guest keeps no hidden grants', async t=>{
  const f=await setup(t);
  await f.db.run("INSERT INTO oiksys_users (id,plane_user_id,status,created) VALUES ($1,$1,'active',0)",[GUEST]);
  await f.db.run('DELETE FROM identities WHERE user_id=$1',[GUEST]);
  await f.db.run("INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)",[GUEST,TOOL,OWNER]);
  await f.roles.seen({id:GUEST,display_name:'Invitada',is_guest:true});
  assert.deepEqual(await f.db.query('SELECT permitido FROM permisos_herramientas_persona WHERE user_id=$1',[GUEST]),[]);
  assert.equal(await f.store.puedeUsarHerramienta(GUEST,TOOL),false);
  const broken={query:async()=>{throw new Error('no database');}};
  await assert.rejects(f.store.puedeUsarHerramienta(ANA,TOOL,broken));
});


test('an unreadable decision passes the error on instead of denying it in silence', async t => {
  const f=await setup(t), original=f.store.person.bind(f.store);
  f.store.person=async()=>({member_type:'team',role:'paid'});
  await assert.rejects(f.store.puedeUsarHerramienta(ANA,TOOL,{query:async()=>[{permitido:'no-legible'}]}), /permiso_herramienta_invalido/);
  f.store.person=original;
});


test('HTTP: the panel assigns to a person, and the menu and the door respect the permission', async t => {
  const f = await bff(t);
  await publicar(f.raiz, manifiesto(TOOL_NAME));
  const owner = await f.sesion(OWNER), ana = await f.sesion(ANA), bea = await f.sesion(BEA);
  const csrf = (await (await f.pedir('/auth/session', owner)).json()).csrf_token;
  const read = async () => { const r = await f.pedir('/api/admin/permisos', owner); assert.equal(r.status, 200); return r.json(); };
  const write = async (version, changes) => f.pedir('/api/admin/permisos', owner, { method:'PUT', headers: {
    origin:PUBLIC_ORIGIN, 'x-csrf-token':csrf, 'content-type':'application/json' }, body:JSON.stringify({version,changes}) });
  const menu = async cookie => (await (await f.pedir('/api/herramientas/v1', cookie)).json()).herramientas.map(x=>x.nombre);
  let state = await read();
  assert.equal(state.herramientas[0].nombre, TOOL_NAME);
  const httpTool = state.herramientas[0].id;
  assert.deepEqual(state.herramientas_personas, {});
  assert.equal((await f.pedir(`/m/${TOOL_NAME}/`, ana)).status, 404);
  assert.deepEqual(await menu(ana), []);
  assert.equal((await write(state.version, [person(ANA,true,httpTool)])).status, 200);
  state = await read();
  assert.equal(state.herramientas_personas[ANA][httpTool], true);
  assert.deepEqual(await menu(ana), [TOOL_NAME]);
  assert.equal((await f.pedir(`/m/${TOOL_NAME}/`, ana)).status, 200);
  assert.equal((await f.pedir(`/m/${TOOL_NAME}/`, bea)).status, 404);
  assert.equal((await write(state.version, [person(ANA,false,httpTool)])).status, 200);
  assert.equal((await f.pedir(`/m/${TOOL_NAME}/`, ana)).status, 404);
  assert.deepEqual(await menu(ana), []);
  assert.equal((await write(state.version, [person(ANA,true,httpTool)])).status, 409);
});

test('HTTP: with the flag off or the registry out of reach, no change is allowed', async t => {
  const off = await bff(t, { herramientas:false });
  const owner = await off.sesion(OWNER);
  const state = await (await off.pedir('/api/admin/permisos', owner)).json();
  assert.equal(Object.hasOwn(state, 'herramientas'), false);
  const csrf = (await (await off.pedir('/auth/session', owner)).json()).csrf_token;
  const put = await off.pedir('/api/admin/permisos', owner, { method:'PUT', headers: {
    origin:PUBLIC_ORIGIN, 'x-csrf-token':csrf, 'content-type':'application/json' }, body:JSON.stringify({version:state.version,changes:[person(ANA,true)]}) });
  assert.equal(put.status,503);
  const broken = await bff(t);
  const admin = await broken.sesion(OWNER);
  await rm(broken.raiz, {recursive:true});
  assert.equal((await broken.pedir('/api/admin/permisos', admin)).status,503);
  assert.equal((await broken.pedir('/m/resumen-clientes/', admin)).status,503);
  assert.equal((await broken.pedir('/api/herramientas/v1/resumen-clientes', admin)).status,503);
});

test('HTTP: an unreadable table of permissions answers 503 in every door', async t => {
  const f = await bff(t);
  await publicar(f.raiz, manifiesto(TOOL_NAME));
  const ana = await f.sesion(ANA);
  await f.server.db.run('DROP TABLE permisos_herramientas_persona');
  for (const [path, options] of [
    [`/m/${TOOL_NAME}/`, {}],
    [`/m/${TOOL_NAME}/index.html`, { headers: { 'sec-fetch-dest':'iframe', 'sec-fetch-site':'same-origin' } }],
    [`/api/herramientas/v1/${TOOL_NAME}`, {}],
    ['/api/herramientas/v1', {}],
  ]) assert.equal((await f.pedir(path, ana, options)).status, 503, path);
});

test('unmatched legacy grants remain visible, grant nothing and can be removed', async t => {
  const f = await setup(t), name = 'old/name';
  await f.db.run("INSERT INTO legacy_tool_role_grants VALUES ('paid',$1,true,$2,0)", [name,OWNER]);
  const snapshot = (await f.store.read(f.owner, registry)).body;
  const orphan = snapshot.herramientas.find(item => item.nombre === name);
  assert.equal(orphan.state, 'orphan');
  assert.equal(snapshot.herramientas_roles.paid[orphan.id], true);
  assert.equal(await f.store.puedeUsarHerramienta(ANA, orphan.id), false);
  assert.equal((await f.put([role(null, orphan.id)])).status, 200);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM legacy_tool_role_grants'))[0].n, 0);
});

test('removing an installation role also removes its old tool grants', async t => {
  const { db, roles, put } = await setup(t);
  assert.equal((await put([role(true)])).status, 200);
  const reduced = { ...matrix, roles: matrix.roles.filter(entry => entry.id !== 'paid') };
  const store = new PermisosStore(db, reduced, roles);
  assert.equal(await store.puedeUsarHerramienta(ANA, TOOL), false);
});
