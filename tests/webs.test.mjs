import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { mkdir, readFile, writeFile, rm, symlink, readdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { parseArchive, MAX_UPLOAD, MAX_EXPANDED } from "../src/webs-archive.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";
import { PUBLIC_ORIGIN, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
const OWNER="00000000-0000-4000-8000-000000000001", MEMBER="00000000-0000-4000-8000-000000000002", ADMIN="00000000-0000-4000-8000-000000000003", PROJECT="00000000-0000-4000-8000-000000000004";
const matrix=JSON.parse(await readFile(new URL("../content/roles.json",import.meta.url)));
function tar(entries) {
  const blocks=[];
  for(const {name,data="",type="0",link="",prefix=""} of entries) {
    const bytes=Buffer.from(data),h=Buffer.alloc(512);
    h.write(name,0,100);h.write("0000644\0",100);h.write("0000000\0",108);h.write("0000000\0",116);
    h.write(bytes.length.toString(8).padStart(11,"0")+"\0",124);h.write("00000000000\0",136);h.fill(32,148,156);h.write(type,156);h.write(link,157,100);h.write("ustar\0",257);h.write("00",263);h.write(prefix,345,155);
    const sum=h.reduce((a,b)=>a+b,0);h.write(sum.toString(8).padStart(6,"0")+"\0 ",148);
    blocks.push(h,bytes,Buffer.alloc((512-bytes.length%512)%512));
  }
  return Buffer.concat([...blocks,Buffer.alloc(1024)]);
}
const html='<h1>Vista</h1><script>window.demo=1;</script><script src="./app.js"></script>';
const artifact=()=>gzipSync(tar([{name:"./",type:"5"},{name:"./index.html",data:html},{name:"assets/",type:"5"},{name:"assets/test.css",data:"body{color:red}"},{name:"app.js",data:"export const example=1"},{name:"sub/index.html",data:"subpage"},{name:"contacto.html",data:"contact page"}]));
async function fixture(t) {
  const dir=await tempDir(t, "cx6-webs-"); const identities=new Map();let calls=0;
  await mkdir(join(dir,"next/entrada"),{recursive:true});await writeFile(join(dir,"next/entrada/index.html"),"portal");
  const config={websDir:join(dir,"webs"),dist:dir,key:randomBytes(32),secret:"synthetic-secret-for-webs-test-only",ownerIds:[OWNER],matrix,workspace:"demo"};
  const options={db:await testDb(t),fetchImpl:async (url,options)=>{
    calls++;assert.equal(url,INTERNAL_ORIGIN+"/nexo/me?workspace=demo");
    const identity=identities.get(options.headers.authorization.slice(7));
    return identity ? Response.json({schema_version:"nexo-me.v1",user:{id:identity.id},workspace:{slug:"demo",role:identity.role},projects:identity.projects.map(id=>({id}))}) : Response.json({error:"invalid_token"},{status:401});
  }};
  let server;
  async function start(){server=createBffServer(config,options);server.listen(0,"127.0.0.1");await once(server,"listening");}
  // Another instance with the same database, key and volume of Webs (bff-a and bff-b).
  async function instance(){const other=createBffServer(config,options);other.listen(0,"127.0.0.1");await once(other,"listening");t.after(()=>new Promise(resolve=>other.close(resolve)));return other;}
  async function stop(){await new Promise(resolve=>server.close(resolve));}
  await start();t.after(stop);
  function login(id=OWNER,role=15,projects=[]) {
    const access_token=randomBytes(16).toString("hex");identities.set(access_token,{id,role,projects});
    return server.sessionStore.create({access_token,refresh_token:"synthetic-refresh",expires_at:Date.now()+3600_000,user:{id}});
  }
  async function request(path="/api/webs",{session,method="GET",body,raw,headers={},host="oiksys.example",csrf=true}={}) {
    const data=raw ?? (body===undefined ? undefined : JSON.stringify(body));
    return new Promise((resolve,reject)=>{
      const req=httpRequest({host:"127.0.0.1",port:server.address().port,path,method,headers:{host,
        ...(session ? {cookie:"__Host-nexo="+session.cookie}:{}),
        ...(session && csrf && !["GET","HEAD"].includes(method) ? {origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf}:{}),
        ...(data!==undefined ? {"content-type":"application/json","content-length":Buffer.byteLength(data)}:{}),...headers}},res=>{
          const chunks=[];res.on("data",chunk=>chunks.push(chunk));res.on("end",()=>{const bytes=Buffer.concat(chunks);let value;try{value=JSON.parse(bytes.toString());}catch{}resolve({status:res.statusCode,headers:res.headers,bytes,body:value});});
        });req.on("error",reject);req.end(data);
    });
  }
  const create=async(session,slug="demo",extra={})=>request("/api/webs",{session,method:"POST",body:{slug,name:"Demo",source:{type:"upload"},...extra}});
  const ingest=async(token,label="v1",extra={})=>request(`/api/webs/demo/ingest?label=${label}&source_type=upload`,{method:"POST",raw:artifact(),headers:{authorization:"Bearer "+token,"content-type":"application/gzip"},...extra});
  const allow=async(session,action,rule)=>{
    const {revision,permissions,storage_warning_bytes}=(await request("/api/webs/admin",{session})).body;
    permissions[action]={all_internal:false,roles:[],user_ids:[],...rule};
    assert.equal((await request("/api/webs/admin",{session,method:"PUT",body:{expected_revision:revision,permissions,storage_warning_bytes,comment:"Regla"}})).status,200);
  };
  return {allow,instance,db:options.db,get server(){return server;},get calls(){return calls;},dir,config,login,request,create,ingest,restart:async()=>{await stop();await start();}};
}

test("Frame Webs read timings", async t => {
  const f = await fixture(t), session = await f.login();
  const created = await f.create(session);
  assert.equal(created.status, 201);
  assert.equal((await f.ingest(created.body.publish_token)).status, 201);
  for (const path of ["/api/webs", "/api/webs/admin", "/api/webs/demo", "/api/webs/demo/versions/v1"]) {
    const samples = [];
    for (let i = 0; i < 31; i++) {
      const start = performance.now(), response = await f.request(path, { session });
      assert.equal(response.status, 200, path);
      assert.match(response.headers["server-timing"], /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})+$/);
      assert.match(response.headers["server-timing"], /oiksys-db;dur=/);
      if (i) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    console.log(`BENCH ${path} p50=${samples[14].toFixed(2)} p95=${samples[28].toFixed(2)} ms`);
    const denied = await f.request(path);
    assert.equal(denied.status, 401);
    assert.match(denied.headers["server-timing"], /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})*$/);
  }
  assert.equal((await f.create(session, "another")).headers["server-timing"], undefined);
});

test("Webs session/Origin/CSRF, native defaults, project isolation and no secret disclosure",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER),admin=await f.login(ADMIN,20),guest=await f.login(PROJECT,5);
  assert.equal((await f.request()).status,401);
  assert.equal((await f.request("/api/webs",{session:guest})).status,403);
  assert.equal((await f.create(member)).status,403);
  for(const headers of [{origin:"https://vista.oiksys.example"},{"x-csrf-token":"wrong"},{origin:"null"}]) assert.equal((await f.request("/api/webs",{session:owner,method:"POST",body:{},headers})).status,403);
  assert.equal((await f.create(owner,"demo")).status,201);
  assert.equal((await f.create(owner,"demo")).status,409);
  assert.equal((await f.create(admin,"client",{project_id:PROJECT,source:{type:"github",repository:"https://github.com/example/site"}})).status,201);
  let listed=await f.request("/api/webs",{session:member});assert.equal(listed.body.webs.length,1);assert.equal(listed.body.capabilities.can_decide,false);
  assert.equal((await f.request("/api/webs/client",{session:member})).status,404);
  const colleague=await f.login(MEMBER,15,[PROJECT]);assert.equal((await f.request("/api/webs/client",{session:colleague})).status,200);
  listed=await f.request("/api/webs",{session:owner});assert.equal(listed.body.webs.length,2);assert.equal(listed.body.capabilities.can_admin,true);
  assert.doesNotMatch(JSON.stringify(listed.body),/publish_token|token_hash/);
  const [row]=await f.db.query("SELECT publish_token_hash FROM webs LIMIT 1");assert.match(row.publish_token_hash,/^[a-f0-9]{64}$/);
  for(const extra of [{slug:"../escape"},{slug:"api"},{slug:"admin"},{slug:"bad%2fname"},{project_id:"email@test.invalid"},{created_by:MEMBER},{source:{type:"github",repository:"https://evil.test/x"}},{source:{type:"upload",repository:"https://github.com/a/b"}}]) assert.equal((await f.create(owner,"invalid",extra)).status,400);
});

test("tar ingestion stores immutable versions; native decisions are atomic, append-only and survive restart",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER),created=await f.create(owner),token=created.body.publish_token;
  let result=await f.ingest(token);assert.equal(result.status,201);const v=result.body.version;
  assert.equal(v.state,"propuesta");assert.equal(v.preview_url,"https://vista.oiksys.example/demo/v1/");assert.match(v.sha256,/^[a-f0-9]{64}$/);
  assert.equal(await readFile(join(f.dir,"webs/demo/v1/index.html"),"utf8"),html);
  assert.equal((await f.ingest(token)).status,409);
  assert.equal((await f.ingest("x".repeat(43),"wrong")).status,401);
  const path="/api/webs/demo/versions/v1/decisions",body={state:"aprobada",expected_state:"propuesta",comment:"Revisada"};
  assert.equal((await f.request(path,{session:member,method:"POST",body})).status,403);
  for(const invalid of [{...body,comment:" "},{...body,actor_id:MEMBER},{...body,state:"other"},{...body,expected_state:"aprobada"}]) assert.equal((await f.request(path,{session:owner,method:"POST",body:invalid})).status,invalid.expected_state==="aprobada"?409:400);
  const race=await Promise.all([f.request(path,{session:owner,method:"POST",body}),f.request(path,{session:owner,method:"POST",body})]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  result=await f.request(path,{session:owner,method:"POST",body:{state:"descartada",expected_state:"aprobada",comment:"Nueva revisión"}});assert.equal(result.status,200);
  let detail=(await f.request("/api/webs/demo/versions/v1",{session:owner})).body;
  assert.equal(detail.decisions.length,2);assert.equal(detail.decisions[0].actor_id,OWNER);assert.equal(detail.version.sha256,v.sha256);
  for(const sql of ["DELETE FROM webs_decisions","UPDATE webs_decisions SET comment='modified'","UPDATE webs_versions SET label='new'","DELETE FROM webs_versions"]) await assert.rejects(f.db.query(sql),sql);
  await f.restart();detail=(await f.request("/api/webs/demo/versions/v1",{session:owner})).body;
  assert.equal(detail.decisions.length,2);assert.equal(detail.version.state,"descartada");assert.equal(detail.version.sha256,v.sha256);
  assert.equal((await f.ingest(token,"v2")).status,201);
  assert.equal((await f.request("/api/webs/demo/versions",{session:owner})).body.versions.length,2);
});

test("owner config changes UUID/role capabilities immediately, audits before/after, warns at configured bytes and revokes credentials",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER),admin=await f.login(ADMIN,20),{body:created}=await f.create(owner);
  await f.ingest(created.publish_token);
  assert.equal((await f.request("/api/webs/admin",{session:admin})).status,403);
  let config=(await f.request("/api/webs/admin",{session:owner})).body;
  assert.equal(config.storage_warning_bytes,5000000000);assert.equal(config.storage.warning,false);assert.ok(config.storage.used_bytes>0);
  const body={expected_revision:config.revision,permissions:structuredClone(config.permissions),storage_warning_bytes:1,comment:"Autorizar a persona"};
  body.permissions.decide={all_internal:false,roles:[],user_ids:[MEMBER]};body.permissions.publish={all_internal:false,roles:[],user_ids:[MEMBER]};
  assert.equal((await f.request("/api/webs/admin",{session:member,method:"PUT",body})).status,403);
  const changed=await f.request("/api/webs/admin",{session:owner,method:"PUT",body});assert.equal(changed.status,200);config=changed.body;
  assert.equal(config.storage.warning,true);assert.equal(config.storage.retention,"keep_all");assert.equal(config.audit[0].actor_id,OWNER);assert.equal(config.audit[0].before_value.storage_warning_bytes,5000000000);
  assert.equal((await f.ingest(created.publish_token,"denied")).status,401);
  assert.equal((await f.request("/api/webs/admin",{session:owner,method:"PUT",body})).status,409);
  assert.equal((await f.request("/api/webs",{session:member})).body.capabilities.can_decide,true);
  assert.equal((await f.request("/api/webs",{session:admin})).body.capabilities.can_decide,false);
  const rotated=await f.request("/api/webs/demo/publish-token",{session:member,method:"POST",body:{}});assert.equal(rotated.status,200);
  assert.equal((await f.ingest(rotated.body.publish_token,"v2")).status,201);
  assert.equal((await f.request("/api/webs/demo/publish-token",{session:member,method:"DELETE"})).status,200);
  assert.equal((await f.ingest(rotated.body.publish_token,"v3")).status,401);
  body.expected_revision=config.revision;body.permissions.read={all_internal:false,roles:[],user_ids:[]};
  assert.equal((await f.request("/api/webs/admin",{session:owner,method:"PUT",body})).status,200);
  assert.equal((await f.request("/api/webs",{session:member})).status,403);
  assert.equal((await f.request("/api/webs",{session:owner})).status,200);
  await assert.rejects(f.db.query("DELETE FROM webs_admin_audit"));
  await f.restart();assert.equal((await f.request("/api/webs/admin",{session:owner})).body.storage_warning_bytes,1);
});

test("Vista Host serves only registered static versions, ignores NEXO cookies and forwarded headers, always uses its own CSP",async t=>{
  const f=await fixture(t),owner=await f.login(),{body:created}=await f.create(owner);await f.ingest(created.publish_token);
  const before=f.calls;
  for(const path of ["/","/shell/","/aplicaciones/","/api","/api/webs","/api/sections/today","/auth","/auth/login","/auth/session","/auth/logout","/index.html","/demo/missing/","/demo/v1/.env","/demo/v1/%2e%2e/index.html","/demo/v1/%252e%252e/index.html","/demo/v1/%ZZ","/demo/v1/assets%5ctest.css"]) {
    const r=await f.request(path,{host:"vista.oiksys.example",session:owner,headers:{authorization:"Bearer injected","x-forwarded-host":"oiksys.example"}});
    assert.equal(r.status,404,path);assert.equal(r.headers["set-cookie"],undefined,path);assert.match(r.headers["content-security-policy"],/default-src 'none'/);
  }
  const response=await f.request("/demo/v1/",{host:"vista.oiksys.example",session:owner});assert.equal(response.status,200);assert.equal(response.bytes.toString(),html);assert.equal(response.headers["set-cookie"],undefined);
  const hash=createHash("sha256").update("window.demo=1;").digest("base64");assert.ok(response.headers["content-security-policy"].includes("'sha256-"+hash+"'"));
  assert.match(response.headers["content-security-policy"],/connect-src 'self'; frame-src 'none'/);
  assert.equal(response.headers["reporting-endpoints"], undefined);
  assert.equal((await f.request("/demo/v1/",{host:"vista.oiksys.example",method:"HEAD"})).bytes.length,0);
  for(const headers of [{range:"bytes=0-3"},{range:"bytes=999999-"},{"if-none-match":response.headers.etag}]) {
    const r=await f.request("/demo/v1/",{host:"vista.oiksys.example",session:owner,headers});
    assert.equal(r.headers["set-cookie"],undefined);assert.match(r.headers["content-security-policy"],/default-src 'none'/);
    assert.equal(r.status,headers["if-none-match"]?304:headers.range==="bytes=0-3"?206:416);
  }
  assert.equal((await f.request("/demo/v1/sub/",{host:"vista.oiksys.example"})).bytes.toString(),"subpage");
  assert.equal((await f.request("/demo/v1/",{host:"vista.oiksys.example",method:"POST",body:{}})).status,404);
  await symlink(join(f.dir,"index.html"),join(f.dir,"webs/demo/v1/escape.html"));assert.equal((await f.request("/demo/v1/escape.html",{host:"vista.oiksys.example"})).status,404);
  for (const path of ["/demo/v1/contacto","/demo/v1/contacto/"]) assert.equal((await f.request(path,{host:"vista.oiksys.example"})).bytes.toString(),"contact page");
  assert.equal((await f.request("/demo/v1/sub",{host:"vista.oiksys.example"})).bytes.toString(),"subpage");
  assert.equal(f.calls,before,"Vista must never request native identity");
  for(const path of ["/demo/v1/","/webs/demo/v1/"]){
    assert.equal((await f.request(path,{host:"oiksys.example"})).status,302,`${path}: with no session, to the sign-in`);
    assert.equal((await f.request(path,{host:"oiksys.example",session:owner})).status,404,`${path}: the portal never serves Vista`);
  }
  assert.equal((await f.request("/auth/session",{session:owner,headers:{"x-forwarded-host":"vista.oiksys.example"}})).status,200);
  for(const host of ["vista.oiksys.example.evil.test","evil.test","vista.oiksys.example:9999"]) assert.equal((await f.request("/auth/login",{host})).status,404);
  assert.equal((await f.request("/next/",{host:"oiksys.example"})).bytes.toString(),"portal");
});

test("session binary uploads require Origin/CSRF and publishing permission; bearer is limited to its web",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER),{body:created}=await f.create(owner);await f.create(owner,"second");
  const path="/api/webs/demo/ingest?label=session&source_type=branch&source_ref=main",headers={"content-type":"application/gzip"};
  assert.equal((await f.request(path,{session:owner,method:"POST",raw:artifact(),headers,csrf:false})).status,403);
  assert.equal((await f.request(path,{session:member,method:"POST",raw:artifact(),headers})).status,403);
  assert.equal((await f.request(path,{session:owner,method:"POST",raw:artifact(),headers})).status,201);
  assert.equal((await f.ingest(created.publish_token,"browser",{headers:{authorization:"Bearer "+created.publish_token,"content-type":"application/gzip",origin:PUBLIC_ORIGIN}})).status,403);
  assert.equal((await f.request("/api/webs/second/ingest?label=v1&source_type=upload",{method:"POST",raw:artifact(),headers:{authorization:"Bearer "+created.publish_token,...headers}})).status,401);
  assert.equal((await f.request("/api/webs",{headers:{authorization:"Bearer "+created.publish_token}})).status,401);
  assert.equal((await f.ingest(created.publish_token,"bad",{raw:"not gzip"})).status,400);
  assert.equal((await f.ingest(created.publish_token,"bad",{headers:{authorization:"Bearer "+created.publish_token,"content-type":"application/zip"}})).status,415);
  assert.deepEqual(await readdir(join(f.dir,"webs/demo")),["session"]);
});

test("archive rejects links, traversal, hidden/source paths, special tar headers, duplicate entries, corruption and decompression bombs",async()=>{
  const index={name:"index.html",data:"ok"};
  for(const entry of [{name:"../outside.html"},{name:"/outside.html"},{name:"x/../../escape.html"},{name:"a\\b.html"},{name:"x/%2e%2e/a.html"},{name:".env"},{name:".git/config"},{name:"app.php"},{name:"index.html"},{name:"link.html",type:"2",link:"index.html"},{name:"hard.html",type:"1",link:"index.html"},{name:"fifo.html",type:"6"},{name:"pax",type:"x"},{name:"folder/",type:"5",data:"not directory"}])
    await assert.rejects(()=>parseArchive(gzipSync(tar([index,entry]))),{status:400},JSON.stringify(entry));
  await assert.rejects(()=>parseArchive(gzipSync(tar([{name:"x.txt"}]))),{status:400});
  const broken=tar([index]);broken[0]=0;await assert.rejects(()=>parseArchive(gzipSync(broken)),{status:400});
  await assert.rejects(()=>parseArchive(gzipSync(tar([index]).subarray(0,700))),{status:400});
  await assert.rejects(()=>parseArchive(gzipSync(Buffer.alloc(MAX_EXPANDED+1))),{status:413});
  await assert.rejects(()=>parseArchive(Buffer.alloc(MAX_UPLOAD+1)),{status:413});
  const a=await parseArchive(gzipSync(tar([index,{name:"app.js",data:"ok"}]))),b=await parseArchive(gzipSync(tar([{name:"app.js",data:"ok"},index])));assert.equal(a.sha256,b.sha256);
});

test("NEXO build guard only admits exact Vista iframe URLs and never srcdoc",()=>{
  assert.doesNotThrow(()=>assertCspSafeHtml('<iframe src="https://vista.oiksys.example/demo/v1/"></iframe>'));
  for(const src of ["https://evil.test/demo/v1/","/demo/v1/","https://vista.oiksys.example/api/","https://vista.oiksys.example/demo/v1/?x=1","https://vista.oiksys.example.evil.test/demo/v1/"]) assert.throws(()=>assertCspSafeHtml(`<iframe src="${src}"></iframe>`));
  assert.throws(()=>assertCspSafeHtml('<iframe src="https://vista.oiksys.example/demo/v1/" srcdoc="html"></iframe>'));
});

test("Webs audit failure rolls back writes; disk failure leaves no version or partial directory",async t=>{
  const f=await fixture(t),owner=await f.login(),db=f.db,count=async table=>(await db.query(`SELECT COUNT(*)::int AS n FROM ${table}`))[0].n;
  await db.query("CREATE FUNCTION synthetic_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic_failure'; END $$");
  await db.query("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON webs_admin_audit FOR EACH ROW EXECUTE FUNCTION synthetic_failure()");
  assert.equal((await f.create(owner)).status,503);assert.equal(await count("webs"),0);
  await db.query("DROP TRIGGER synthetic_audit_failure ON webs_admin_audit");const {body:created}=await f.create(owner);
  // A folder with no row is what is left of a failed attempt: it was never served and is replaced under the lock.
  await mkdir(join(f.dir,"webs/demo/resto"),{recursive:true});await writeFile(join(f.dir,"webs/demo/resto/index.html"),"resto");
  assert.equal((await f.request("/demo/resto/",{host:"vista.oiksys.example"})).status,404);
  assert.equal((await f.ingest(created.publish_token,"resto")).status,201);
  assert.equal(await readFile(join(f.dir,"webs/demo/resto/index.html"),"utf8"),html);
  await rm(join(f.dir,"webs"),{recursive:true});await writeFile(join(f.dir,"webs"),"simulate inaccessible volume");
  assert.equal((await f.ingest(created.publish_token)).status,503);assert.equal(await count("webs_versions"),1);
  await rm(join(f.dir,"webs"));assert.equal((await f.ingest(created.publish_token)).status,201);
  await db.query("CREATE TRIGGER synthetic_version_failure BEFORE INSERT ON webs_versions FOR EACH ROW EXECUTE FUNCTION synthetic_failure()");
  assert.equal((await f.ingest(created.publish_token,"v2")).status,503);
  assert.deepEqual(await readdir(join(f.dir,"webs/demo")),["v1"],"neither v2 nor leftovers of staging");
});

test("two instances publishing the same version on the shared volume: one wins, the other gets 409, and both serve it",async t=>{
  const f=await fixture(t),owner=await f.login(),{body:created}=await f.create(owner),other=await f.instance();
  const via=(server,label)=>new Promise((resolve,reject)=>{
    const bytes=artifact();
    const req=httpRequest({host:"127.0.0.1",port:server.address().port,path:`/api/webs/demo/ingest?label=${label}&source_type=upload`,method:"POST",
      headers:{host:"oiksys.example",authorization:"Bearer "+created.publish_token,"content-type":"application/gzip","content-length":bytes.length}},res=>{res.resume();res.on("end",()=>resolve(res.statusCode));});
    req.on("error",reject);req.end(bytes);
  });
  assert.deepEqual((await Promise.all([via(f.server,"v1"),via(other,"v1")])).sort(),[201,409]);
  assert.deepEqual(await readdir(join(f.dir,"webs/demo")),["v1"]);
  for(const server of [f.server,other]){
    const status=await new Promise((resolve,reject)=>httpRequest({host:"127.0.0.1",port:server.address().port,path:"/demo/v1/",headers:{host:"vista.oiksys.example"}},res=>{res.resume();resolve(res.statusCode);}).on("error",reject).end());
    assert.equal(status,200);
  }
  assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM webs_versions"))[0].n,1);
});

test("HTTPS sibling origins in Chromium enforce Vista CSP and host-only NEXO session isolation",{skip:!process.env.PROFILE_BROWSER_MODULE},async t=>{
  const f=await fixture(t),owner=await f.login(),{body:created}=await f.create(owner);
  const attack=`<h1>Hostile preview</h1><script>
    window.probes={};
    try { parent.document.body.dataset.compromised='yes'; probes.dom='read'; } catch { probes.dom='blocked'; }
    probes.cookie=document.cookie;
    document.cookie='__Host-nexo=poison; Domain=oiksys.example; Path=/; Secure';
    fetch('https://oiksys.example/api/webs',{credentials:'include'}).then(()=>probes.read='allowed',()=>probes.read='blocked');
    fetch('https://oiksys.example/api/webs/demo/versions/v1/decisions',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{"state":"aprobada","expected_state":"propuesta","comment":"attack"}'}).then(()=>probes.write='allowed',()=>probes.write='blocked');
    try { const w=new Worker('/demo/v1/app.js'); w.onerror=()=>probes.worker='blocked'; w.onmessage=()=>probes.worker='allowed'; } catch { probes.worker='blocked'; }
    </script>`;
  assert.equal((await f.ingest(created.publish_token,"v1",{raw:gzipSync(tar([{name:"index.html",data:attack},{name:"app.js",data:"postMessage('x')"}]))})).status,201);
  // With a session, «/» is the shell: the parent page of the trial goes at a path of its own.
  await mkdir(join(f.dir,"padre"));await writeFile(join(f.dir,"padre/index.html"),'<h1>NEXO parent</h1><iframe title="Preview" src="https://vista.oiksys.example/demo/v1/"></iframe>');
  const {chromium}=await import(process.env.PROFILE_BROWSER_MODULE),browser=await chromium.launch({headless:true});t.after(()=>browser.close());
  const context=await browser.newContext();await context.addCookies([{name:"__Host-nexo",value:owner.cookie,url:PUBLIC_ORIGIN,secure:true,httpOnly:true,sameSite:"Lax"}]);
  const seen=[];
  await context.route("**/*",async route=>{
    const request=route.request(),url=new URL(request.url());assert.ok(["oiksys.example","vista.oiksys.example"].includes(url.hostname));
    const headers=await request.allHeaders();seen.push({host:url.hostname,path:url.pathname,cookie:headers.cookie});
    const response=await f.request(url.pathname+url.search,{host:url.hostname,method:request.method(),raw:request.postDataBuffer() ?? undefined,headers,csrf:false});
    const out={...response.headers};delete out["transfer-encoding"];delete out.connection;delete out["keep-alive"];
    await route.fulfill({status:response.status,headers:out,body:response.bytes});
  });
  const page=await context.newPage();await page.goto(PUBLIC_ORIGIN+"/padre/");
  const frame=page.frames().find(frame=>frame.url().startsWith("https://vista.oiksys.example/demo/v1/"));assert.ok(frame);
  await frame.waitForFunction(()=>window.probes?.read && window.probes?.write && window.probes?.worker);
  const probes=await frame.evaluate(()=>window.probes);
  assert.deepEqual(probes,{dom:"blocked",cookie:"",worker:"blocked",read:"blocked",write:"blocked"});
  assert.equal(await page.evaluate(()=>document.body.dataset.compromised),undefined);
  assert.equal(seen.filter(r=>r.path.startsWith("/api/")).length,0);
  assert.equal(seen.find(r=>r.host==="vista.oiksys.example").cookie,undefined);
  assert.equal((await context.cookies(PUBLIC_ORIGIN)).find(c=>c.name==="__Host-nexo").value,owner.cookie);
  assert.equal(await page.evaluate(async()=> (await fetch('/auth/session')).status),200);
  assert.equal((await f.server.websStore.version(await f.server.websStore.get("demo"),"v1")).state,"propuesta");
});


test("revoking a token during an upload cancels materialization; simultaneous ingest is bounded",async t=>{
  const f=await fixture(t),owner=await f.login(),{body:created}=await f.create(owner),bytes=artifact();
  // The first upload holds the only place from the moment it has checked that its version does not exist.
  const store=f.server.websStore,hasVersion=store.hasVersion;
  const holding=new Promise(resolve=>{store.hasVersion=async(...args)=>{
    const result=await hasVersion.apply(store,args);store.hasVersion=hasVersion;setImmediate(resolve);return result;
  };});
  let finish;
  const completed=new Promise((resolve,reject)=>{
    const req=httpRequest({host:"127.0.0.1",port:f.server.address().port,path:"/api/webs/demo/ingest?label=inflight&source_type=upload",method:"POST",
      headers:{host:"oiksys.example",authorization:"Bearer "+created.publish_token,"content-type":"application/gzip","content-length":bytes.length}},res=>{
        res.resume();res.on("end",()=>resolve(res.statusCode));
      });req.on("error",reject);
    finish=()=>req.end(bytes.subarray(10));req.write(bytes.subarray(0,10));
  });
  await holding;
  assert.equal((await f.ingest(created.publish_token,"other")).status,429);
  assert.equal((await f.request("/api/webs/demo/publish-token",{session:owner,method:"DELETE"})).status,200);
  finish();assert.equal(await completed,401);
  assert.equal((await f.server.websStore.versions(await f.server.websStore.get("demo"))).length,0);
  assert.deepEqual(await readdir(join(f.dir,"webs/demo")),[],"no version and no staging");
});

test("a publish token stops when the person who made it is switched off",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER);await f.create(owner);
  await f.allow(owner,"publish",{user_ids:[MEMBER]});
  const {body:{publish_token:token}}=await f.request("/api/webs/demo/publish-token",{session:member,method:"POST",body:{}});
  assert.equal((await f.ingest(token,"while-here")).status,201);
  await f.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'disabled',0) ON CONFLICT (id) DO UPDATE SET status='disabled'",[MEMBER]);
  assert.equal((await f.ingest(token,"after-leaving")).status,401);
  // It is of whoever made the last one, not of whoever created the web.
  const {body:{publish_token:another}}=await f.request("/api/webs/demo/publish-token",{session:owner,method:"POST",body:{}});
  assert.equal((await f.ingest(another,"another-person")).status,201);
  assert.deepEqual(await readdir(join(f.dir,"webs/demo")),["another-person","while-here"]);
});

test("a publish token follows what the person who made it may do: role, team or guest, reading and section",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER);await f.create(owner);
  const role=async name=>f.db.run("INSERT INTO role_assignments VALUES ($1,$2,$3,0) ON CONFLICT (user_id) DO UPDATE SET role=excluded.role",[MEMBER,name,OWNER]);
  await role("studio");await f.allow(owner,"publish",{roles:["studio"]});
  const {body:{publish_token:token}}=await f.request("/api/webs/demo/publish-token",{session:member,method:"POST",body:{}});
  let n=0;const upload=async()=>(await f.ingest(token,`v${++n}`)).status;
  assert.equal(await upload(),201);
  await role("paid");assert.equal(await upload(),401,"the role that publishes is no longer theirs");
  await role("studio");assert.equal(await upload(),201,"what they may do again, the token does again");
  await f.db.run("UPDATE identities SET is_guest=true WHERE user_id=$1",[MEMBER]);assert.equal(await upload(),401,"a guest");
  await f.db.run("UPDATE identities SET is_guest=false WHERE user_id=$1",[MEMBER]);assert.equal(await upload(),201);
  await f.allow(owner,"read",{user_ids:[ADMIN]});assert.equal(await upload(),401,"they may not see the web");
  await f.allow(owner,"read",{all_internal:true});assert.equal(await upload(),201);
  const access=matrix.roles.find(entry=>entry.id==="studio").access,level=access.webs;
  t.after(()=>{access.webs=level;});
  access.webs="none";assert.equal(await upload(),401,"the section is closed to their role");
});

test("a publish token made by a Plane administrator or for a Plane project lasts while Plane says so",async t=>{
  const f=await fixture(t),admin=await f.login(ADMIN,20,[PROJECT]),created=await f.create(admin,"demo",{project_id:PROJECT}),token=created.body.publish_token;
  assert.equal(created.status,201);assert.equal((await f.ingest(token,"v1")).status,201);
  // Each visit to the portal brings what Plane says of them now.
  const visit=async(plane_role,projects)=>assert.equal((await f.request("/auth/session",{session:await f.login(ADMIN,plane_role,projects)})).status,200);
  await visit(20,[]);assert.equal((await f.ingest(token,"v2")).status,401,"out of the project of this web");
  await visit(20,[PROJECT]);assert.equal((await f.ingest(token,"v3")).status,201);
  await visit(15,[PROJECT]);assert.equal((await f.ingest(token,"v4")).status,401,"no longer an administrator in Plane");
});

test("deployment healthcheck bypasses Host routing only for exact GET /healthz",async t=>{
  const f=await fixture(t),owner=await f.login();
  for(const host of ["plane-mcp:8000","vista.oiksys.example","unknown.invalid"]) {
    const result=await f.request("/healthz",{host,session:owner});
    assert.equal(result.status,200,host);assert.deepEqual(result.body,{status:"ok",slot:null,version:null});
    assert.equal(result.headers["set-cookie"],undefined);
    assert.equal(result.headers["cache-control"],"private, no-store");
  }
  for(const path of ["/shell/","/auth/login","/api/webs","/healthz/","/healthz?probe=1","/%68ealthz"])
    assert.equal((await f.request(path,{host:"unknown.invalid"})).status,404,path);
  for(const method of ["HEAD","POST"]) assert.equal((await f.request("/healthz",{host:"plane-mcp:8000",method})).status,404,method);
  assert.equal(f.calls,0,"healthcheck must not authenticate or request Plane identity");
});
