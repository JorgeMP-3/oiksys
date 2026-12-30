import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bff, publishTool, toolManifest, ANA, GUEST } from '../test-support/tools.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { search, searchAdapters } from '../src/search.mjs';
import { searchRateLimit } from '../src/search-rate-limit.mjs';

const OWNER='00000000-0000-4000-8000-000000000001';
const PATH='/api/bff/v1/buscar?q=resumen';

test('search rate limit evicts the least recently used session at capacity and expires idle sessions', () => {
  let time = 0;
  const allow = searchRateLimit(() => time);
  for (let i = 0; i < 10; i++) {
    assert.equal(allow('session-0'), true);
    assert.equal(allow('session-1'), true);
  }
  for (let i = 2; i < 10000; i++) assert.equal(allow(`session-${i}`), true);
  assert.equal(allow('session-0'), false);
  assert.equal(allow('overflow'), true);
  assert.equal(allow('session-0'), false);
  assert.equal(allow('session-1'), true);
  for (let i = 1; i < 10; i++) assert.equal(allow('overflow'), true);
  assert.equal(allow('overflow'), false);
  time = 2000;
  assert.equal(allow('overflow'), true);
});

test('HTTP search limits each authenticated session and refills', async t => {
  let time = Date.now();
  const f = await bff(t, { search: true, now: () => time });
  const first = await f.signIn(ANA), second = await f.signIn(ANA);
  for (let i = 0; i < 10; i++) assert.equal((await f.request(PATH, first)).status, 200);
  const blocked = await f.request(PATH, first);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '1');
  assert.deepEqual(await blocked.json(), {error:{code:'rate_limited'}});
  assert.equal((await f.request(PATH, second)).status, 200);
  assert.equal((await f.request('/auth/session', first)).status, 200);
  time += 200;
  assert.equal((await f.request(PATH, first)).status, 200);
  assert.equal((await f.request(PATH, first)).status, 429);
});

test('search isolates adapter failures, timeouts and limits', async () => {
  const result = await search([
    {fuente:'throw', search:async()=>{throw Error('private detail');}},
    {fuente:'timeout', search:()=>new Promise(()=>{})},
    {fuente:'good', search:async()=>Array.from({length:12},(_,i)=>({id:String(i)}))}
  ], {}, 20);
  assert.deepEqual(result.fuentes.map(x=>x.estado), ['error','error','parcial']);
  assert.equal(result.fuentes[2].resultados.length,10);
  assert.doesNotMatch(JSON.stringify(result),/private detail/);
  assert.deepEqual(searchAdapters({}).map(a=>a.capability),['bff.clientes@1',null,null]);
});

test('inaccessible clients and tools cannot affect results, ordering or partial status', async () => {
  const allowedClient = {id:'cl_allowed', name:'Match visible · Río'};
  const hiddenClients = Array.from({length:12}, (_, i) => ({id:`cl_hidden_${i}`, name:`Match hidden ${i} · Río`}));
  const tool = (id, title) => ({id, titulo:title, ruta:`/m/${id}/`, publicacion:{nivel:'general'}});
  const allowedTool = tool('00000000-0000-4000-8000-000000000010', 'Match visible · Río');
  const hiddenTools = Array.from({length:12}, (_, i) => tool(`00000000-0000-4000-8000-${String(i + 20).padStart(12, '0')}`, `Match hidden ${i} · Río`));
  const run = async includeHidden => {
    const permissions = {
      snapshot: fn => fn({query: async () => includeHidden ? [...hiddenClients, allowedClient] : [allowedClient]}),
      checkCatalogue: async () => {},
      clients: async person => ({clientes: person === ANA ? [allowedClient.id] : []})
    };
    const tools = {published: async () => includeHidden ? [...hiddenTools, allowedTool] : [allowedTool]};
    const toolPermission = async (person, id) => person === ANA && id === allowedTool.id;
    const adapters = searchAdapters({permissions, tools, toolPermission, context:{searchable:async () => []}});
    const context = id => ({identity:{id, role:'paid', is_guest:false}, session:{tokens:{}}, query:'rio MATCH'});
    return [await search(adapters, context(ANA)), await search(adapters, context(OWNER))];
  };
  const baseline = await run(false), withHidden = await run(true);
  assert.deepEqual(withHidden, baseline);
  assert.deepEqual(withHidden[0].fuentes.map(s => [s.estado, s.resultados.length]), [['ok',1],['ok',1],['ok',0]]);
  assert.deepEqual(withHidden[1].fuentes.map(s => s.resultados), [[],[],[]]);
});

test('HTTP search checks current permissions and publication', async t => {
  const off=await bff(t); assert.equal((await off.request(PATH)).status,404);
  const f=await bff(t,{search:true});
  await publishTool(f.toolsRoot,toolManifest('allowed'));
  await publishTool(f.toolsRoot,toolManifest('ungranted'));
  await publishTool(f.toolsRoot,toolManifest('unpublished'),{}, {activate:false});
  await publishTool(f.toolsRoot,toolManifest('retired'));
  await f.server.db.run("UPDATE tool_registry SET state='retired' WHERE name='retired'");
  const tools = await f.server.db.query("SELECT id FROM tool_registry WHERE name IN ('allowed','unpublished','retired')");
  for (const tool of tools) await f.server.db.run('INSERT INTO permisos_herramientas_persona VALUES ($1,$2,true,$3,0)',[ANA,tool.id,OWNER]);
  const registry=new ClientRegistry(f.server.db);
  const client=await registry.create(OWNER,{name:'Resumen secret',plane_project_id:'11111111-1111-4111-8111-111111111111'},async()=>true);
  assert.equal((await f.request(PATH)).status,401);
  const cookie=await f.signIn(ANA), res=await f.request(PATH,cookie);
  assert.equal(res.status,200); assert.equal(res.headers.get('cache-control'),'private, no-store');
  // Server-Timing: fixed names and durations only; never the query, a client or a person.
  const timing=res.headers.get('server-timing');
  assert.match(timing,/^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})*$/);
  assert.match(timing,/oiksys-db/);
  assert.match((await f.request(PATH)).headers.get('server-timing'),/^total;dur=\d+\.\d{2}(?:, oiksys-db;dur=\d+\.\d{2})*$/);
  const body=await res.json();
  assert.deepEqual(body.fuentes[0].resultados,[]);
  assert.deepEqual(body.fuentes[1].resultados.map(x=>x.url),['/m/allowed/']);
  // What this person may do, as one text: the same while it is the same, whatever others are given or whatever client there is.
  const markOf=async (who=cookie)=>(await (await f.request(PATH,who)).json()).permisos;
  assert.match(body.permisos,/^[\w-]{43}$/);
  assert.doesNotMatch(JSON.stringify(body),/secret|ungranted|unpublished|retired/i);
  const owner={id:OWNER,is_owner:true,role:'admin',can_manage_roles:true};
  const permissions=f.server.permisosStore, state=(await permissions.read(owner)).body;
  const grant=await permissions.update(owner,{version:state.version,changes:[{kind:'persona',user_id:ANA,app:'anuncios',action:'leer',clients:['11111111-1111-4111-8111-111111111111']},
    {kind:'persona',user_id:ANA,app:'clientes',action:'leer',clients:[client.id]}]},tx=>f.server.roleStore.effective({id:OWNER,is_guest:false},tx));
  assert.equal(grant.status,200);
  const visible=await (await f.request(PATH,cookie)).json();
  assert.notEqual(visible.permisos,body.permisos,'given a client, it is another');
  assert.deepEqual(visible.fuentes[0].resultados.map(x=>x.url),[`/anuncios/?cliente=${client.id}`]);
  const role = tx => f.server.roleStore.effective({id:OWNER,is_guest:false}, tx);
  const scope = {kind:'persona', user_id:ANA, action:'leer'};
  const direct = await permissions.update(owner, {version:grant.body.version, changes:[
    {...scope, app:'anuncios', clients:[]}, {...scope, app:'clientes', clients:[client.id]}
  ]}, role);
  assert.equal(direct.status, 200);
  const found = await (await f.request(PATH, cookie)).json();
  assert.deepEqual(found.fuentes[0].resultados.map(item => item.url), [`/next/clientes/?cliente=${client.id}`]);
  assert.notEqual(found.permisos, visible.permisos, 'the same client with less to do in it is another');
  assert.equal(await markOf(), found.permisos);
  // Whoever has every client in some application sees a new one there. Without any of those, not even that it exists.
  const every = Object.entries((await permissions.person(ANA)).permisos).flatMap(([app, actions]) =>
    Object.entries(actions).filter(([, clients]) => clients === '*').map(([action]) => ({...scope, app, action, clients:[]})));
  const narrow = await permissions.update(owner, {version:direct.body.version, changes:every}, role);
  assert.equal(narrow.status, 200);
  const before = await markOf(), unseen = await registry.create(OWNER, {name:'Somebody else, unseen'}, async () => true);
  const others = await permissions.update(owner, {version:narrow.body.version, changes:[{...scope, user_id:OWNER, app:'clientes', clients:[unseen.id]}]}, role);
  assert.equal(others.status, 200);
  assert.equal(await markOf(), before, 'what others are given, or a client they do not see, does not show in it');
  for (const path of ['/api/bff/v1/buscar?q=x','/api/bff/v1/buscar?q='+ 'a'.repeat(101),PATH+'&fuentes=clientes,clientes',PATH+'&bad=1'])
    assert.equal((await f.request(path,cookie)).status,400);
  f.server.permisosStore.clients=async()=>{throw Error('private');};
  const partial=await (await f.request(PATH,cookie)).json();
  assert.equal(partial.fuentes[0].estado,'error'); assert.equal(partial.fuentes[1].estado,'ok');
  f.server.permisosStore.mark=async()=>{throw Error('private');};
  const unmarked=await (await f.request(PATH,cookie)).json();
  assert.ok(!('permisos' in unmarked),'if it cannot be read, it is not said'); assert.equal(unmarked.fuentes[1].estado,'ok');
});

test('the session says whether search is on: true for the team while the flag is on, absent otherwise', async t => {
  const on = await bff(t, {search:true}), off = await bff(t);
  const session = async (f, id) => (await f.request('/auth/session', await f.signIn(id))).json();
  assert.equal((await session(on, ANA)).search, true);
  assert.ok(!('search' in await session(on, GUEST)));
  assert.ok(!('search' in await session(off, ANA)));
  assert.ok(!('search' in await session(off, GUEST)));
  const {search, ...rest} = await session(on, ANA), plain = await session(off, ANA);
  assert.deepEqual(Object.keys(rest).sort(), Object.keys(plain).sort());
});
