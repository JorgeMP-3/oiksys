import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bff, publishTool, toolManifest, ANA, BEA, GUEST } from '../test-support/tools.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { APPS } from '../src/permissions.mjs';
import { search, searchAdapters, SEARCH_SOURCES } from '../src/search.mjs';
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
  assert.deepEqual(searchAdapters({}).map(a=>[a.fuente,a.capability]),SEARCH_SOURCES.map((id,i)=>[id,i ? null : 'bff.my-clients@1']));
});

test('inaccessible clients and tools cannot affect results, ordering or partial status', async () => {
  const allowedClient = {id:'cl_' + '1'.repeat(26), name:'Match visible · Río'};
  const hiddenClients = Array.from({length:12}, (_, i) => ({id:'cl_' + String(i + 20).padStart(26, '0'), name:`Match hidden ${i} · Río`}));
  const tool = (id, title) => ({id, titulo:title, ruta:`/m/${id}/`, publicacion:{nivel:'general'}});
  const allowedTool = tool('00000000-0000-4000-8000-000000000010', 'Match visible · Río');
  const hiddenTools = Array.from({length:12}, (_, i) => tool(`00000000-0000-4000-8000-${String(i + 20).padStart(12, '0')}`, `Match hidden ${i} · Río`));
  const run = async includeHidden => {
    const permissions = {
      snapshot: fn => fn({query: async sql => !/FROM oiksys_clients\b/.test(sql) ? [] : includeHidden ? [...hiddenClients, allowedClient] : [allowedClient]}),
      checkCatalogue: async () => {},
      clients: async person => ({todos: false, clientes: person === ANA ? [allowedClient.id] : []})
    };
    const tools = {published: async () => includeHidden ? [...hiddenTools, allowedTool] : [allowedTool]};
    const toolPermission = async (person, id) => person === ANA && id === allowedTool.id;
    const adapters = searchAdapters({permissions, tools, toolPermission, context:{searchable:async () => []}});
    const context = id => ({identity:{id, role:'paid', is_guest:false}, session:{tokens:{}}, query:'rio MATCH'});
    return [await search(adapters, context(ANA)), await search(adapters, context(OWNER))];
  };
  const baseline = await run(false), withHidden = await run(true);
  assert.deepEqual(withHidden, baseline);
  const counted = one => Object.fromEntries(one.fuentes.map(s => [s.fuente, s.resultados.length]));
  assert.deepEqual([counted(withHidden[0]), counted(withHidden[1])], [{clientes:1, contactos:0, herramientas:1, respuestas:0, personas:0}, {clientes:0, contactos:0, herramientas:0, respuestas:0, personas:0}]);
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
  const from=(answer,id)=>answer.fuentes.find(one=>one.fuente===id);
  assert.deepEqual(from(body,'herramientas').resultados.map(x=>x.url),['/m/allowed/']);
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
  // Of what is by client, that one and no other; what is not by client stays as the role gives it. Of a client they do not see, not even that it exists.
  const every = Object.entries((await permissions.person(ANA)).permisos).filter(([, actions]) => Object.values(actions).includes('*')).map(([app]) => APPS.find(({id}) => id === app).por_cliente);
  assert.ok(every.length > 0 && !every.includes(true), 'something of the role, and nothing with every client');
  const before = await markOf(), unseen = await registry.create(OWNER, {name:'Somebody else, unseen'}, async () => true);
  const others = await permissions.update(owner, {version:direct.body.version, changes:[{...scope, user_id:OWNER, app:'clientes', clients:[unseen.id]}]}, role);
  assert.equal(others.status, 200);
  assert.equal(await markOf(), before, 'what others are given, or a client they do not see, does not show in it');
  assert.equal((await registry.update(OWNER, unseen.id, {version:unseen.version, state:'archived'}, async () => true)).state, 'archived');
  assert.equal(await markOf(), before, 'nor that it has been archived');
  // From here on with another session of the same person: each one has its own limit, and a fast computer got the first one to it.
  const again = await f.signIn(ANA);
  for (const path of ['/api/bff/v1/buscar?q=x','/api/bff/v1/buscar?q='+ 'a'.repeat(101),PATH+'&fuentes=clientes,clientes',PATH+'&bad=1',PATH+'&pregunta=x',PATH+'&pregunta='+'a'.repeat(101),PATH+'&pregunta=ab&pregunta=ab'])
    assert.equal((await f.request(path,again)).status,400);
  f.server.permisosStore.clients=async()=>{throw Error('private');};
  const partial=await (await f.request(PATH,again)).json();
  assert.deepEqual(partial.fuentes.map(one=>[one.fuente,one.estado]),[['clientes','error'],['contactos','error'],['herramientas','ok'],['respuestas','error'],['personas','ok']]);
  f.server.permisosStore.mark=async()=>{throw Error('private');};
  const unmarked=await (await f.request(PATH,again)).json();
  assert.ok(!('permisos' in unmarked),'if it cannot be read, it is not said'); assert.equal(from(unmarked,'herramientas').estado,'ok');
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

test('who to call at a client is found only by who sees that client now, with its telephone and its look', async t => {
  const f = await bff(t, {search:true}), {db, permisosStore:permissions, roleStore} = f.server, registry = new ClientRegistry(db);
  const owner = {id:OWNER, is_owner:true, role:'admin', can_manage_roles:true}, role = tx => roleStore.effective({id:OWNER, is_guest:false}, tx);
  const bakery = await registry.create(OWNER, {name:'Obrador Lumbre'}, async () => true), other = await registry.create(OWNER, {name:'Cocinas Brizal'}, async () => true);
  await db.run("INSERT INTO oiksys_client_cards (client_id, version, line, colour, person, at) VALUES ($1, 1, 'Panadería con tres tiendas', '#b23c14', $2, 0)", [bakery.id, OWNER]);
  const contact = (n, client, name, role, phone) => db.run('INSERT INTO oiksys_client_contacts (id, client_id, version, name, role, phone, created_at, person, at) VALUES ($1, $2, 1, $3, $4, $5, 0, $6, 0)',
    [`a9e0c1a0-0000-4000-8000-00000000000${n}`, client, name, role, phone, OWNER]);
  await contact(1, bakery.id, 'Inés Prado', 'Dueña', '600 000 000'); await contact(2, other.id, 'Inés Mora', null, null);
  const people = {[OWNER]:await f.signIn(OWNER), [ANA]:await f.signIn(ANA), [GUEST]:await f.signIn(GUEST)};
  const found = async (who, words, source = 'contactos') => { const answer = await f.request('/api/bff/v1/buscar?q=' + encodeURIComponent(words), people[who]); return answer.status === 200 ? (await answer.json()).fuentes.find(one => one.fuente === source) : answer.status; };
  const names = async (...asked) => { const {estado, resultados} = await found(...asked); assert.equal(estado, 'ok'); return resultados.map(one => one.titulo); };
  const read = async () => (await permissions.read(owner)).body.version, give = async (clients) => assert.equal((await permissions.update(owner, {version:await read(), changes:['anuncios', 'clientes', 'crm'].map(app => ({kind:'persona', user_id:ANA, app, action:'leer', clients}))}, role)).status, 200);
  await give([bakery.id]);
  // By the name, by what they are, by the client or by the telephone, however it is written.
  for (const words of ['ines', 'DUEÑA lumbre', '600000000', '600 000']) assert.deepEqual(await names(ANA, words), ['Inés Prado'], words);
  const look = {id:bakery.id, nombre:'Obrador Lumbre', colour:{value:'#b23c14', ink:'#ffffff', on_light:'#b23c14', on_dark:'#ce8269'}};
  assert.deepEqual((await found(ANA, 'prado')).resultados, [{tipo:'contacto', id:'a9e0c1a0-0000-4000-8000-000000000001', titulo:'Inés Prado', contexto:'Dueña', telefono:'600 000 000', cliente:look,
    url:`/next/clientes/?cliente=${bakery.id}&contacto=a9e0c1a0-0000-4000-8000-000000000001`}]);
  // The client is found by what it is as well, and says it.
  assert.deepEqual((await found(ANA, 'panaderia', 'clientes')).resultados.map(({titulo, contexto, cliente}) => [titulo, contexto, cliente]), [['Obrador Lumbre', 'Panadería con tres tiendas', look]]);
  // Without the client, nobody of it: neither its name nor that there is somebody.
  await give([]);
  assert.deepEqual([await found(ANA, 'ines'), await found(ANA, 'lumbre', 'clientes')], [{fuente:'contactos', estado:'ok', resultados:[]}, {fuente:'clientes', estado:'ok', resultados:[]}]);
  await give([other.id, bakery.id]);
  assert.deepEqual(await names(ANA, 'ines'), ['Inés Mora', 'Inés Prado']);
  // With the whole question behind that word, first the one that has more of it.
  const asked = await f.request('/api/bff/v1/buscar?fuentes=contactos&q=ines&pregunta=' + encodeURIComponent('¿Qué Inés es la dueña de la panadería?'), people[ANA]);
  assert.deepEqual((await asked.json()).fuentes[0].resultados.map(one => one.titulo), ['Inés Prado', 'Inés Mora']);
  assert.notEqual(await found(GUEST, 'ines'), 200);
});

test('a telephone is found however it is pasted, and a whole one finds only whose it is', async t => {
  const f = await bff(t, {search:true}), {db, permisosStore:permissions, roleStore} = f.server, client = await new ClientRegistry(db).create(OWNER, {name:'Bar 23'}, async () => true), cookie = await f.signIn(ANA);
  const owner = {id:OWNER, is_owner:true, role:'admin', can_manage_roles:true}, {version} = (await permissions.read(owner)).body;
  assert.equal((await permissions.update(owner, {version, changes:['anuncios', 'clientes', 'crm'].map(app => ({kind:'persona', user_id:ANA, app, action:'leer', clients:[client.id]}))}, tx => roleStore.effective({id:OWNER, is_guest:false}, tx))).status, 200);
  const phones = [['Inés Lumbre', '600 000 000'], ['Luis Prado', '600 123 000'], ['Nora Mora', '677 123 987'], ['Pau Roble', '+34 688 000 600']];
  for (const [n, [name, phone]] of phones.entries()) await db.run('INSERT INTO oiksys_client_contacts (id, client_id, version, name, role, phone, created_at, person, at) VALUES ($1, $2, 1, $3, NULL, $4, 0, $5, 0)',
    [`a9e0c1a0-0000-4000-8000-00000000000${n}`, client.id, name, phone, OWNER]);
  const found = {};
  for (const [asked, names] of [
    ...['677 123 987', '677 12 39 87', '\u202a677 123 987\u202c', '\u200e+34\u00a0677\u00a0123\u00a0987', '0034677123987', '677-123-987', '(677) 123.987', '677\u2011123\u2011987'].map(way => [way, ['Nora Mora']]),
    ['688000600', ['Pau Roble']], ['600 000 000', ['Inés Lumbre']], ['600 1', ['Luis Prado']], ['+44 12 677 123 987', []], ['23', phones.map(([name]) => name)], ['prado 600123000', ['Luis Prado']],
  ]) {
    let answer; // The session has ten searches at once, and then five a second.
    while ((answer = await f.request('/api/bff/v1/buscar?fuentes=contactos&q=' + encodeURIComponent(asked), cookie)).status === 429) await new Promise(done => setTimeout(done, 250));
    assert.equal(answer.status, 200, asked);
    found[asked] = (await answer.json()).fuentes[0].resultados.map(one => one.titulo); assert.deepEqual(found[asked], names, JSON.stringify(asked));
  }
});

test('of the team, whoever administers finds everybody; the rest, only who administers, and a guest nobody', async t => {
  const names = {[OWNER]:'Marta Roble', [ANA]:'Ana Vidal', [BEA]:'Bea Vidal', [GUEST]:'Quim Vidal'}, f = await bff(t, {search:true, names});
  const found = async (who, words) => { const answer = await f.request('/api/bff/v1/buscar?q=' + encodeURIComponent(words), await f.signIn(who)); const {estado, resultados} = (await answer.json()).fuentes.find(one => one.fuente === 'personas'); assert.equal(estado, 'ok'); return resultados; };
  for (const who of Object.keys(names)) await f.server.db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1, 'active', 0)", [who]);
  const {matrix} = f.server.roleStore, label = id => matrix.roles.find(role => role.id === id).label;
  assert.deepEqual((await found(OWNER, 'vidal')).map(({titulo, contexto, url}) => [titulo, contexto, url]), [['Ana Vidal', label('paid'), `/equipo/?abre=${ANA}`], ['Bea Vidal', label('paid'), `/equipo/?abre=${BEA}`]]);
  assert.deepEqual((await found(OWNER, label('paid'))).map(one => one.titulo), ['Ana Vidal', 'Bea Vidal'], 'also by what they do');
  assert.deepEqual(await found(ANA, 'vidal'), []);
  // Whoever does not administer gets the name that they already read wherever a permission is missing: no identifier, and no photo, whose address has it.
  await f.server.db.run("INSERT INTO oiksys_photos (user_id, id, png, width, height, at) VALUES ($1, 'b0000000-0000-4000-8000-000000000002', $2, 1, 1, 0)", [OWNER, Buffer.from('png')]);
  assert.deepEqual(await found(ANA, 'roble'), [{tipo:'persona', titulo:'Marta Roble', administra:true, url:'/next/guias/?abrir=falta'}]);
  // The address of a photo, for whoever has one.
  await f.server.db.run("INSERT INTO oiksys_photos (user_id, id, png, width, height, at) VALUES ($1, 'b0000000-0000-4000-8000-000000000001', $2, 1, 1, 0)", [ANA, Buffer.from('png')]);
  assert.deepEqual((await found(OWNER, 'vidal')).map(one => one.foto), [`/api/bff/v1/people/${ANA}/photo/b0000000-0000-4000-8000-000000000001.png`, undefined]);
  // Whoever has no access any more is still found by who administers, that has them in Administración, and by nobody else.
  await f.server.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [BEA]);
  assert.deepEqual((await found(OWNER, 'bea')), [{tipo:'persona', id:BEA, titulo:'Bea Vidal', fuera:true, url:`/equipo/?abre=${BEA}`}]);
  assert.deepEqual((await found(OWNER, 'vidal')).map(one => one.titulo), ['Ana Vidal', 'Bea Vidal']);
  assert.deepEqual((await found(OWNER, label('paid'))).map(one => one.titulo), ['Ana Vidal'], 'without access there is no role');
  await f.server.db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [BEA]);
  assert.deepEqual([await found(ANA, 'vidal'), (await found(OWNER, 'bea'))[0].fuera], [[], true], 'one who administered neither');
  // With sixteen who administer, the ten of that list and no other: letter by letter nobody gets the eleventh.
  for (let i = 10; i < 25; i++) { const id = `00000000-0000-4000-8000-0000000000${i}`;
    await f.server.db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1, 'active', 0)", [id]);
    await f.server.db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1, $2, FALSE)", [id, `Dora ${String.fromCharCode(55 + i)}`]);
    await f.server.db.run("INSERT INTO role_assignments VALUES ($1, 'admin', $2, 0)", [id, OWNER]); }
  const listed = (await (await f.request('/api/bff/v1/administrators', await f.signIn(ANA))).json()).administrators.map(({name}) => name);
  assert.equal(listed.length, 10);
  assert.deepEqual((await found(ANA, 'quién administra')).map(one => one.titulo), listed);
  assert.deepEqual((await found(ANA, 'dora')).map(one => one.titulo), listed.filter(name => name.startsWith('Dora')));
  assert.deepEqual([await found(ANA, 'dora k'), (await found(OWNER, 'dora k')).map(one => one.titulo)], [[], ['Dora K']], 'the eleventh, only for whoever administers');
});
