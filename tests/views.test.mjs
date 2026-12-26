import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { IncomingMessage, request as httpRequest } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createBffServer } from '../src/server.mjs';
import { ViewsStore, forgetPerson } from '../src/views.mjs';
import { AccessStore } from '../src/access.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from '../test-support/tmp.mjs';

const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url)));
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002';
const a = { id:A, role:'paid', is_guest:false, can_manage_roles:false };
const b = { id:B, role:'agile', is_guest:false, can_manage_roles:false };
const auth = person => async () => person;
const payload = { name:'Shared', description:'', shared:true, menu:['home','ads'], inicio:['ads.clients','work.today'] };

async function setup(t) {
  const db = await testDb(t);
  await db.run("INSERT INTO identities VALUES ($1,'Ana',false),($2,'Bea',false)", [A,B]);
  const access = new AccessStore(db, matrix, {});
  return { db, store:new ViewsStore({db,matrix,roles:{},access}) };
}

test('shared views filter every answer, preserve more, and fall back when private', async t => {
  const {db,store} = await setup(t);
  const created = await store.create(a,payload,auth(a),[]), view = created.body.view;
  assert.equal(created.status,201);
  const builtin = await store.active(b,[]); assert.equal(builtin.body.source,'builtin');
  assert.deepEqual(builtin.body.view.menu, ['home','clients','results','crm','webs']);
  await store.choose(b,{view_id:view.id},auth(b),[]);
  const active = (await store.active(b,[])).body;
  assert.equal(active.source,'chosen'); assert.deepEqual(active.view.menu,['home']);
  assert.deepEqual(active.view.inicio,['work.today']); assert(active.more.includes('crm'));
  assert((await store.active(a,[])).body.view.menu.includes('ads'));
  const list = (await store.list(b,[])).body; assert(!JSON.stringify(list).includes('ads.clients'));
  assert.equal((await store.create(b,payload,auth(b),[])).status,400);
  const conflict = await store.update(a,view.id,{...payload,revision:0},auth(a),[]);
  assert.equal(conflict.status,409); assert.equal(conflict.body.view.revision,1);
  const filteredConflict = await store.update({...b,can_manage_roles:true},view.id,{...payload,revision:0},auth({...b,can_manage_roles:true}),[]);
  assert(!JSON.stringify(filteredConflict.body).includes('ads.clients'));
  assert.equal((await store.update(b,view.id,{...payload,revision:1},auth(b),[])).status,403);
  assert.equal((await store.remove(b,view.id,auth(b),[])).status,403);
  assert.equal((await store.update(a,view.id,{...payload,shared:false,revision:1},auth(a),[])).status,200);
  assert.equal((await store.active(b,[])).body.source,'builtin');
  const copy = await store.copy(a,view.id,auth(a),[]); assert.equal(copy.body.view.shared,false);
  assert.equal((await store.create(a,{...payload,name:'Denied'},async()=>null,[])).status,403);
  await db.run('UPDATE identities SET is_guest=true WHERE user_id=$1',[A]);
  assert.equal((await store.list(a,[])).body.own[0].author,null);
  await db.tx(tx=>forgetPerson(tx,[A]));
  assert.equal((await store.list(a,[])).body.own.length,0);
});

test('the author whose name is an address comes out without a name', async t => {
  const {db,store} = await setup(t);
  await store.create(a,payload,auth(a),[]);
  const author = async () => (await store.list(b,[])).body.shared[0].author;
  assert.deepEqual(await author(),{id:A,name:'Ana'});
  await db.run("UPDATE identities SET name='ana@example.test' WHERE user_id=$1",[A]);
  assert.deepEqual(await author(),{id:A,name:''});
});

test('defaults must be shared and cannot be removed or made private', async t => {
  const {store} = await setup(t); const admin={...a,can_manage_roles:true};
  const view=(await store.create(a,payload,auth(a),[])).body.view;
  assert.equal((await store.setDefaults(admin,{installation:view.id,roles:{agile:view.id}},auth(admin))).status,200);
  assert.equal((await store.active(b,[])).body.source,'role');
  assert.equal((await store.update(a,view.id,{...payload,shared:false,revision:1},auth(a),[])).status,409);
  assert.equal((await store.remove(a,view.id,auth(a),[])).status,409);
  assert.equal((await store.setDefaults(b,{installation:null},auth(b))).status,403);
});

async function server(t, enabled, { person = A, planeRole = 15 } = {}) {
  const db=await testDb(t), now=Date.now(), tokens=new Map();
  const instance=createBffServer({ key:randomBytes(32),secret:'s'.repeat(40),ownerIds:[A],matrix,workspace:'demo',dist:await tempDir(t,'views-'),views:enabled },
    {db,now:()=>now,fetchImpl:async (_url,options)=>Response.json({schema_version:'nexo-me.v1',user:{id:tokens.get(options.headers.authorization.slice(7)),display_name:'Person'},workspace:{slug:'demo',role:planeRole},projects:[]})});
  instance.listen(0,'127.0.0.1'); await once(instance,'listening');
  t.after(()=>{instance.closeAllConnections();return new Promise(r=>instance.close(r));});
  const token=randomUUID(); tokens.set(token,person);
  const session=await instance.sessionStore.create({access_token:token,refresh_token:'r',expires_at:now+3600000,scope:'nexo',user:{id:person}});
  const base=`http://127.0.0.1:${instance.address().port}`;
  const request=(path,method='GET',body,withSession=true)=>fetch(base+path,{method,headers:{...(withSession?{cookie:`__Host-nexo=${session.cookie}`} : {}),origin:'https://oiksys.example','x-csrf-token':session.csrf,'content-type':'application/json'},...(body!==undefined && !['GET','HEAD'].includes(method)?{body:JSON.stringify(body)}:{})});
  return {request,db,instance,session,base};
}

test('HTTP flag closes all routes before authentication, and enabled routes check session and CSRF', async t => {
  const off=await server(t,false), id=randomUUID();
  for (const [path,method] of [['','GET'],['','POST'],['/active','GET'],['/active','PUT'],['/catalogue','GET'],['/defaults','PUT'],[`/${id}/copy`,'POST'],[`/${id}`,'PUT'],[`/${id}`,'DELETE']])
    for (const session of [false,true]) assert.equal((await off.request('/api/views/v1'+path,method,{},session)).status,404);
  const on=await server(t,true);
  // The frame asks for the person's view only on this signal of the session (oiksys-frame.v1, «What the server says»).
  assert.equal((await (await off.request('/auth/session')).json()).views,undefined);
  assert.equal((await (await on.request('/auth/session')).json()).views,true);
  // A guest (a client's account: Plane role 5) never gets the signal, with Views on or off: the frame is the team's.
  const guest=await (await (await server(t,true,{person:B,planeRole:5})).request('/auth/session')).json();
  assert.equal(guest.user.is_guest,true); assert.equal(guest.views,undefined);
  assert.equal((await on.request('/api/views/v1/active','GET',undefined,false)).status,401);
  let r=await on.request('/api/views/v1/active'); assert.equal(r.status,200); assert.equal((await r.json()).source,'builtin');
  r=await on.request('/api/views/v1','POST',payload); assert.equal(r.status,201); const view=(await r.json()).view;
  assert.equal((await on.request('/api/views/v1/active','PUT',{view_id:view.id})).status,200);
  assert.equal((await on.request('/api/views/v1/'+view.id,'PUT',{...payload,revision:0})).status,409);
});


test('membership changed while the body is arriving is checked inside the transaction', async t => {
  const f=await server(t,true);
  const bytes=JSON.stringify({...payload,name:'Racing'});
  const response=new Promise((resolve,reject)=> {
    const req=httpRequest(f.base+'/api/views/v1', { method:'POST', headers:{cookie:`__Host-nexo=${f.session.cookie}`,
      origin:'https://oiksys.example','x-csrf-token':f.session.csrf,'content-type':'application/json',
      'content-length':Buffer.byteLength(bytes)} }, resolve);
    req.on('error',reject);
    req.write(bytes.slice(0,1));
    // Wait until authentication has recorded the identity and the request is reading the body.
    const poll=async()=>{
      for (let i=0;i<100;i++) {
        const rows=await f.db.query('SELECT 1 FROM identities WHERE user_id=$1',[A]);
        if (rows.length) break;
        await new Promise(r=>setTimeout(r,10));
      }
      await f.db.run('UPDATE identities SET is_guest=true WHERE user_id=$1',[A]);
      req.end(bytes.slice(1));
    };
    poll().catch(reject);
  });
  assert.equal((await response).statusCode,403);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM views'))[0].n,0);
});

// A real BFF with two people and a published, permission-gated group tool.
async function teamServer(t, local = false) {
  const { mkdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { attachToolFixtures, publishTool, toolManifest } = await import('../test-support/tools.mjs');
  const db=await testDb(t), root=await tempDir(t,'views-team-'), tools=join(root,'tools');
  await mkdir(tools); attachToolFixtures(t,tools,db);
  await publishTool(tools,toolManifest('group-tool',{publicacion:{nivel:'grupo',roles:['paid']}}));
  const [{id:toolId}]=await db.query("SELECT id FROM tool_registry WHERE name='group-tool'");
  const members=new Map([[A,15],[B,15]]), tokens=new Map(), now=Date.now();
  const instance=createBffServer({key:randomBytes(32),secret:'s'.repeat(40),ownerIds:[A],matrix,workspace:'demo',dist:root,views:true,
    tools: { dir: tools},membershipMode:local?'1':'0'}, {db,now:()=>now,fetchImpl:async(_url,options)=>{
      const id=tokens.get(options.headers.authorization.slice(7));
      return Response.json({schema_version:'nexo-me.v1',user:{id,display_name:'Person'},workspace:{slug:'demo',role:members.get(id)??15},projects:[]});
    }});
  await instance.membershipReady;
  for(const [id,role] of [[A,'paid'],[B,'agile']]) {
    await instance.roleStore.seen({id,display_name:'Person',is_guest:false},local?false:undefined);
    await db.run('INSERT INTO role_assignments VALUES ($1,$2,$3,0)',[id,role,A]);
    if(local) await db.run("INSERT INTO local_membership VALUES ($1,'team')",[id]);
  }
  await db.run("INSERT INTO permisos_herramientas_rol VALUES ('paid',$1,true,$2,0)",[toolId,A]);
  instance.listen(0,'127.0.0.1'); await once(instance,'listening');
  t.after(()=>{instance.closeAllConnections();return new Promise(r=>instance.close(r));});
  const base=`http://127.0.0.1:${instance.address().port}`, sessions={};
  for(const id of [A,B]) { const token=randomUUID();tokens.set(token,id);sessions[id]=await instance.sessionStore.create({access_token:token,refresh_token:'r',expires_at:now+3600000,scope:'nexo',user:{id}}); }
  const request=(id,path,method='GET',body,csrf=sessions[id].csrf)=>fetch(base+path,{method,headers:{cookie:`__Host-nexo=${sessions[id].cookie}`,
    origin:'https://oiksys.example','x-csrf-token':csrf,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {db,instance,request,members,sessions,base,toolId};
}

function contained(body, catalogue) {
  const entries=new Set(catalogue.entries.map(x=>x.id)), blocks=new Set(catalogue.blocks.map(x=>x.id));
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.menu)) for(const id of value.menu) assert(entries.has(id),`menu: ${id}`);
    if (Array.isArray(value.inicio)) for(const id of value.inicio) assert(blocks.has(id),`block: ${id}`);
    if (Array.isArray(value.more)) for(const id of value.more) assert(entries.has(id),`more: ${id}`);
    for(const v of Object.values(value)) if(typeof v==='object') visit(v);
  }
  visit(body);
}

async function bodyOf(response,status) { assert.equal(response.status,status); return response.json(); }

test('two followers see only their own catalogue in every view response', async t=>{
  const f=await teamServer(t), endpoint='/api/views/v1', tool=`tool:${f.toolId}`;
  const richer={...payload,menu:['home','ads',tool],inicio:['work.today','ads.clients']};
  const cats={}; for(const id of [A,B]) cats[id]=await bodyOf(await f.request(id,endpoint+'/catalogue'),200);
  const created=await bodyOf(await f.request(A,endpoint,'POST',richer),201); contained(created,cats[A]);
  const id=created.view.id;
  for(const person of [A,B]) {
    const chosen=await bodyOf(await f.request(person,endpoint+'/active','PUT',{view_id:id}),200); contained(chosen,cats[person]);
    const active=await bodyOf(await f.request(person,endpoint+'/active'),200); contained(active,cats[person]);
    assert.equal(active.source,'chosen');
    assert.equal(active.view.menu.includes('ads'),person===A);
    assert.equal(active.view.inicio.includes('ads.clients'),person===A);
    assert.equal(active.view.menu.includes(tool),person===A);
    const listed=await bodyOf(await f.request(person,endpoint),200); contained(listed,cats[person]);
  }
  await f.db.run("INSERT INTO role_access VALUES ('agile','home','none',$1,0)",[A]);
  const reduced=await bodyOf(await f.request(B,endpoint+'/catalogue'),200);
  const activeReduced=await bodyOf(await f.request(B,endpoint+'/active'),200); contained(activeReduced,reduced);
  assert(!activeReduced.view.inicio.includes('work.today'));
  assert.equal((await f.request(B,'/api/sections/plan')).status,403);
  await f.db.run("DELETE FROM role_access WHERE role='agile' AND section='home'");
  const copied=await bodyOf(await f.request(B,`${endpoint}/${id}/copy`,'POST',{}),201);
  contained(copied,cats[B]); assert.equal(copied.view.shared,false); assert.deepEqual(copied.view.menu,['home']);
  assert.equal((await f.request(B,endpoint,'POST',{...richer,name:'Invalid'})).status,400);
  await f.db.run("UPDATE role_assignments SET role='agile' WHERE user_id=$1",[A]);
  const changedCat=await bodyOf(await f.request(A,endpoint+'/catalogue'),200);
  const conflict=await bodyOf(await f.request(A,`${endpoint}/${id}`,'PUT',{...richer,revision:0}),409); contained(conflict,changedCat);
  const updated=await bodyOf(await f.request(A,`${endpoint}/${id}`,'PUT',{name:'Filtered',shared:true,menu:['home'],inicio:['work.today'],revision:1}),200); contained(updated,changedCat);
  const chosen=await bodyOf(await f.request(A,endpoint+'/active','PUT',{view_id:id}),200); contained(chosen,changedCat);
  assert.equal((await f.request(A,endpoint,'POST',{...richer,name:'Revoked'})).status,400);
});

async function sendPartial(f,id,path,body,change) {
  // Observe the server consuming the first byte, not merely finishing authentication. On the old handler this
  // happens after its pre-body catalogue is built; on the fixed handler it happens before the write transaction.
  let reached; const consuming=new Promise(r=>{reached=r;});
  const original=IncomingMessage.prototype[Symbol.asyncIterator];
  IncomingMessage.prototype[Symbol.asyncIterator]=function() {
    const iterator=original.call(this);
    if (this.method !== 'POST' || this.url !== path) return iterator;
    return (async function* () {
      const first=await iterator.next();
      if (!first.done) { reached(); yield first.value; }
      for await (const chunk of iterator) yield chunk;
    })();
  };
  const bytes=JSON.stringify(body);
  try {
    return await new Promise((resolve,reject)=>{
      const req=httpRequest(f.base+path,{method:'POST',headers:{cookie:`__Host-nexo=${f.sessions[id].cookie}`,origin:'https://oiksys.example',
        'x-csrf-token':f.sessions[id].csrf,'content-type':'application/json','content-length':Buffer.byteLength(bytes)}},resolve);
      req.on('error',reject); req.write(bytes.slice(0,1));
      consuming.then(change).then(()=>req.end(bytes.slice(1))).catch(reject);
    });
  } finally { IncomingMessage.prototype[Symbol.asyncIterator]=original; }
}

test('tool role or grant revoked during the body is rejected inside the write', async t=>{
  const f=await teamServer(t), endpoint='/api/views/v1', tool=`tool:${f.toolId}`;
  const body={...payload,menu:['home',tool],inicio:['work.today']};
  const role=await sendPartial(f,A,endpoint,{...body,name:'Role race'},()=>f.db.run("UPDATE role_assignments SET role='agile' WHERE user_id=$1",[A]));
  await f.db.run("UPDATE role_assignments SET role='paid' WHERE user_id=$1",[A]);
  const grant=await sendPartial(f,A,endpoint,{...body,name:'Grant race'},()=>f.db.run("UPDATE permisos_herramientas_rol SET permitido=false WHERE role='paid' AND herramienta=$1",[f.toolId]));
  assert.deepEqual([role.statusCode,grant.statusCode],[400,400]);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM views'))[0].n,0);
});

test('local membership route forgets private views and choices and detaches shared authors', async t=>{
  const f=await teamServer(t,true), endpoint='/api/views/v1';
  const shared=await bodyOf(await f.request(B,endpoint,'POST',{name:'Shared B',menu:['home'],inicio:[],shared:true}),201);
  const own=await bodyOf(await f.request(B,endpoint,'POST',{name:'Private B',menu:['home'],inicio:[]}),201);
  await bodyOf(await f.request(B,endpoint+'/active','PUT',{view_id:own.view.id}),200);
  const transition=await f.request(A,'/api/admin/membership','PUT',{user_id:B,member_type:'client'}); assert.equal(transition.status,200);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM view_choices WHERE person_id=$1',[B]))[0].n,0);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM views WHERE id=$1',[own.view.id]))[0].n,0);
  assert.equal((await f.db.query('SELECT author_id FROM views WHERE id=$1',[shared.view.id]))[0].author_id,null);
  assert.equal((await f.request(B,endpoint+'/active')).status,403);
  assert.equal((await f.request(A,'/api/admin/membership','PUT',{user_id:B,member_type:'team'})).status,200);
  assert.equal((await bodyOf(await f.request(B,endpoint+'/active'),200)).source,'builtin');
});

test('legacy guest transition forgets views on authentication; CSRF and unknown membership deny', async t=>{
  const f=await teamServer(t), endpoint='/api/views/v1';
  const own=await bodyOf(await f.request(B,endpoint,'POST',{name:'Private B',menu:['home'],inicio:[]}),201);
  const shared=await bodyOf(await f.request(B,endpoint,'POST',{name:'Shared B',menu:['home'],inicio:[],shared:true}),201);
  await bodyOf(await f.request(B,endpoint+'/active','PUT',{view_id:own.view.id}),200);
  assert.equal((await f.request(A,endpoint,'POST',payload,'wrong')).status,403);
  f.members.set(B,5); assert.equal((await f.request(B,endpoint+'/active')).status,403);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM views WHERE id=$1',[own.view.id]))[0].n,0);
  assert.equal((await f.db.query('SELECT author_id FROM views WHERE id=$1',[shared.view.id]))[0].author_id,null);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM view_choices WHERE person_id=$1',[B]))[0].n,0);
  f.members.set(B,15); assert.equal((await bodyOf(await f.request(B,endpoint+'/active'),200)).source,'builtin');
  const local=await teamServer(t,true); await local.db.run('DELETE FROM local_membership WHERE user_id=$1',[B]);
  assert.equal((await local.request(B,endpoint+'/active')).status,403);
});

test('the block catalogue: org.work is offered to who sees Estudio, in the order of the built panel', async t => {
  const {store} = await setup(t);
  const blocks = async person => (await store.catalogueFor(person,[])).body.blocks;
  // `paid` sees Estudio; `agile` does not, and gets neither the block nor a view that keeps it.
  assert.deepEqual((await blocks(a)).map(x=>x.id), ['work.notices','quick.access','work.today','plane.notifications','org.work','ads.clients','reception.inbox']);
  assert.deepEqual((await blocks(a)).find(x=>x.id==='org.work'), { id:'org.work', title:'Mi organización', route:'/api/sections/studio' });
  // The shortcuts read nothing of their own: the block has no owner route.
  assert.deepEqual((await blocks(a)).find(x=>x.id==='quick.access'), { id:'quick.access', title:'Accesos rápidos' });
  assert.deepEqual((await blocks(b)).map(x=>x.id), ['work.notices','quick.access','work.today','plane.notifications','reception.inbox']);
  const created = await store.create(a,{...payload,inicio:['org.work','work.today']},auth(a),[]);
  assert.equal(created.status,201);
  await store.choose(b,{view_id:created.body.view.id},auth(b),[]);
  assert.deepEqual((await store.active(b,[])).body.view.inicio,['work.today']);
  assert.equal((await store.create(b,{...payload,name:'Mine',shared:false,menu:['home'],inicio:['org.work']},auth(b),[])).status,400);
  // The built-in view of who sees it lists it between the day and the clients.
  assert.deepEqual((await store.active(a,[])).body.view.inicio.slice(3,6), ['plane.notifications','org.work','ads.clients']);
});

test('the view editor uses the same installed names as the menu', async t => {
  const { menuFor } = await import('../public/_frame/v1/menu-model.js');
  const { store } = await setup(t);
  const names = async () => {
    const { entries } = await store.catalogue(a, []);
    const menu = menuFor({ matrix: store.matrix, user: a, pages: { clients: "/next/clientes/" } });
    const labels = new Map([...menu.top, ...menu.areas.flatMap(area => area.items)].map(item => [item.id, item.label]));
    for (const entry of entries) assert.equal(entry.title, labels.get(entry.id), entry.id);
    return Object.fromEntries(entries.map(entry => [entry.id, entry.title]));
  };
  const agency = await names();
  assert.deepEqual([agency.plan, agency.studio, agency.results, agency.paid], ['Plan', 'Piezas', 'Resultados', undefined]);
  store.matrix = structuredClone(matrix);
  store.matrix.sections.find(s => s.id === 'plan').label = 'Agenda';
  assert.equal((await names()).plan, 'Agenda');
});

test('Resumen cannot be chosen any more: who had it sees Resultados in its place, once, and only with the permission', async t => {
  const { db, store } = await setup(t);
  const offered = async person => (await store.catalogueFor(person,[])).body.entries.map(entry => entry.id);
  const active = async person => (await store.active(person,[])).body;
  assert.ok(!(await offered(a)).includes('paid'));
  const { body: { view } } = await store.create(a,{...payload,menu:['home','ads']},auth(a),[]);
  await store.choose(a,{view_id:view.id},auth(a),[]);
  await store.choose(b,{view_id:view.id},auth(b),[]);
  const kept = async (...menu) => { await db.run('UPDATE views SET menu=$2 WHERE id=$1',[view.id,JSON.stringify(menu)]); return (await active(a)).view.menu; };
  assert.deepEqual(await kept('home','paid','ads'), ['home','results','ads']);
  assert.ok(!(await active(a)).more.includes('results'));
  assert.deepEqual(await kept('home','results','ads','paid'), ['home','results','ads']);
  // Of the same view, whoever does not have that permission gets neither.
  assert.deepEqual(await kept('home','paid'), ['home','results']);
  assert.deepEqual((await active(b)).view.menu, ['home']);
  // The permission alone opens Resultados and Piezas: both can be put in the menu.
  for (const section of ['results','studio']) await db.run("INSERT INTO role_access VALUES ('paid',$1,'none',$2,1)",[section,A]);
  const alone = await offered(a);
  assert.deepEqual(['results','studio','paid'].map(id => alone.includes(id)), [true,true,false]);
  await db.run("INSERT INTO role_access VALUES ('paid','paid','none',$1,1)",[A]);
  assert.deepEqual((await offered(a)).filter(id => ['results','studio','paid'].includes(id)), []);
});

test('with Inicio closed a team member can create and edit views, without restoring any closed blocks', async t => {
  const { request, db } = await server(t, true, { person: B });
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [B,A]);
  const path = '/api/views/v1';
  const view = { name: 'Personal', menu: ['home','paid'], inicio: [], shared: false };
  const original = await request(path, 'POST', view);
  assert.equal(original.status, 201);
  const { view: saved } = await original.json();
  assert.deepEqual(saved.menu, ['home','results'], 'a page opened before still says Resumen');
  await db.run("INSERT INTO role_access VALUES ('paid','home','none',$1,1)", [A]);
  const catalogue = await (await request(path + '/catalogue')).json();
  assert.equal(catalogue.entries[0].id, 'home');
  assert.ok(!catalogue.blocks.some(block => block.id === 'work.today'));
  assert.equal((await request(path, 'POST', { ...view, name: 'Other' })).status, 201);
  assert.equal((await request(path, 'POST', { ...view, menu: ['paid'] })).status, 400);
  const change = { ...view, revision: saved.revision, menu: ['home','ads'] };
  assert.equal((await request(path + '/' + saved.id, 'PUT', change)).status, 200);
  assert.equal((await request('/api/sections/plan')).status, 403);
});
