import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { mkdir, readFile, writeFile, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { createBffServer } from "../src/server.mjs";
import { generateKeyPairSync, verify } from "node:crypto";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { ClientRegistry, parseRegistryServices } from "../src/clientes.mjs";
import { testDb } from "../test-support/pg.mjs";
import { seedMembership } from '../src/membership.mjs';
import { INTERNAL_ORIGIN, ISSUER, PUBLIC_ORIGIN, RESOURCE, CALLBACK } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { build } from "../test-support/build.mjs";

const OWNER = "00000000-0000-4000-8000-000000000001", MEMBER = "00000000-0000-4000-8000-000000000002", GUEST = "00000000-0000-4000-8000-000000000003";
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
async function fixture(t, { formatApprovalsEnabled = false, staticFiles = {}, identity, clientRegistry, mcpConnect = false, membershipMode = '0', tools = false, personCacheTtl = 0, homeTiming, timingLog } = {}) {
  const temp = await tempDir(t, "nexo-bff-");
  let clock = Date.now(), sequence = 0;
  const secret = "synthetic-" + "s".repeat(40), codes = new Map(), refresh = new Map(), access = new Map();
  const counts = { code: 0, refresh: 0, revoke: 0, trap: 0, approval: 0 };
  const control = { tokenFailure: false, revokeFailure: false, redirect: false, meUser: null, meFailure: false };
  const users = new Map([[OWNER,20],[MEMBER,15],[GUEST,5]]);
  function pair(user) {
    const n = ++sequence, value = { access_token: `access-${n}-synthetic`, refresh_token: `refresh-${n}-synthetic`, token_type: "Bearer", scope: control.tokenScope ?? (formatApprovalsEnabled ? "nexo nexo.approve" : "nexo"), expires_in: 3600 };
    access.set(value.access_token, user); refresh.set(value.refresh_token, user); return value;
  }
  const trap = createServer((req,res) => { counts.trap++; res.end("must not be contacted"); });
  trap.listen(0,"127.0.0.1"); await once(trap,"listening"); t.after(() => close(trap));
  const issuer = createServer(async (req,res) => {
    const url = new URL(req.url,"http://fake");
    if (url.pathname === "/oauth/token" || url.pathname === "/oauth/revoke") {
      assert.equal(req.headers.authorization, "Basic " + Buffer.from("nexo:" + secret).toString("base64"));
      assert.equal(req.headers.cookie, undefined);
      const chunks=[]; for await (const chunk of req) chunks.push(chunk);
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      if (url.pathname === "/oauth/revoke") {
        counts.revoke++;
        if (control.revokeGate) { control.revokeGate.started?.(); await control.revokeGate.promise; }
        if (control.revokeFailure) return res.writeHead(503).end('{"error":"server_error"}');
        const user = refresh.get(form.get("token"));
        refresh.delete(form.get("token"));
        for (const [key,value] of access) if (value === user) access.delete(key);
        return res.end("{}");
      }
      assert.equal(form.get("resource"),RESOURCE);
      const isCode = form.get("grant_type") === "authorization_code";
      counts[isCode ? "code" : "refresh"]++;
      if (!isCode && control.refreshGate) { control.refreshGate.started?.(); await control.refreshGate.promise; }
      if (control.tokenFailure) return res.writeHead(503).end('{"error":"server_error"}');
      let user;
      if (isCode) {
        const record = codes.get(form.get("code")); codes.delete(form.get("code"));
        if (!record || createHash("sha256").update(form.get("code_verifier")).digest("base64url") !== record.challenge) return res.writeHead(400).end('{"error":"invalid_grant"}');
        assert.equal(form.get("redirect_uri"),CALLBACK); user = record.user;
      } else {
        user = refresh.get(form.get("refresh_token")); refresh.delete(form.get("refresh_token"));
        if (!user) return res.writeHead(400).end('{"error":"invalid_grant"}');
      }
      return res.end(JSON.stringify(pair(user)));
    }
    const user = access.get(req.headers.authorization?.replace(/^Bearer /,""));
    if (!user) return res.writeHead(401).end('{"error":{"code":"invalid_token"}}');
    if (url.pathname === "/nexo/estudio/format-approvals/") {
      counts.approval++;
      assert.equal(req.method,"POST");assert.equal(req.headers["content-type"],"application/json");
      assert.equal(req.headers.cookie,undefined);assert.equal(url.search,"");
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const body=JSON.parse(Buffer.concat(chunks));control.lastApproval=body;
      assert.equal(body.workspace,"demo");
      if(control.approvalRedirect)return res.writeHead(302,{location:`http://127.0.0.1:${trap.address().port}/stolen`}).end();
      if(control.approvalError)return res.writeHead(control.approvalError).end('{"error":{"code":"insufficient_scope"}}');
      if(control.approvalMalformed)return res.end(JSON.stringify({schema_version:"nexo-format-approvals.v1",request_id:"wrong",results:[]}));
      return res.end(JSON.stringify({schema_version:"nexo-format-approvals.v1",request_id:body.request_id,
        results:body.items.map((item,i)=>i===0?{execution_id:item.execution_id,status:"approved",review_version:1}:{execution_id:item.execution_id,status:"failed",error:{code:"author_cannot_approve",status:403}})}));
    }
    assert.equal(url.searchParams.get("workspace"),"demo");
    if (control.redirect) return res.writeHead(302,{ location:`http://127.0.0.1:${trap.address().port}/stolen` }).end();
    if (url.pathname === "/nexo/me" && control.meFailure) return res.writeHead(503).end('{"error":{"code":"section_unavailable"}}');
    if (url.pathname === "/nexo/me" && control.meGate) { control.meGate.started(); await control.meGate.promise; }
    if (url.pathname === "/nexo/me") return res.end(JSON.stringify({ schema_version:"nexo-me.v1",user:{id:control.meUser ?? user,display_name:control.names?.[user] ?? "Synthetic",is_superuser:true},workspace:{slug:"demo",role:users.get(user)},projects:[] }));
    if(control.sectionError)return res.writeHead(control.sectionError.status).end(JSON.stringify({error:{code:control.sectionError.code}}));
    if(control.sectionBody)return res.end(JSON.stringify(control.sectionBody));
    return res.end(JSON.stringify({ schema_version:"synthetic-section", user_id:user }));
  });
  issuer.listen(0,"127.0.0.1"); await once(issuer,"listening"); t.after(() => close(issuer));
  const dist=join(temp,"dist"); await mkdir(join(dist,"shell"),{recursive:true});
  if (tools) await mkdir(join(temp, "tools"));
  await writeFile(join(dist,"index.html"),"public homepage"); await writeFile(join(dist,"shell/index.html"),"private shell template");
  await mkdir(join(dist,"tu-proyecto")); await writeFile(join(dist,"tu-proyecto/index.html"),"guest project template");
  for (const [path, data] of Object.entries(staticFiles)) {
    const target = join(dist, path); await mkdir(dirname(target), { recursive: true }); await writeFile(target, data);
  }
  const calls=[];
  const fetchImpl=(url,options)=>{
    const target = new URL(url); assert.equal(target.origin,INTERNAL_ORIGIN); assert.equal(options.redirect,"error");
    calls.push({ path:target.pathname, query:target.search, auth:options.headers.authorization });
    if (control.unreachable) return Promise.reject(Object.assign(new TypeError("fetch failed"),{cause:{code:"ECONNREFUSED"}}));
    return fetch(`http://127.0.0.1:${issuer.address().port}${target.pathname}${target.search}`,options);
  };
  const db=await testDb(t), key=randomBytes(32);
  const config={formatApprovalsEnabled,key,secret,ownerIds:[OWNER],matrix,workspace:"demo",websDir:join(temp,"webs"),dist,identity,clientRegistry,mcpConnect,membershipMode, personCacheTtl, homeTiming, ...(tools ? { herramientas: { dir: join(temp, "tools") } } : {})};
  // Another instance with the same database and the same key: what bff-a and bff-b will be.
  async function instance() {
    const other=createBffServer(config,{fetchImpl,now:()=>clock,db,timingLog});
    other.listen(0,"127.0.0.1"); await once(other,"listening"); t.after(()=>close(other));
    return other;
  }
  const server=await instance();
  const origin=`http://127.0.0.1:${server.address().port}`;
  const request=(path,options={})=>fetch(origin+path,{redirect:"manual",...options});
  async function beginLogin(user=OWNER, query="") {
    const start=await request("/auth/login"+query), location=new URL(start.headers.get("location"));
    assert.equal(location.origin,ISSUER); assert.equal(location.searchParams.get("scope"),formatApprovalsEnabled ? "nexo nexo.approve offline_access" : "nexo offline_access");
    assert.equal(location.searchParams.get("code_challenge_method"),"S256");
    const flow=start.headers.getSetCookie()[0].split(";")[0], code="code-"+sequence+"-"+Math.random();
    codes.set(code,{user,challenge:location.searchParams.get("code_challenge")});
    const callback="/auth/callback?"+new URLSearchParams({state:location.searchParams.get("state"),iss:ISSUER,code});
    return { flow, callback };
  }
  async function login(user=OWNER, previousCookie) {
    const { flow, callback } = await beginLogin(user);
    const result=await request(callback,{headers:{cookie:[previousCookie,flow].filter(Boolean).join("; ")}});
    return { result, callback, flow, cookie:result.headers.getSetCookie().find(s=>s.startsWith("__Host-nexo="))?.split(";")[0] };
  }
  const authenticated=(cookie,path,options={})=>request(path,{...options,headers:{cookie,...options.headers}});
  return {server,db,config,fetchImpl,instance,temp,dist,request,login,beginLogin,authenticated,counts,control,calls,users,access,advance:ms=>{clock+=ms;}};
}

test('module identity stays absent without configuration while native login and session keep working', async t => {
  const f = await fixture(t);
  for (const path of ['/internal/auth/v1/verify', '/internal/identity/v1/me']) {
    const response = await f.request(path, { headers: { 'x-oiksys-module': 'anuncios', 'x-oiksys-identity': 'forged' } });
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-oiksys-identity'), null);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(await response.text(), 'No encontrado');
  }
  const login = await f.login(); assert.equal(login.result.status, 303);
  const session = await f.authenticated(login.cookie, '/auth/session');
  assert.equal(session.status, 200); assert.equal((await session.json()).user.id, OWNER);
});

test("PKCE callback, host cookie, issuer and encrypted persistent session",async t=>{
  const f=await fixture(t), login=await f.login(); assert.equal(login.result.status,303);
  const cookie=login.result.headers.getSetCookie().find(s=>s.startsWith("__Host-nexo="));
  for (const attr of ["Secure","HttpOnly","SameSite=Lax","Path=/"]) assert.ok(cookie.includes(attr));
  assert.ok(!cookie.includes("Domain=")); assert.ok(!cookie.includes("access-"));
  const response=await f.authenticated(login.cookie,"/auth/session",{headers:{"if-none-match":"*"}}), value=await response.json();
  assert.deepEqual(value.workspace,{slug:"demo"}); assert.equal(value.user.id,OWNER); assert.equal(value.user.can_manage_roles,true); assert.ok(value.csrf_token);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  const row=(await f.db.query("SELECT tokens FROM sessions"))[0]; assert.ok(!row.tokens.includes("access-")); assert.ok(!row.tokens.includes("refresh-"));
  assert.equal(response.headers.get("etag"),null);
  for (const [cookie,body] of [[null,"public homepage"],[login.cookie,"private shell template"]]) {
    const page=await f.request("/",{headers:{...(cookie?{cookie}:{}),"if-none-match":"*"}});
    assert.equal(page.status,200); assert.equal(page.headers.get("cache-control"),"private, no-store");
    assert.equal(page.headers.get("etag"),null); assert.equal(await page.text(),body);
  }
  assert.equal((await f.authenticated(login.flow,login.callback)).status,400); assert.equal(f.counts.code,1);
});

test("a single app (#96): with no session only the sign-in; each page returns after signing in and the data asks for a session",async t=>{
  const f=await fixture(t,{staticFiles:{"aplicaciones/index.html":"team apps","apps/plane/index.html":"plane card","guias/video/x.mp4":"video","guias/videos.json":"[]",
    "search-index.json":"[]","roles.json":"{}","profile-catalog.json":"{}","_shell/v1/nav.json":"{}","notes.txt":"x","styles.css":"body{}","app.js":"//",
    "manifest.webmanifest":"{}","incidencias/index.html":"team issues","brand/favicon.svg":"<svg/>","brand/rubik.woff2":"font"}});
  for(const path of ["/","/index.html"]){const page=await f.request(path);assert.equal(page.status,200,path);assert.equal(await page.text(),"public homepage");}
  for(const [path,location] of [["/aplicaciones/","/?next=%2Faplicaciones%2F"],["/aplicaciones","/?next=%2Faplicaciones"],["/apps/plane/","/?next=%2Fapps%2Fplane%2F"],["/incidencias/","/?next=%2Fincidencias%2F"],
      ["/x/..%2Faplicaciones/","/?next=%2Faplicaciones%2F"],["/aplicaciones/index.html","/"],["/shell/","/"],["/shell/index.html","/"],["/tu-proyecto/","/?next=%2Ftu-proyecto%2F"],["/no-existe/","/?next=%2Fno-existe%2F"]]){
    const page=await f.request(path);assert.equal(page.status,302,path);assert.equal(page.headers.get("location"),location,path);assert.equal(await page.text(),"");
  }
  for(const path of ["/guias/video/x.mp4","/guias/videos.json","/search-index.json","/roles.json","/profile-catalog.json","/_shell/v1/nav.json","/notes.txt","/x/..%2Froles.json","/brand/..%2Froles.json"]){
    const response=await f.request(path);assert.equal(response.status,401,path);assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(await response.text(),"");
  }
  for(const path of ["/styles.css","/app.js","/manifest.webmanifest","/brand/favicon.svg","/brand/rubik.woff2"]){const r=await f.request(path);assert.equal(r.status,200,path);await r.arrayBuffer();}
  assert.equal(f.calls.length,0,"sin sesión no se consulta Plane");
  const {flow,callback}=await f.beginLogin(OWNER,"?next="+encodeURIComponent("/aplicaciones/"));
  const result=await f.request(callback,{headers:{cookie:flow}}),cookie=result.headers.getSetCookie().find(s=>s.startsWith("__Host-nexo=")).split(";")[0];
  assert.equal(result.status,303);assert.equal(result.headers.get("location"),"/aplicaciones/");
  assert.equal(await (await f.authenticated(cookie,"/aplicaciones/")).text(),"team apps");
  assert.equal(await (await f.authenticated(cookie,"/incidencias/")).text(),"team issues");
  for(const path of ["/","/index.html"])assert.equal(await (await f.authenticated(cookie,path)).text(),"private shell template",path);
  const video=await f.authenticated(cookie,"/guias/video/x.mp4");
  assert.equal(video.status,200);assert.equal(video.headers.get("cache-control"),"private, max-age=3600, must-revalidate");assert.equal(await video.text(),"video");
  assert.equal((await f.authenticated(cookie,"/roles.json")).status,200);
  const tray = "/next/bandeja/?ver=todo";
  const trayLogin = await f.beginLogin(OWNER, "?" + new URLSearchParams({ next: tray }));
  const trayBack = await f.request(trayLogin.callback, { headers: { cookie: trayLogin.flow } });
  assert.equal(trayBack.status, 303);
  assert.equal(trayBack.headers.get("location"), tray);
  for(const next of ["//evil.test/","https://evil.test/","/\\evil.test","/aplicaciones/?x=1","/aplicaciones/#app","/shell/","/../","/%2e%2e/","/Aplicaciones/","/a/".repeat(80),tray+"&next=//evil.test/"]){
    const login=await f.beginLogin(OWNER,"?"+new URLSearchParams({next}));
    const back=await f.request(login.callback,{headers:{cookie:login.flow}});
    assert.equal(back.status,303,next);assert.equal(back.headers.get("location"),"/",next);
  }
});

test("wrong issuer/state and tampered flow do not exchange a code",async t=>{
  const f=await fixture(t), start=await f.request("/auth/login"), url=new URL(start.headers.get("location"));
  const flow=start.headers.getSetCookie()[0].split(";")[0];
  for (const query of [{state:url.searchParams.get("state"),iss:"https://evil.test"},{state:"wrong",iss:ISSUER}]) {
    const result=await f.request("/auth/callback?"+new URLSearchParams({...query,code:"unused"}),{headers:{cookie:flow}}); assert.equal(result.status,400);
  }
  assert.equal((await f.request("/auth/callback?code=unused",{headers:{cookie:flow+"tampered"}})).status,400); assert.equal(f.counts.code,0);
});

test("native guest gets Tu proyecto before any team HTML; native membership, not presentation role, selects the shell",async t=>{
  const f=await fixture(t,{staticFiles:{"noticias/index.html":"team news","guias/index.html":"team guides","aplicaciones/index.html":"team apps","shell.js":"member script"}});
  const guest=await f.login(GUEST), member=await f.login(MEMBER), owner=await f.login();
  // Administración no longer assigns «client» to the team (RoleStore.confirm refuses it); a row written before that still counts as presentation only.
  await f.db.run("INSERT INTO role_assignments VALUES ($1, 'client', $2, 0)",[MEMBER,OWNER]);
  const presentation=await (await f.authenticated(member.cookie,"/auth/session")).json();
  assert.equal(presentation.user.role,"client");assert.equal(presentation.user.is_guest,false);
  const before=f.calls.length;
  for(const path of ["/","/shell","/shell/","/shell/index.html","/index.html","/aplicaciones/","/noticias","/noticias/","/guias/","/bienvenida/","/bienvenida/index.html"]){
    const page=await f.authenticated(guest.cookie,path,{headers:{"if-none-match":"*"}});
    assert.equal(page.status,200);assert.equal(await page.text(),"guest project template");
    assert.equal(page.headers.get("cache-control"),"private, no-store");assert.equal(page.headers.get("etag"),null);
  }
  assert.ok(f.calls.slice(before).every(call=>call.path==="/nexo/me"),"no se pide ninguna sección");
  assert.equal(await (await f.authenticated(member.cookie,"/")).text(),"private shell template");
  assert.equal(await (await f.authenticated(owner.cookie,"/noticias/")).text(),"team news");
  const assetCalls=f.calls.length;
  assert.equal(await (await f.authenticated(guest.cookie,"/shell.js")).text(),"member script");
  assert.equal(f.calls.length,assetCalls,"los assets no consultan me");
  f.users.set(MEMBER,5);
  assert.equal(await (await f.authenticated(member.cookie,"/shell/")).text(),"guest project template","una baja nativa se aplica en la siguiente navegación");
  f.control.meFailure=true;
  assert.equal((await f.authenticated(guest.cookie,"/shell/")).status,503,"sin identidad vigente no se sirve el menú interno");
});

test("the no-access page is visible with a client session, without opening other team pages (#428)", async t => {
  const out = await tempDir(t, "sin-acceso-build-");
  await build(out);
  const html = await readFile(join(out, "_shell/sin-acceso/tableros/index.html"), "utf8");
  const f = await fixture(t, { staticFiles: { "_shell/sin-acceso/tableros/index.html": html, "_shell/sin-acceso/otro/index.html": "privado" } });
  const guest = await f.login(GUEST);
  for (const path of ["/_shell/sin-acceso/tableros/", "/_shell/sin-acceso/tableros/index.html"]) {
    const response = await f.authenticated(guest.cookie, path);
    assert.equal(response.status, 200); assert.equal(await response.text(), html);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(await (await f.authenticated(guest.cookie, "/_shell/sin-acceso/otro/")).text(), "guest project template");
  const homeLink = html.match(/href="([^"]+)">Ir a Inicio/)?.[1];
  assert.equal(homeLink, "/#home");
  const home = await f.authenticated(guest.cookie, homeLink);
  assert.equal(home.status, 200); assert.equal(await home.text(), "guest project template");
  assert.equal((await (await f.authenticated(guest.cookie, "/auth/session")).json()).user.is_guest, true);
  const anonymous = await f.request("/_shell/sin-acceso/tableros/");
  assert.equal(anonymous.status, 302); assert.equal(anonymous.headers.get("location"), "/");
  f.control.meFailure = true;
  assert.equal((await f.authenticated(guest.cookie, "/_shell/sin-acceso/tableros/")).status, 503);
});

test("refresh rotates exactly once for concurrent requests",async t=>{
  const f=await fixture(t), login=await f.login(); f.advance(3600_000);
  const responses=await Promise.all([f.authenticated(login.cookie,"/auth/session"),f.authenticated(login.cookie,"/auth/session")]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]); assert.equal(f.counts.refresh,1);
  const record=await f.server.sessionStore.get(login.cookie.split("=")[1]); assert.equal(record.tokens.refresh_token,"refresh-2-synthetic");
});

test("lost refresh response closes session and never retries consumed refresh",async t=>{
  const f=await fixture(t), login=await f.login(); f.advance(3600_000); f.control.tokenFailure=true;
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,401);
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,401); assert.equal(f.counts.refresh,1);
});

test("a failed refresh takes the first page to sign-in while the API still answers 401", async t => {
  const f = await fixture(t, { staticFiles: { "next/entrada/index.html": "entry" } });
  f.config.newFrame = true;
  for (const [path, status, result] of [
    ["/", 200, "public homepage"], ["/next/", 200, "entry"],
    ["/next/clientes/?untrusted=1", 302, "/next/?next=%2Fnext%2Fclientes%2F"],
    ["/perfil/", 302, "/?next=%2Fperfil%2F"],
  ]) {
    f.control.tokenFailure = false;
    const { cookie } = await f.login();
    f.advance(3600_000);
    f.control.tokenFailure = true;
    const response = await f.authenticated(cookie, path);
    assert.equal(response.status, status, path);
    assert.equal(status === 302 ? response.headers.get("location") : await response.text(), result);
    assert.ok(response.headers.getSetCookie().some(line => line.startsWith("__Host-nexo=;")));
    assert.equal((await f.authenticated(cookie, "/auth/session")).status, 401);
  }
  f.control.tokenFailure = false;
  const { cookie } = await f.login();
  f.advance(3600_000);
  f.control.unreachable = true;
  assert.equal((await f.authenticated(cookie, "/next/")).status, 503);
  f.control.unreachable = false;
  assert.equal((await f.authenticated(cookie, "/auth/session")).status, 200);
  f.advance(7 * 3600_000);
  assert.equal((await f.authenticated(cookie, "/auth/session")).status, 401);
});

test("a failed refresh on the first module page returns to sign-in while module APIs keep the 401", async t => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const f = await fixture(t, { identity: { signer: createIdentitySigner({ privateKey, kid: "test-key" }),
    isInternalRequest: async (_req, peer) => peer === "proxy" } });
  const verifyPage = (cookie, module, method, uri) => f.authenticated(cookie, "/internal/auth/v1/verify", {
    headers: { "x-oiksys-module": module, "x-forwarded-method": method, "x-forwarded-uri": uri, accept: "text/html" },
  });
  for (const module of ["anuncios", "crm", "tableros", "equipo"]) {
    const path = "/" + module + "/";
    for (const [method, uri] of [["GET", path + "?untrusted=1"], ["HEAD", path], ["GET", "/api/" + module + "/data"]]) {
      f.control.tokenFailure = false;
      const { cookie } = await f.login();
      f.advance(3600_000);
      f.control.tokenFailure = true;
      const response = await verifyPage(cookie, module, method, uri);
      assert.equal(response.headers.get("x-oiksys-identity"), null);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.ok(response.headers.getSetCookie().some(line => line.startsWith("__Host-nexo=;")));
      if (uri.startsWith("/api/")) {
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("location"), null);
        assert.equal((await response.json()).error.code, "authentication_required");
      } else {
        assert.equal(response.status, 302);
        assert.equal(response.headers.get("location"), "/?next=" + encodeURIComponent(path));
        assert.equal(await response.text(), "");
      }
    }
  }
  f.control.tokenFailure = false;
  const { cookie } = await f.login();
  f.advance(3600_000);
  f.control.unreachable = true;
  const unavailable = await verifyPage(cookie, "crm", "GET", "/crm/");
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("location"), null);
  f.control.unreachable = false;
  assert.equal((await verifyPage(cookie, "crm", "GET", "/crm/")).status, 204);
});

test("the agency session lasts through the next day", async t => {
  const { checkDemoSession } = await import("../test-support/demo-session.mjs");
  const { startExample } = await import("../deploy/example/server.mjs");
  await checkDemoSession(t, startExample);
});

test("logout requires CSRF+Origin, deletes local session and retries only revocation",async t=>{
  const f=await fixture(t), login=await f.login(), session=await (await f.authenticated(login.cookie,"/auth/session")).json();
  assert.equal((await f.authenticated(login.cookie,"/auth/logout",{method:"POST"})).status,403);
  assert.equal((await f.authenticated(login.cookie,"/auth/logout",{method:"POST",headers:{origin:"https://evil.test","x-csrf-token":session.csrf_token}})).status,403);
  f.control.revokeFailure=true; f.control.revokeGate=Promise.withResolvers();
  assert.equal((await f.authenticated(login.cookie,"/auth/logout",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token}})).status,200);
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,401);
  assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM revocations"))[0].n,1);
  const pending=f.server.flushRevocations(); f.control.revokeGate.resolve(); await pending;
  f.control.revokeFailure=false; await f.server.flushRevocations();
  assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM revocations"))[0].n,0); assert.equal(f.counts.revoke,2);
});

test("logout response does not wait for a pending revocation",async t=>{
  const f=await fixture(t), login=await f.login();
  const session=await (await f.authenticated(login.cookie,"/auth/session")).json();
  const started=Promise.withResolvers();
  f.control.revokeGate={...Promise.withResolvers(),started:started.resolve};
  try {
    const response=f.authenticated(login.cookie,"/auth/logout",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token}});
    await started.promise;
    // Compares the real order; an OAuth timeout does not count as an immediate answer either.
    const result=await Promise.race([
      response,
      f.server.flushRevocations().then(()=>{throw new Error("revocation finished before logout response");}),
    ]);
    assert.equal(result.status,200); assert.equal(await f.server.sessionStore.get(login.cookie.split("=")[1]),null);
    assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM revocations"))[0].n,1);
  } finally { f.control.revokeGate.resolve(); await f.server.flushRevocations(); }
});

test("logout works during MCP outage without me or refresh",async t=>{
  const f=await fixture(t), login=await f.login();
  const session=await (await f.authenticated(login.cookie,"/auth/session")).json();
  const beforeMe=f.calls.filter(call=>call.path==="/nexo/me").length;
  f.advance(3600_000); f.control.tokenFailure=true; f.control.meFailure=true; f.control.revokeFailure=true;
  const result=await f.authenticated(login.cookie,"/auth/logout",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token}});
  assert.equal(result.status,200);
  assert.ok(result.headers.getSetCookie().some(value=>value.startsWith("__Host-nexo=;")&&value.includes("Max-Age=0")));
  assert.equal(await f.server.sessionStore.get(login.cookie.split("=")[1]),null);
  assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM revocations"))[0].n,1);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/me").length,beforeMe);
  assert.equal(f.counts.refresh,0);
});

test("no redirect or public backend fallback, including identity reads",async t=>{
  const f=await fixture(t), login=await f.login(); f.control.redirect=true;
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,503); assert.equal(f.counts.trap,0);
  assert.ok(f.calls.every(call=>call.path.startsWith("/nexo/")||call.path.startsWith("/oauth/")));
});

test("native guest is Client; superuser claim does not bootstrap Nexo",async t=>{
  const f=await fixture(t), guest=await f.login(GUEST), member=await f.login(MEMBER);
  const value=await (await f.authenticated(guest.cookie,"/auth/session")).json(); assert.equal(value.user.role,"client"); assert.equal(value.user.is_guest,true);
  assert.equal((await f.authenticated(guest.cookie,"/api/sections/studio")).status,403);
  assert.equal((await f.authenticated(member.cookie,"/api/admin/roles")).status,403);
});

test('panel changes local membership on the next request even while Plane reports team', async t => {
  const f = await fixture(t, { membershipMode: '1' });
  await f.db.run("INSERT INTO local_membership VALUES ($1,'team'),($2,'team'),($3,'client')", [OWNER, MEMBER, GUEST]);
  const owner = await f.login(), member = await f.login(MEMBER), guest = await f.login(GUEST);
  const ownerSession = await (await f.authenticated(owner.cookie, '/auth/session')).json();
  assert.equal((await (await f.authenticated(member.cookie, '/auth/session')).json()).user.is_guest, false);
  assert.equal((await (await f.authenticated(guest.cookie, '/auth/session')).json()).user.is_guest, true);
  const opts = { method: 'PUT', headers: { origin: PUBLIC_ORIGIN, 'x-csrf-token': ownerSession.csrf_token, 'content-type': 'application/json' },
    body: JSON.stringify({ user_id: MEMBER, member_type: 'client' }) };
  assert.equal((await f.authenticated(member.cookie, '/api/admin/membership', opts)).status, 403);
  assert.equal((await f.authenticated(owner.cookie, '/api/admin/membership', opts)).status, 200);
  assert.equal((await (await f.authenticated(member.cookie, '/auth/session')).json()).user.is_guest, true);
  assert.equal((await f.authenticated(member.cookie, '/api/sections/studio')).status, 403);
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM local_membership_audit'))[0].n, 1);
  await f.db.run('DELETE FROM local_membership WHERE user_id=$1', [MEMBER]);
  assert.equal((await f.authenticated(member.cookie, '/auth/session')).status, 403);
});

test('a slot cannot report healthy before its membership mode is recorded', async t => {
  const f = await fixture(t);
  assert.equal(await f.server.membershipReady, true);
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM permisos_cambios WHERE tabla='local_membership_mode'"))[0].n, 0);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const db = { ...f.db, tx: async callback => { await gate; return f.db.tx(callback); } };
  const server = createBffServer({ ...f.config, membershipMode: '1' }, { db, fetchImpl: f.fetchImpl });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => close(server));
  const response = fetch(`http://127.0.0.1:${server.address().port}/healthz`);
  assert.equal(await Promise.race([response.then(() => 'answered'), new Promise(resolve => setTimeout(() => resolve('pending'), 50))]), 'pending');
  release();
  assert.equal((await response).status, 200);
  assert.equal((await f.db.query('SELECT mode FROM local_membership_mode WHERE id=1'))[0].mode, '1');
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM permisos_cambios WHERE tabla='local_membership_mode'"))[0].n, 1);
});

test('seeding with the flag off leaves session responses byte-for-byte unchanged', async t => {
  const f = await fixture(t), member = await f.login(MEMBER), guest = await f.login(GUEST);
  const read = async login => (await f.authenticated(login.cookie, '/auth/session')).text();
  const before = [await read(member), await read(guest)];
  await seedMembership(f.db);
  assert.deepEqual([await read(member), await read(guest)], before);
});

test('both BFF slots use the same database mode in the permissions snapshot', async t => {
  const f = await fixture(t);
  const member = await f.login(MEMBER);
  await new ClientRegistry(f.db, () => 1).create(OWNER, { name: 'Synthetic client' }, async () => true);
  await f.db.run("INSERT INTO permisos_persona VALUES ($1,'anuncios','leer',$2,$3,0)", [MEMBER, JSON.stringify('*'), OWNER]);
  await f.db.run("INSERT INTO local_membership VALUES ($1,'client')", [MEMBER]);
  const before = await f.server.permisosStore.clients(MEMBER, 'anuncios', 'leer');
  assert.equal(before.clientes.length, 1);
  const second = createBffServer({ ...f.config, membershipMode: '1' }, { db: f.db, fetchImpl: f.fetchImpl });
  second.listen(0, '127.0.0.1'); await once(second, 'listening'); t.after(() => close(second));
  assert.equal(await second.membershipReady, true);
  const [oldSlot, newSlot] = await Promise.all([
    f.server.permisosStore.clients(MEMBER, 'anuncios', 'leer'), second.permisosStore.clients(MEMBER, 'anuncios', 'leer')
  ]);
  assert.deepEqual(oldSlot, newSlot);
  assert.deepEqual(oldSlot.clientes, []);
  assert.ok(oldSlot.permisos_version > before.permisos_version);
  assert.equal((await (await f.authenticated(member.cookie, '/auth/session')).json()).user.is_guest, true);
  const rollback = createBffServer({ ...f.config, membershipMode: '0' }, { db: f.db, fetchImpl: f.fetchImpl });
  rollback.listen(0, '127.0.0.1'); await once(rollback, 'listening'); t.after(() => close(rollback));
  assert.equal(await rollback.membershipReady, true);
  const [afterOld, afterNew] = await Promise.all([
    f.server.permisosStore.clients(MEMBER, 'anuncios', 'leer'), second.permisosStore.clients(MEMBER, 'anuncios', 'leer')
  ]);
  assert.deepEqual(afterOld, afterNew);
  assert.equal(afterOld.clientes.length, 1);
  assert.ok(afterOld.permisos_version > oldSlot.permisos_version);
  assert.equal((await (await f.authenticated(member.cookie, '/auth/session')).json()).user.is_guest, false);
});

test("owner confirms roles with audit; profile proposal cannot confer authority",async t=>{
  const f=await fixture(t), owner=await f.login(), member=await f.login(MEMBER), guest=await f.login(GUEST);
  const ownerSession=await (await f.authenticated(owner.cookie,"/auth/session")).json();
  const listaRoles=await (await f.authenticated(owner.cookie,"/api/admin/roles")).json();
  assert.equal(listaRoles.schema_version,"oiksys.roles.v1");
  const options=body=>({method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":ownerSession.csrf_token,"content-type":"application/json"},body:JSON.stringify(body)});
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/roles",options({user_id:GUEST,role:"admin"}))).status,400);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/roles",options({user_id:MEMBER,role:"management"}))).status,200);
  assert.equal((await (await f.authenticated(member.cookie,"/auth/session")).json()).user.can_manage_roles,true);
  const audit=(await f.db.query("SELECT * FROM role_audit"))[0]; assert.equal(audit.actor_id,OWNER); assert.equal(audit.target_id,MEMBER); assert.equal(audit.new_role,"management");
  assert.ok(guest.cookie);
});

test("view-as cannot change bearer identity; changing native identity closes session",async t=>{
  const f=await fixture(t), login=await f.login();
  const view=await (await f.authenticated(login.cookie,"/auth/session?view_as=client&user_id="+MEMBER)).json(); assert.equal(view.user.id,OWNER);
  const value=await (await f.authenticated(login.cookie,"/api/sections/studio")).json(); assert.equal(value.user_id,OWNER);
  f.control.meUser=MEMBER;
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,401);
});

test("static traversal/symlink never serves state or key files",async t=>{
  const f=await fixture(t), outside=join(f.temp,"private-key"); await writeFile(outside,"secret synthetic"); await symlink(outside,join(f.dist,"key.txt"));
  const response=await f.request("/key.txt"); assert.equal(response.status,401); assert.ok(!(await response.text()).includes("secret synthetic"));
  const {cookie}=await f.login(), own=await f.authenticated(cookie,"/key.txt");
  assert.equal(own.status,404); assert.ok(!(await own.text()).includes("secret synthetic"),"con sesión tampoco sale de dist");
  assert.equal((await f.request("/healthz")).status,200);
});

test("static video: MIME of video and subtitles, and byte ranges to jump to a chapter",async t=>{
  const bytes=Buffer.from("0123456789abcdef");
  const f=await fixture(t,{staticFiles:{"guias/video/x.mp4":bytes,"guias/video/x.vtt":"WEBVTT\n"}}),{cookie}=await f.login();
  assert.equal((await f.request("/guias/video/x.mp4")).status,401,"los vídeos son del equipo");
  const whole=await f.authenticated(cookie,"/guias/video/x.mp4");
  assert.equal(whole.status,200); assert.equal(whole.headers.get("content-type"),"video/mp4"); assert.equal(whole.headers.get("accept-ranges"),"bytes");
  assert.equal(Buffer.from(await whole.arrayBuffer()).toString(),bytes.toString());
  const part=await f.authenticated(cookie,"/guias/video/x.mp4",{headers:{range:"bytes=4-7"}});
  assert.equal(part.status,206); assert.equal(part.headers.get("content-range"),"bytes 4-7/16"); assert.equal(await part.text(),"4567");
  const tail=await f.authenticated(cookie,"/guias/video/x.mp4",{headers:{range:"bytes=-3"}});
  assert.equal(tail.status,206); assert.equal(await tail.text(),"def");
  const outside=await f.authenticated(cookie,"/guias/video/x.mp4",{headers:{range:"bytes=99-"}});
  assert.equal(outside.status,416); assert.equal(outside.headers.get("content-range"),"bytes */16"); await outside.arrayBuffer();
  const track=await f.authenticated(cookie,"/guias/video/x.vtt"); assert.equal(track.headers.get("content-type"),"text/vtt; charset=utf-8"); await track.text();
  // The videos are only cached in the browser of whoever signed in; they keep the CSP of the BFF.
  assert.equal(part.headers.get("cache-control"),"private, max-age=3600, must-revalidate"); assert.ok(part.headers.get("content-security-policy"));
});

for(const [section,upstream,schema,field] of [["studio-orientation","estudio-orientacion","nexo-estudio-orientacion.v1","orientacion_creativa"],["studio-ai","estudio-aporta-ia","nexo-estudio-aporta-ia.v1","aporta_ia"]])test(`${section} HTTP relays the complete object under native identity and Studio permissions`,async t=>{
  const f=await fixture(t),login=await f.login();
  const body={schema_version:schema,[field]:{state:"sin_datos",reason:"insufficient_sample",unit:"piece",revision:{state:"sin_datos",observed:9}},next_cursor:{}};
  f.control.sectionBody=body;
  const query=`project_id=${MEMBER}&mine=1&kind=design&from=2026-10-01&to=2026-10-24`;
  const response=await f.authenticated(login.cookie,`/api/sections/${section}?`+query);
  assert.equal(response.status,200);assert.match(response.headers.get("cache-control"),/no-store/);assert.deepEqual(await response.json(),body);
  const call=f.calls.findLast(call=>call.path===`/nexo/${upstream}`),params=new URLSearchParams(call.query);
  assert.equal(call.auth.startsWith("Bearer "),true);assert.equal(params.get("workspace"),"demo");
  for(const [key,value] of new URLSearchParams(query))assert.equal(params.get(key),value);
  const count=f.calls.filter(call=>call.path===`/nexo/${upstream}`).length;
  for(const query of ["cursor_pending=opaque","workspace=foreign","mine=0&mine=1","view_as=admin"])
    assert.equal((await f.authenticated(login.cookie,`/api/sections/${section}?`+query)).status,400);
  const guest=await f.login(GUEST);assert.equal((await f.authenticated(guest.cookie,`/api/sections/${section}`)).status,403);
  assert.equal(f.calls.filter(call=>call.path===`/nexo/${upstream}`).length,count);
  f.control.sectionBody=null;f.control.sectionError={status:409,code:"read_limit"};
  const limit=await f.authenticated(login.cookie,`/api/sections/${section}`);assert.equal(limit.status,409);assert.deepEqual(await limit.json(),{error:{code:"read_limit"}});
});

 test("section HTTP preserves team/mine/cursor and rejects user-controlled authority",async t=>{
  const f=await fixture(t), login=await f.login();
  const query="project_id="+MEMBER+"&mine=1&from=2026-10-01&to=2026-10-20&cursor_pending=.opaque%3Asigned";
  assert.equal((await f.authenticated(login.cookie,"/api/sections/studio?"+query)).status,200);
  const forwarded=new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/estudio").query);
  assert.equal(forwarded.get("workspace"),"demo"); assert.equal(forwarded.get("mine"),"1");assert.equal(forwarded.get("cursor_pending"),".opaque:signed");
  assert.equal((await f.authenticated(login.cookie,"/api/sections/today")).status,200);
  assert.equal(new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/hoy").query).toString(),"workspace=demo");
  assert.equal((await f.authenticated(login.cookie,"/api/sections/today?mine=1")).status,400);
  const before=f.calls.filter(call=>call.path==="/nexo/estudio").length;
  for(const invalid of ["workspace=foreign","user_id="+GUEST,"mine=1&mine=0","limit=51","cursor=opaque","cursor_pending="])
    assert.equal((await f.authenticated(login.cookie,"/api/sections/studio?"+invalid)).status,400);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/estudio").length,before);
  const report="project_id="+MEMBER+"&from=2026-10-01&to=2026-10-20&compare_from=2026-09-01&compare_to=2026-09-20&granularity=week";
  assert.equal((await f.authenticated(login.cookie,"/api/sections/results?"+report)).status,200);
  assert.equal(new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/resultados").query).get("granularity"),"week");
});

test("Inicio: notifications and notices with no filters, only with Inicio, and notices cut by role",async t=>{
  const f=await fixture(t), owner=await f.login(), member=await f.login(MEMBER), guest=await f.login(GUEST);
  for(const [section,native] of [["notifications","/nexo/notificaciones"],["notices","/nexo/avisos"]]){
    assert.equal((await f.authenticated(owner.cookie,"/api/sections/"+section)).status,200);
    assert.equal(new URLSearchParams(f.calls.findLast(call=>call.path===native).query).toString(),"workspace=demo");
    const before=f.calls.filter(call=>call.path===native).length;
    for(const invalid of ["mine=1","project_id="+MEMBER,"user_id="+GUEST,"workspace=foreign","cursor_items=x"])
      assert.equal((await f.authenticated(owner.cookie,"/api/sections/"+section+"?"+invalid)).status,400);
    assert.equal(f.calls.filter(call=>call.path===native).length,before,"un filtro rechazado no llega al lector");
    // The native guest is Cliente: they have no Inicio.
    assert.equal((await f.authenticated(guest.cookie,"/api/sections/"+section)).status,403);
  }
  const counts={schema_version:"nexo-avisos.v1",workspace_slug:"demo",inbox:{count:4,more:false},to_review:{count:3,more:false},
    ready_to_publish:{count:1,more:false},alerts:{count:2,more:true},offer_alerts:{state:"unavailable"}};
  f.control.sectionBody=counts;
  assert.deepEqual(await (await f.authenticated(owner.cookie,"/api/sections/notices")).json(),counts);
  // Administración does not see Estudio or Paid Media: their notices do not leave the BFF.
  const ownerSession=await (await f.authenticated(owner.cookie,"/auth/session")).json();
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/roles",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":ownerSession.csrf_token,"content-type":"application/json"},
    body:JSON.stringify({user_id:MEMBER,role:"administration"})})).status,200);
  assert.deepEqual(await (await f.authenticated(member.cookie,"/api/sections/notices")).json(),{schema_version:"nexo-avisos.v1",workspace_slug:"demo",inbox:{count:4,more:false}});
});

test("Plan: the BFF fixes areas by role before the ranking and rejects data of hidden areas",async t=>{
  const f=await fixture(t),owner=await f.login(),member=await f.login(MEMBER),guest=await f.login(GUEST);
  const body=areas=>({schema_version:"nexo-plan.v1",workspace_slug:"demo",state:"partial",areas,items:[],sources:{hoy:{state:"available"}},more:false});
  f.control.sectionBody=body(["hoy","ofertas","recepcion"]);
  assert.equal((await f.authenticated(owner.cookie,"/api/sections/plan")).status,200);
  // #1396: Jev's source is off in Plane since r1063; it is not asked for, even by who sees Paid Media.
  assert.equal(new URLSearchParams(f.calls.findLast(c=>c.path==="/nexo/plan").query).get("areas"),"hoy,ofertas,recepcion");
  const before=f.calls.filter(c=>c.path==="/nexo/plan").length;
  for(const invalid of ["areas=jev","view_as=admin","user_id="+MEMBER,"limit=10"])
    assert.equal((await f.authenticated(owner.cookie,"/api/sections/plan?"+invalid)).status,400);
  assert.equal(f.calls.filter(c=>c.path==="/nexo/plan").length,before);
  assert.equal((await f.authenticated(guest.cookie,"/api/sections/plan")).status,403);
  const session=await(await f.authenticated(owner.cookie,"/auth/session")).json();
  await f.authenticated(owner.cookie,"/api/admin/roles",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token,"content-type":"application/json"},body:JSON.stringify({user_id:MEMBER,role:"administration"})});
  f.control.sectionBody=body(["hoy","recepcion"]);
  assert.equal((await f.authenticated(member.cookie,"/api/sections/plan")).status,200);
  assert.equal(new URLSearchParams(f.calls.findLast(c=>c.path==="/nexo/plan").query).get("areas"),"hoy,recepcion");
  f.control.sectionBody.items=[{rank:1,source:{section:"hoy-jev"}}];
  assert.equal((await f.authenticated(member.cookie,"/api/sections/plan")).status,503);
  f.control.sectionBody=body(["hoy","recepcion"]);f.control.sectionBody.workspace_slug="other";
  assert.equal((await f.authenticated(member.cookie,"/api/sections/plan")).status,503);
});

test("read_limit survives the private BFF boundary without revoking the session",async t=>{
  const f=await fixture(t), login=await f.login(); f.control.sectionError={status:409,code:"read_limit"};
  const query="project_id="+MEMBER+"&from=2026-10-01&to=2026-10-20&compare_from=2026-09-01&compare_to=2026-09-20";
  const result=await f.authenticated(login.cookie,"/api/sections/results?"+query);assert.equal(result.status,409);assert.deepEqual(await result.json(),{error:{code:"read_limit"}});
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,200);
});

test("Por clasificar: only projects and their cursor towards /nexo/recepcion; the client does not see it",async t=>{
  const f=await fixture(t), login=await f.login(), guest=await f.login(GUEST);
  assert.equal((await f.authenticated(login.cookie,"/api/sections/inbox")).status,200);
  assert.equal(new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/recepcion").query).toString(),"workspace=demo");
  assert.equal((await f.authenticated(login.cookie,"/api/sections/inbox?project_ids="+MEMBER+"&cursor_items=.opaque%3Asigned")).status,200);
  const forwarded=new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/recepcion").query);
  assert.equal(forwarded.get("project_ids"),MEMBER);assert.equal(forwarded.get("cursor_items"),".opaque:signed");
  const before=f.calls.filter(call=>call.path==="/nexo/recepcion").length;
  for(const invalid of ["mine=1","assignee_ids="+MEMBER,"from=2026-10-01&to=2026-10-02","kind=all","cursor_pending=x","cursor_items=","user_id="+GUEST,"workspace=foreign","project_id="+MEMBER+"&project_ids="+MEMBER])
    assert.equal((await f.authenticated(login.cookie,"/api/sections/inbox?"+invalid)).status,400,invalid);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/recepcion").length,before);
  assert.equal((await f.authenticated(guest.cookie,"/api/sections/inbox")).status,403);
  // Until the proxy routes /api/reception to its module, the BFF answers its summary with 404, session or not: that
  // 404 is what sends Inicio's block back to /api/sections/inbox (public/_frame/v1/inicio.js, mountInbox).
  for(const path of ["/api/reception/v1/summary","/api/reception/v1/summary?cursor=x"]) assert.equal((await f.authenticated(login.cookie,path)).status,404,path);
});

test("format approval scope is requested only with the flag and survives refresh",async t=>{
  const off=await fixture(t), reading=await off.login();
  const readSession=await (await off.authenticated(reading.cookie,"/auth/session")).json();
  assert.equal(readSession.capabilities.format_approvals,false);
  const on=await fixture(t,{formatApprovalsEnabled:true}), login=await on.login();
  assert.equal(login.result.status,303);
  assert.equal((await (await on.authenticated(login.cookie,"/auth/session")).json()).capabilities.format_approvals,true);
  on.advance(3600_000);
  assert.equal((await on.authenticated(login.cookie,"/auth/session")).status,200);
  on.advance(3600_000);on.control.tokenScope="nexo";
  assert.equal((await on.authenticated(login.cookie,"/auth/session")).status,401);
});

const approvalItem = n => ({project_id:OWNER,work_item_id:MEMBER,execution_id:`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,expected_review_version:0,expected_issue_revision:"2026-10-21T00:00:00Z",artifact_sha256:"a".repeat(64)});
const approvalBody = count => ({request_id:OWNER,items:Array.from({length:count},(_,i)=>approvalItem(i+10))});
const approvalPath="/api/sections/studio/format-approvals";
test("explicit format batch uses real bearer, fixed workspace and returns each native result",async t=>{
  const f=await fixture(t,{formatApprovalsEnabled:true}),login=await f.login();
  const session=await (await f.authenticated(login.cookie,"/auth/session")).json();
  const body=approvalBody(20),headers={origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token,"content-type":"application/json"};
  assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",body:JSON.stringify(body)})).status,403);
  assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",headers:{...headers,origin:"https://evil.invalid"},body:JSON.stringify(body)})).status,403);
  const result=await f.authenticated(login.cookie,approvalPath,{method:"POST",headers,body:JSON.stringify(body)});
  assert.equal(result.status,200);const value=await result.json();
  assert.equal(value.request_id,body.request_id);assert.equal(value.results.length,20);
  assert.equal(value.results[0].status,"approved");assert.deepEqual(value.results[1].error,{code:"author_cannot_approve",status:403});
  assert.deepEqual(f.control.lastApproval,{workspace:"demo",...body});assert.equal(f.counts.approval,1);
  for(const bad of [approvalBody(0),approvalBody(21),{...body,workspace:"other"},{...body,user_id:MEMBER},{...body,request_id:"not-uuid"},{...body,items:[body.items[0],body.items[0]]},{...body,items:[{...body.items[0],token:"injected"}]},{...body,items:[{...body.items[0],expected_review_version:-1}]},{...body,items:[{...body.items[0],artifact_sha256:"A".repeat(64)}]}])
    assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",headers,body:JSON.stringify(bad)})).status,400);
  assert.equal((await f.authenticated(login.cookie,approvalPath+"?workspace=other",{method:"POST",headers,body:JSON.stringify(body)})).status,400);
  assert.equal(f.counts.approval,1);
  assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",headers,body:" ".repeat(12289)})).status,413);
  assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",headers:{...headers,"x-csrf-token":"wrong"},body:JSON.stringify(body)})).status,403);
  f.control.approvalMalformed=true;
  assert.equal((await f.authenticated(login.cookie,approvalPath,{method:"POST",headers,body:JSON.stringify(body)})).status,503);
  assert.equal(f.counts.approval,2);
});

test("approvals fail closed for disabled flag, old sessions and guest; no POST retry or redirect",async t=>{
  const off=await fixture(t),readLogin=await off.login();
  const offSession=await (await off.authenticated(readLogin.cookie,"/auth/session")).json();
  const send=(f,login,session,body=approvalBody(1))=>f.authenticated(login.cookie,approvalPath,{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token,"content-type":"application/json"},body:JSON.stringify(body)});
  off.control.meFailure=true;
  assert.equal((await send(off,readLogin,offSession)).status,404);assert.equal(off.counts.approval,0);
  const f=await fixture(t,{formatApprovalsEnabled:true}),login=await f.login();
  const session=await (await f.authenticated(login.cookie,"/auth/session")).json();
  const local=await f.server.sessionStore.get(login.cookie.split("=")[1]);
  await f.server.sessionStore.update(local.id,{...local.tokens,scope:"nexo"});
  assert.equal((await (await f.authenticated(login.cookie,"/auth/session")).json()).capabilities.format_approvals,false);
  assert.equal((await send(f,login,session)).status,403);assert.equal(f.counts.approval,0);
  await f.server.sessionStore.update(local.id,local.tokens);
  const guest=await f.login(GUEST),guestSession=await (await f.authenticated(guest.cookie,"/auth/session")).json();
  assert.equal((await send(f,guest,guestSession)).status,403);assert.equal(f.counts.approval,0);
  f.control.approvalRedirect=true;
  assert.equal((await send(f,login,session)).status,503);assert.equal(f.counts.approval,1);assert.equal(f.counts.trap,0);
  f.control.approvalRedirect=false;f.control.approvalError=403;
  const forbidden=await send(f,login,session);assert.equal(forbidden.status,403);assert.equal((await forbidden.json()).error.code,"insufficient_scope");
  assert.equal((await f.authenticated(login.cookie,"/auth/session")).status,200);
  f.control.approvalError=401;
  assert.equal((await send(f,login,session)).status,401);assert.equal(await f.server.sessionStore.get(login.cookie.split("=")[1]),null);
  assert.equal(f.counts.approval,3);
});


test("Paid forwards only its offer-alert cursor with the native filters",async t=>{
  const f=await fixture(t),login=await f.login();
  const query=new URLSearchParams({project_id:MEMBER,mine:"1",from:"2026-10-01",to:"2026-10-20",cursor_offer_alerts:".opaque:offers-signed"});
  assert.equal((await f.authenticated(login.cookie,"/api/sections/paid?"+query)).status,200);
  const forwarded=new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/paid").query);
  assert.deepEqual(Object.fromEntries(forwarded),{workspace:"demo",...Object.fromEntries(query)});
  const before=f.calls.filter(call=>call.path==="/nexo/paid").length;
  for(const invalid of ["cursor_offer_alerts=", "cursor_offer_alerts=one&cursor_offer_alerts=two", "cursor_offer_alerts=space+inside", "cursor_offer_alerts="+"x".repeat(4097), "cursor_pending=opaque", "cursor_offer_alerts=ok&view_as=admin"])
    assert.equal((await f.authenticated(login.cookie,"/api/sections/paid?"+invalid)).status,400);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/paid").length,before);
  for(const section of ["today","inbox","studio","results"])
    assert.equal((await f.authenticated(login.cookie,"/api/sections/"+section+"?cursor_offer_alerts=opaque")).status,400);
});


test("Planificador forwards its month, type, project and cursors to /nexo/planificador and follows the plan column",async t=>{
  const f=await fixture(t),owner=await f.login(OWNER),member=await f.login(MEMBER);
  const session=await (await f.authenticated(owner.cookie,"/auth/session")).json();
  const confirm=role=>f.authenticated(owner.cookie,"/api/admin/roles",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token,"content-type":"application/json"},body:JSON.stringify({user_id:MEMBER,role})});
  assert.equal((await confirm("paid")).status,200);
  const query=new URLSearchParams({month:"2026-11",type:"vo",project_id:MEMBER,cursor_current:".opaque:current",cursor_previous:".opaque:previous"});
  assert.equal((await f.authenticated(member.cookie,"/api/sections/planner?"+query)).status,200);
  const forwarded=new URLSearchParams(f.calls.findLast(call=>call.path==="/nexo/planificador").query);
  assert.deepEqual(Object.fromEntries(forwarded),{workspace:"demo",...Object.fromEntries(query)});
  const before=f.calls.filter(call=>call.path==="/nexo/planificador").length;
  for(const invalid of ["month=2026-13","month=2026-1","type=all","mine=1","from=2026-11-01&to=2026-11-30","kind=video","cursor_pending=opaque","cursor_current=","month=2026-11&month=2026-10","project_id="+MEMBER+"&project_ids="+MEMBER])
    assert.equal((await f.authenticated(member.cookie,"/api/sections/planner?"+invalid)).status,400);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/planificador").length,before);
  assert.equal((await confirm("administration")).status,200);
  assert.equal((await f.authenticated(member.cookie,"/api/sections/planner")).status,403);
  assert.equal(f.calls.filter(call=>call.path==="/nexo/planificador").length,before);
});

// A1: these checks use only dummy identities and the owned loopback issuer.
function gate() {
  let release, started;
  return { promise: new Promise(resolve => { release = resolve; }),
    begun: new Promise(resolve => { started = resolve; }),
    release: () => release(), started: () => started() };
}
async function logout(f, login, csrf, flow) {
  return f.authenticated([login.cookie, flow].filter(Boolean).join("; "), "/auth/logout", {
    method: "POST", headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": csrf } });
}

test("A1: logout cancels the browser's pending BFF flow", async t => {
  const f = await fixture(t), login = await f.login();
  const session = await (await f.authenticated(login.cookie, "/auth/session")).json();
  const pending = await f.beginLogin();
  f.control.revokeFailure = true;
  const response = await logout(f, login, session.csrf_token, pending.flow);
  assert.equal(response.status, 200);
  const count = f.counts.code;
  assert.equal((await f.authenticated(pending.flow, pending.callback)).status, 400);
  assert.equal(f.counts.code, count, "a cancelled flow must not exchange its code");
  assert.ok(response.headers.getSetCookie().some(value => value.startsWith("__Host-nexo-flow=;") && value.includes("Max-Age=0")));
});

for (const action of ["logout", "expiry"]) test(`A1: ${action} cancels a callback already awaiting native identity`, async t => {
  const f = await fixture(t), login = await f.login();
  const session = await (await f.authenticated(login.cookie, "/auth/session")).json();
  const pending = await f.beginLogin();
  const paused = gate(); f.control.meGate = paused; f.control.revokeFailure = true;
  const completing = f.authenticated([login.cookie, pending.flow].join("; "), pending.callback);
  try {
    await paused.begun;
    if (action === "logout") assert.equal((await logout(f, login, session.csrf_token, pending.flow)).status, 200);
    else f.advance(300_001);
  } finally { paused.release(); }
  const response = await completing;
  assert.equal(response.status, 400);
  assert.ok(!response.headers.getSetCookie().some(value => value.startsWith("__Host-nexo=") && !value.includes("Max-Age=0")));
  assert.ok((await f.server.sessionStore.pendingRevocations()).some(row => row.tokens.refresh_token === "refresh-2-synthetic"), "the unused grant is queued for revocation");
});

test("A1: account replacement revokes the old grant without revoking the new session", async t => {
  const f = await fixture(t), old = await f.login();
  const replacement = await f.login(MEMBER, old.cookie);
  assert.equal(replacement.result.status, 303);
  assert.equal(await f.server.sessionStore.get(old.cookie.split("=")[1]), null);
  assert.equal((await f.authenticated(replacement.cookie, "/auth/session")).status, 200);
  assert.deepEqual((await f.server.sessionStore.pendingRevocations()).map(row => row.tokens.refresh_token), ["refresh-1-synthetic"]);
  await f.server.flushRevocations();
  assert.equal((await f.server.sessionStore.pendingRevocations()).length, 0);
  assert.equal(f.access.has("access-1-synthetic"), false);
  assert.equal((await f.authenticated(replacement.cookie, "/auth/session")).status, 200);
});

test("A1: callbacks reject a different browser flow, duplicate fields and duplicate session cookies", async t => {
  const f = await fixture(t), a = await f.beginLogin(), b = await f.beginLogin();
  assert.equal((await f.authenticated(b.flow, a.callback)).status, 400);
  for (const name of ["state", "iss", "code", "error"]) {
    const extra = new URL(a.callback, PUBLIC_ORIGIN).searchParams.get(name) ?? "cancelled";
    const callback = a.callback + (name === "error" ? "&error=cancelled" : "") + "&" + new URLSearchParams({[name]: extra});
    assert.equal((await f.authenticated(a.flow, callback)).status, 400);
  }
  assert.equal(f.counts.code, 0);
  const login = await f.login();
  assert.equal((await f.authenticated(login.cookie + "; " + login.cookie, "/auth/session")).status, 401);
});

test("A1: a profile proposal cannot assign an app role or forge a native identity", async t => {
  const f = await fixture(t), member = await f.login(MEMBER);
  const session = await (await f.authenticated(member.cookie, "/auth/session")).json();
  const headers = {origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token,"content-type":"application/json"};
  const profile = { proposed_role: "admin", proposed_department: "administration", user_id: OWNER };
  assert.equal((await f.authenticated(member.cookie,"/api/profile",{method:"PUT",headers,body:JSON.stringify(profile)})).status,400);
  assert.equal((await f.authenticated(member.cookie,"/api/admin/roles")).status,403);
  const current = await (await f.authenticated(member.cookie,"/auth/session")).json();
  assert.equal(current.user.id,MEMBER); assert.equal(current.user.can_manage_roles,false);
});


test("A1: a new login supersedes the previous browser flow without exchanging it", async t => {
  const f = await fixture(t), old = await f.beginLogin();
  const next = await f.authenticated(old.flow,"/auth/login");
  assert.equal(next.status,302);
  assert.equal((await f.authenticated(old.flow,old.callback)).status,400);
  assert.equal(f.counts.code,0);
});

// Two instances of the BFF on the same database and the same key, like bff-a and bff-b (#164).
const csrfHeaders = csrf => ({ origin: PUBLIC_ORIGIN, "x-csrf-token": csrf });
async function on(f, server, cookie, path, options = {}) {
  return fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: "manual", ...options, headers: { cookie, ...options.headers } });
}

test("P2: the same cookie and the same CSRF work in both instances; the logout in one closes the other", async t => {
  const f = await fixture(t), b = await f.instance(), login = await f.login();
  const a1 = await (await f.authenticated(login.cookie, "/auth/session")).json();
  const b1 = await on(f, b, login.cookie, "/auth/session");
  assert.equal(b1.status, 200); assert.equal((await b1.json()).csrf_token, a1.csrf_token);
  const put = await on(f, b, login.cookie, "/api/profile", { method: "PUT", headers: { ...csrfHeaders(a1.csrf_token), "content-type": "application/json" }, body: JSON.stringify({ status: "skipped" }) });
  assert.equal(put.status, 200);
  assert.equal((await (await f.authenticated(login.cookie, "/api/profile")).json()).profile.status, "skipped", "el perfil escrito en B se lee en A");
  assert.equal((await on(f, b, login.cookie, "/auth/logout", { method: "POST", headers: csrfHeaders(a1.csrf_token) })).status, 200);
  assert.equal((await f.authenticated(login.cookie, "/auth/session")).status, 401);
});

test("P2: a single refresh per session even if requests reach both instances at once", async t => {
  const f = await fixture(t), b = await f.instance(), login = await f.login();
  f.advance(3600_000);
  const gate = Promise.withResolvers(); f.control.refreshGate = gate;
  const requests = Array.from({ length: 6 }, (_, i) => i % 2 ? on(f, b, login.cookie, "/auth/session") : f.authenticated(login.cookie, "/auth/session"));
  setTimeout(() => gate.resolve(), 300);
  const statuses = (await Promise.all(requests)).map(r => r.status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200]);
  assert.equal(f.counts.refresh, 1, "un solo canje del refresh token rotatorio");
  const record = await f.server.sessionStore.get(login.cookie.split("=")[1]);
  assert.equal(record.generation, 1); assert.equal(record.tokens.refresh_token, "refresh-2-synthetic");
  const [row] = await f.db.query("SELECT refresh_owner FROM sessions"); assert.equal(row.refresh_owner, null);
});

test("P2: a logout in the other instance during the refresh does not bring the session back and revokes the new tokens", async t => {
  const f = await fixture(t), b = await f.instance(), login = await f.login();
  const { csrf_token } = await (await f.authenticated(login.cookie, "/auth/session")).json();
  f.advance(3600_000);
  const gate = Promise.withResolvers(), started = Promise.withResolvers();
  f.control.refreshGate = { promise: gate.promise, started: started.resolve };
  const pending = f.authenticated(login.cookie, "/auth/session");
  await started.promise;
  f.control.revokeFailure = true;
  assert.equal((await on(f, b, login.cookie, "/auth/logout", { method: "POST", headers: csrfHeaders(csrf_token) })).status, 200);
  gate.resolve();
  assert.equal((await pending).status, 401);
  assert.equal(await f.server.sessionStore.get(login.cookie.split("=")[1]), null, "la sesión no vuelve");
  const queued = (await f.server.sessionStore.pendingRevocations()).map(row => row.tokens.refresh_token).sort();
  assert.deepEqual(queued, ["refresh-1-synthetic", "refresh-2-synthetic"], "se revocan los tokens viejos y los del refresco perdido");
});

test("P2: with the authorization server unreachable the refresh gives 503 without deleting the cookie and is repeated when it returns", async t => {
  const f = await fixture(t), login = await f.login();
  f.advance(3600_000); f.control.unreachable = true;
  const down = await f.authenticated(login.cookie, "/auth/session");
  assert.equal(down.status, 503); assert.equal(down.headers.get("set-cookie"), null);
  assert.ok(await f.server.sessionStore.get(login.cookie.split("=")[1]), "la sesión sigue en la base");
  f.control.unreachable = false;
  assert.equal((await f.authenticated(login.cookie, "/auth/session")).status, 200);
  assert.equal(f.counts.refresh, 1, "el refresh que no salió no contó; el bueno se hizo una vez");
});

test("P2: if the database is down, the private routes give 503 without deleting the cookie and the health says so", async t => {
  const f = await fixture(t), login = await f.login();
  const down = () => Promise.reject(new Error("synthetic database outage"));
  const broken = { query: down, run: down, tx: down, close: async () => {} };
  const other = createBffServer({ key: randomBytes(32), secret: "synthetic-" + "s".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo", dist: f.dist, websDir: join(f.temp, "webs") }, { db: broken });
  other.listen(0, "127.0.0.1"); await once(other, "listening"); t.after(() => close(other));
  const session = await on(f, other, login.cookie, "/auth/session");
  assert.equal(session.status, 503); assert.equal(session.headers.get("set-cookie"), null);
  assert.equal((await on(f, other, "", "/healthz")).status, 503);
  const health = await (await f.request("/healthz")).json();
  assert.deepEqual(health, { status: "ok", slot: null, version: null });
});

test("P2: the queue of revocations is shared out; two instances do not revoke twice", async t => {
  const f = await fixture(t), b = await f.instance(), login = await f.login();
  const { csrf_token } = await (await f.authenticated(login.cookie, "/auth/session")).json();
  f.control.revokeFailure = true;
  assert.equal((await f.authenticated(login.cookie, "/auth/logout", { method: "POST", headers: csrfHeaders(csrf_token) })).status, 200);
  await f.server.flushRevocations(); const before = f.counts.revoke;
  f.control.revokeFailure = false;
  const gate = Promise.withResolvers(); f.control.revokeGate = { promise: gate.promise };
  const both = Promise.all([f.server.flushRevocations(), b.flushRevocations()]);
  setTimeout(() => gate.resolve(), 200);
  await both;
  assert.equal(f.counts.revoke - before, 1);
  assert.equal((await f.server.sessionStore.pendingRevocations()).length, 0);
});

test("platform settings (oiksys.config.v1, #205): Administración administers; version, validation and audit",async t=>{
  const f=await fixture(t), owner=await f.login(), member=await f.login(MEMBER), guest=await f.login(GUEST);
  const csrf=async login=>(await (await f.authenticated(login.cookie,"/auth/session")).json()).csrf_token;
  const send=async (login,path,method,body)=>f.authenticated(login.cookie,path,{method,headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":await csrf(login),"content-type":"application/json"},body:JSON.stringify(body)});
  const me=async login=>(await (await f.authenticated(login.cookie,"/auth/session")).json()).user;
  const people=async login=>(await (await f.authenticated(login.cookie,"/api/admin/roles")).json()).users.map(u=>u.id);
  assert.equal((await f.authenticated(member.cookie,"/api/admin/config")).status,403,"sin rol, ni leer");
  assert.equal((await f.authenticated(guest.cookie,"/api/admin/config")).status,403);
  const first=await (await f.authenticated(owner.cookie,"/api/admin/config")).json();
  assert.equal(first.schema_version,"oiksys.config.v1"); assert.equal(first.owner,"bff"); assert.equal(first.version,0);
  const value=key=>first.settings.find(s=>s.key===key).value;
  assert.deepEqual(value("administran.roles"),["admin","management","administration"]);
  assert.equal(value("personas.incluir_clientes"),false);
  assert.ok(!first.settings.find(s=>s.key==="administran.roles").options.some(o=>o.value==="client"),"un cliente nunca administra");
  // The department of Administración activates and deactivates people.
  assert.equal((await send(owner,"/api/admin/roles","PUT",{user_id:MEMBER,role:"administration"})).status,200);
  assert.equal((await me(member)).can_manage_roles,true);
  assert.ok(!(await people(member)).includes(GUEST),"los clientes no salen en el directorio por defecto");
  assert.equal((await send(member,"/api/admin/config","PUT",{version:0,values:{"personas.incluir_clientes":true}})).status,200);
  assert.ok((await people(member)).includes(GUEST),"el panel los puede incluir");
  const stale=await send(owner,"/api/admin/config","PUT",{version:0,values:{"personas.incluir_clientes":false}});
  assert.equal(stale.status,409); assert.equal((await stale.json()).version,1,"no pisa un cambio de otra persona");
  for (const values of [{"no.existe":true},{"personas.incluir_clientes":"sí"},{"administran.roles":["client"]},{"administran.roles":["admin","admin"]},{}])
    assert.equal((await send(owner,"/api/admin/config","PUT",{version:1,values})).status,400,JSON.stringify(values));
  assert.equal((await f.authenticated(member.cookie,"/api/admin/config",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"content-type":"application/json"},body:JSON.stringify({version:1,values:{"personas.incluir_clientes":false}})})).status,403,"sin CSRF");
  // Removing Administración leaves it without the panel on the next request; the owners go on.
  assert.equal((await send(member,"/api/admin/config","PUT",{version:1,values:{"administran.roles":["admin"]}})).status,200);
  assert.equal((await me(member)).can_manage_roles,false);
  assert.equal((await f.authenticated(member.cookie,"/api/admin/config")).status,403);
  assert.equal((await me(owner)).can_manage_roles,true);
  const audit=await f.db.query("SELECT actor_id, key, previous_value, new_value FROM settings_audit ORDER BY id");
  assert.deepEqual(audit.map(a=>[a.actor_id,a.key,JSON.parse(a.previous_value),JSON.parse(a.new_value)]),
    [[MEMBER,"personas.incluir_clientes",false,true],[MEMBER,"administran.roles",["admin","management","administration"],["admin"]]]);
});

for (const revoked of ["role", "setting"]) for (const endpoint of ["config", "roles"]) {
  test(`a PUT of ${endpoint} with a pending body loses the authority revoked by ${revoked}`, async t => {
    const f = await fixture(t), owner = await f.login(), member = await f.login(MEMBER);
    const csrf = async login => (await (await f.authenticated(login.cookie, "/auth/session")).json()).csrf_token;
    const send = async (path, body) => f.authenticated(owner.cookie, path, { method: "PUT",
      headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": await csrf(owner), "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await send("/api/admin/roles", { user_id: MEMBER, role: "administration" })).status, 200);
    const token = await csrf(member), authenticated = Promise.withResolvers(), seen = f.server.roleStore.seen.bind(f.server.roleStore);
    f.server.roleStore.seen = async identity => {
      const current = await seen(identity);
      if (identity.id === MEMBER) authenticated.resolve();
      return current;
    };
    const body = JSON.stringify(endpoint === "roles" ? { user_id: MEMBER, role: "management" }
      : { version: revoked === "setting" ? 1 : 0, values: { "administran.roles": [revoked === "setting" ? "administration" : "studio"] } });
    const response = Promise.withResolvers();
    const pending = httpRequest(`http://127.0.0.1:${f.server.address().port}/api/admin/${endpoint}`, { method: "PUT",
      headers: { cookie: member.cookie, origin: PUBLIC_ORIGIN, "x-csrf-token": token, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
      res.resume(); res.on("end", () => response.resolve(res.statusCode));
    });
    pending.on("error", response.reject); t.after(() => pending.destroy());
    pending.write(body.slice(0, 1)); await authenticated.promise;
    const revocation = revoked === "setting"
      ? await send("/api/admin/config", { version: 0, values: { "administran.roles": ["management"] } })
      : await send("/api/admin/roles", { user_id: MEMBER, role: "studio" });
    assert.equal(revocation.status, 200);
    const counts = async () => (await f.db.query("SELECT (SELECT count(*)::int FROM settings_audit) AS settings, (SELECT count(*)::int FROM role_audit) AS roles"))[0];
    const before = await counts();
    pending.end(body.slice(1));
    assert.equal(await response.promise, 403, "un cuerpo retenido no permite recuperar el permiso después de perderlo");
    assert.equal((await (await f.authenticated(member.cookie, "/auth/session")).json()).user.can_manage_roles, false);
    assert.deepEqual(await counts(), before, "una escritura denegada no cambia ninguna auditoría");
  });
}

test("configuration: no self-promotion, the CSRF belongs to the session and the owners survive with no administering roles", async t => {
  const f = await fixture(t), owner = await f.login(), member = await f.login(MEMBER), guest = await f.login(GUEST);
  const csrf = async login => (await (await f.authenticated(login.cookie, "/auth/session")).json()).csrf_token;
  const ownerToken = await csrf(owner), memberToken = await csrf(member);
  const put = (login, path, body, token, origin = PUBLIC_ORIGIN) => f.authenticated(login.cookie, path, { method: "PUT",
    headers: { origin, "x-csrf-token": token, "content-type": "application/json" }, body: JSON.stringify(body) });
  for (const login of [member, guest]) {
    const token = await csrf(login);
    for (const user_id of [MEMBER, OWNER])
      assert.equal((await put(login, "/api/admin/roles", { user_id, role: "admin", is_owner: true, can_manage_roles: true }, token)).status, 403);
    assert.equal((await put(login, "/api/admin/config", { version: 0, values: { "administran.roles": ["studio"] },
      is_owner: true, can_manage_roles: true }, token)).status, 403);
  }
  const empty = { version: 0, values: { "administran.roles": [] } };
  for (const [token, origin] of [[memberToken, PUBLIC_ORIGIN], [ownerToken, "https://evil.test"], [ownerToken, "null"], [ownerToken, ""]])
    assert.equal((await put(owner, "/api/admin/config", empty, token, origin)).status, 403);
  assert.equal((await put(owner, "/api/admin/config", { version: 0, values: { owners: [] } }, ownerToken)).status, 400);
  assert.equal((await put(owner, "/api/admin/config", empty, ownerToken)).status, 200);
  assert.equal((await put(owner, "/api/admin/roles", { user_id: OWNER, role: "studio" }, ownerToken)).status, 200);
  const session = await (await f.authenticated(owner.cookie, "/auth/session")).json();
  assert.equal(session.user.role, "studio"); assert.equal(session.user.is_owner, true); assert.equal(session.user.can_manage_roles, true);
  assert.equal((await f.authenticated(owner.cookie, "/api/admin/config")).status, 200);
  assert.equal((await put(owner, "/api/admin/config", { version: 1, values: { "administran.roles": ["administration"] } }, ownerToken)).status, 200);
});

test("minimal directory for Personas (oiksys.people.v1, #225): no proposals or flags, and never an address as a name",async t=>{
  const f=await fixture(t); f.control.names={[GUEST]:"cliente@ejemplo.test"};
  const owner=await f.login(), member=await f.login(MEMBER), guest=await f.login(GUEST);
  const csrf=(await (await f.authenticated(owner.cookie,"/auth/session")).json()).csrf_token;
  await f.authenticated(guest.cookie,"/auth/session");
  await f.authenticated(owner.cookie,"/api/admin/config",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf,"content-type":"application/json"},
    body:JSON.stringify({version:0,values:{"personas.incluir_clientes":true}})});
  const response=await f.authenticated(owner.cookie,"/api/admin/people");
  assert.equal(response.status,200);
  const body=await response.json(), text=JSON.stringify(body);
  assert.equal(body.schema_version,"oiksys.people.v1");
  assert.ok(!text.includes("@"),"el correo puesto como nombre no sale");
  for(const user of body.users) assert.deepEqual(Object.keys(user).sort(),["display_name","id","is_guest","role"]);
  assert.deepEqual(body.users.find(u=>u.id===GUEST),{id:GUEST,display_name:"",role:"client",is_guest:true});
  assert.equal((await f.authenticated(member.cookie,"/api/admin/people")).status,403);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/people?todo=1")).status,400);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/people",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf}})).status,405);
});

test("clients apart (oiksys.clients.v1, #205): always and with no addresses for whoever administers; switching them off cuts their data, not their way out",async t=>{
  const f=await fixture(t,{staticFiles:{"guias/video/x.mp4":"privado-video","guias/videos.json":"[\"privado\"]"}}); f.control.names={[GUEST]:"cliente@ejemplo.test"};
  const owner=await f.login(), member=await f.login(MEMBER), guest=await f.login(GUEST);
  const csrf=(await (await f.authenticated(owner.cookie,"/auth/session")).json()).csrf_token;
  const before=await (await f.authenticated(guest.cookie,"/auth/session")).json();
  assert.equal(before.client_access,true,"por defecto los clientes entran como hoy");
  assert.equal((await f.authenticated(guest.cookie,"/api/profile")).status,200,"antes de apagarlos, el cliente lee lo suyo");
  const files=[["/guias/video/x.mp4",{headers:{range:"bytes=0-3"}}],["/guias/video/x.mp4",{method:"HEAD"}],["/guias/videos.json",{}]];
  for(const [path,options] of files) assert.ok([200,206].includes((await f.authenticated(guest.cookie,path,options)).status),"encendidos: "+path);
  // Even if the directory does not include clients (default value), the tab Clientes sees them.
  const list=await f.authenticated(owner.cookie,"/api/admin/clients");
  assert.equal(list.status,200);
  assert.deepEqual(await list.json(),{schema_version:"oiksys.clients.v1",clients:[{id:GUEST,display_name:""}]});
  assert.equal((await f.authenticated(member.cookie,"/api/admin/clients")).status,403);
  assert.equal((await f.authenticated(guest.cookie,"/api/admin/clients")).status,403);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/clients?x=1")).status,400);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/clients",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf}})).status,405);

  const off=await f.authenticated(owner.cookie,"/api/admin/config",{method:"PUT",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf,"content-type":"application/json"},
    body:JSON.stringify({version:0,values:{"clientes.pueden_entrar":false}})});
  assert.equal(off.status,200);
  const session=await (await f.authenticated(guest.cookie,"/auth/session")).json();
  assert.equal(session.client_access,false); assert.deepEqual(session.user.projects,[],"sin proyectos");
  assert.equal((await f.authenticated(guest.cookie,"/api/sections/results")).status,403);
  assert.equal((await f.authenticated(guest.cookie,"/api/profile")).status,403);
  const team=await (await f.authenticated(member.cookie,"/auth/session")).json();
  assert.equal(team.client_access,true,"el equipo no nota nada");
  assert.notEqual((await f.authenticated(member.cookie,"/api/profile")).status,403);
  // Private files (#235): the guest of Plane, 403 on GET, HEAD and Range; the team, the same as before.
  for(const [path,options] of files){
    const response=await f.authenticated(guest.cookie,path,options);
    assert.equal(response.status,403,`invitado ${options.method??"GET"} ${path}`); assert.ok(!(await response.text()).includes("privado"));
    assert.ok([200,206].includes((await f.authenticated(member.cookie,path,options)).status),"equipo: "+path);
  }
  // Whoever came in as team and becomes a guest in Plane no longer reads even the first file, without going through
  // /api/ first (#235).
  f.users.set(MEMBER,5);
  for(const [path,options] of files){
    const response=await f.authenticated(member.cookie,path,options);
    assert.equal(response.status,403,`recién invitado ${options.method??"GET"} ${path}`); assert.ok(!(await response.text()).includes("privado"));
  }
  f.users.set(MEMBER,15);
  const out=await f.authenticated(guest.cookie,"/auth/logout",{method:"POST",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":session.csrf_token}});
  assert.equal(out.status,200,"el cliente puede salir");
});

test("deactivating does not close a session only of Plane: its scope is the own login (#235)",async t=>{
  const f=await fixture(t), member=await f.login(MEMBER);
  assert.equal((await f.authenticated(member.cookie,"/auth/session")).status,200);
  // What «Dar de baja» leaves (order `desactivar`): the OikSys person of that Plane UUID, disabled.
  await f.db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1, $1, 'disabled', 0)",[MEMBER]);
  assert.equal((await f.authenticated(member.cookie,"/auth/session")).status,200,"sin login propio, la baja no la toca: se corta en Plane");
});

test("audit (oiksys.audit.v1, oiksys#137): read-only, only for whoever administers, with no addresses and by pages",async t=>{
  const f=await fixture(t); f.control.names={[OWNER]:"Propietaria",[MEMBER]:"miembro@ejemplo.test"};
  const owner=await f.login(), member=await f.login(MEMBER);
  const csrf=(await (await f.authenticated(owner.cookie,"/auth/session")).json()).csrf_token;
  const write=(path,method,body)=>f.authenticated(owner.cookie,path,{method,headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf,"content-type":"application/json"},body:JSON.stringify(body)});
  const empty=await (await f.authenticated(owner.cookie,"/api/admin/audit")).json();
  assert.deepEqual(empty,{schema_version:"oiksys.audit.v1",entries:[],next:null});
  assert.equal((await write("/api/admin/roles","PUT",{user_id:MEMBER,role:"paid"})).status,200);
  f.advance(1000);
  assert.equal((await write("/api/admin/config","PUT",{version:0,values:{"personas.incluir_clientes":true}})).status,200);
  await f.db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1, $1, 'active', 0)",[MEMBER]);
  await f.db.run("INSERT INTO oiksys_identity_audit (at, actor, action, issuer, subject, user_id) VALUES ($1, $2, 'user_disabled', 'https://idp.example/', 'miembro@ejemplo.test', $3)",[Date.now()+2000,OWNER,MEMBER]);

  const all=await (await f.authenticated(owner.cookie,"/api/admin/audit")).json();
  assert.deepEqual(all.entries.map(e=>e.action),["user_disabled","setting_changed","role_confirmed"],"lo más reciente primero");
  const [cut,setting,role]=all.entries;
  assert.deepEqual(role.actor,{id:OWNER,display_name:"Propietaria"});
  assert.deepEqual(role.target,{id:MEMBER,display_name:""},"un nombre con @ no sale");
  assert.equal(role.after,"paid");
  assert.deepEqual([setting.key,setting.before,setting.after],["personas.incluir_clientes",false,true]);
  assert.equal(cut.kind,"identidad");
  assert.ok(!JSON.stringify(all).includes("@"),"ni correos ni el subject del login");

  // By pages, with no jumps or repetitions.
  const first=await (await f.authenticated(owner.cookie,"/api/admin/audit?limit=2")).json();
  assert.equal(first.entries.length,2); assert.ok(first.next);
  const second=await (await f.authenticated(owner.cookie,"/api/admin/audit?limit=2&before="+encodeURIComponent(first.next))).json();
  assert.deepEqual([...first.entries,...second.entries],all.entries); assert.equal(second.next,null);

  assert.equal((await f.authenticated(member.cookie,"/api/admin/audit")).status,403);
  for(const q of ["?limit=0","?limit=201","?limit=x","?before=1:otro:2","?x=1","?limit=1&limit=2","?before=1:rol:9999999999999999999","?before=9999999999999999:rol:1"])
    assert.equal((await f.authenticated(owner.cookie,"/api/admin/audit"+q)).status,400,q);
  assert.equal((await write("/api/admin/audit","POST",{})).status,405);
  assert.deepEqual((await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries.length,3,"leer no escribe");
});

test("access by role and section (oiksys.access.v1, oiksys#140): only sections of the BFF, with version and audit, and canSee uses it",async t=>{
  const f=await fixture(t); f.control.names={[OWNER]:"Propietaria",[MEMBER]:"Miembro"};
  const owner=await f.login(), member=await f.login(MEMBER);
  const csrfOf=async cookie=>(await (await f.authenticated(cookie,"/auth/session")).json()).csrf_token;
  const csrf=await csrfOf(owner.cookie);
  const send=(cookie,token,path,method,body)=>f.authenticated(cookie,path,{method,headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":token,"content-type":"application/json"},body:JSON.stringify(body)});
  const put=(cookie,token,version,changes)=>send(cookie,token,"/api/admin/access","PUT",{version,changes});
  assert.equal((await send(owner.cookie,csrf,"/api/admin/roles","PUT",{user_id:MEMBER,role:"agile"})).status,200);

  const read=await (await f.authenticated(owner.cookie,"/api/admin/access")).json();
  assert.equal(read.schema_version,"oiksys.access.v1"); assert.equal(read.version,0);
  assert.ok(!read.roles.some(r=>r.id==="client"),"el rol cliente no se edita aquí");
  assert.equal(read.access.agile.studio,"none"); assert.deepEqual(read.seed.agile,read.access.agile);
  assert.equal((await f.authenticated(member.cookie,"/api/sections/studio")).status,403,"semilla: agile no ve Estudio");

  f.advance(1000);
  const done=await put(owner.cookie,csrf,0,[{role:"agile",section:"studio",level:"full"}]);
  assert.equal(done.status,200); assert.deepEqual(await done.json(),{version:1});
  assert.equal((await f.authenticated(member.cookie,"/api/sections/studio")).status,200,"desde la petición siguiente, con la base");
  assert.equal((await put(owner.cookie,csrf,0,[{role:"agile",section:"studio",level:"none"}])).status,409,"versión vieja");
  const [entry]=(await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries;
  assert.deepEqual([entry.kind,entry.role,entry.section,entry.before,entry.after,entry.actor.display_name],["acceso","agile","studio","none","full","Propietaria"]);

  // Without administering, neither reading nor writing.
  const memberCsrf=await csrfOf(member.cookie);
  assert.equal((await f.authenticated(member.cookie,"/api/admin/access")).status,403);
  assert.equal((await put(member.cookie,memberCsrf,1,[{role:"paid",section:"studio",level:"none"}])).status,403);

  // A role that administers but is not admin does not change its own access; that of another role, yes.
  assert.equal((await send(owner.cookie,csrf,"/api/admin/roles","PUT",{user_id:MEMBER,role:"administration"})).status,200);
  const own=await put(member.cookie,memberCsrf,1,[{role:"administration",section:"results",level:"full"}]);
  assert.equal(own.status,403); assert.deepEqual(await own.json(),{error:"own_role"});
  assert.equal((await put(member.cookie,memberCsrf,1,[{role:"agile",section:"studio",level:"partial"}])).status,200);

  // Only the sections of the BFF: the modules and Administración stay fixed.
  const fixed=(await (await f.authenticated(owner.cookie,"/api/admin/access")).json()).sections;
  assert.deepEqual(fixed.filter(s=>s.editable).map(s=>s.id),["home","plan","results","studio","paid"]);
  for(const section of ["administration","ads","boards","webs"])
    assert.equal((await put(owner.cookie,csrf,2,[{role:"agile",section,level:"none"}])).status,400,section);
  await f.db.run("INSERT INTO role_access VALUES ('admin', 'administration', 'none', $1, 0)",[OWNER]);
  assert.equal((await (await f.authenticated(owner.cookie,"/api/admin/access")).json()).access.admin.administration,"full","una fila de módulo en la base no cuenta");
  assert.equal((await (await f.authenticated(owner.cookie,"/api/admin/access")).json()).version,2,"lo rechazado no deja rastro");
  for(const changes of [[],[{role:"client",section:"home",level:"full"}],[{role:"agile",section:"nada",level:"full"}],[{role:"agile",section:"home",level:"todo"}],
    [{role:"agile",section:"home",level:"full"},{role:"agile",section:"home",level:"none"}]])
    assert.equal((await put(owner.cookie,csrf,2,changes)).status,400,JSON.stringify(changes));
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/access?x=1")).status,400);
  assert.equal((await send(owner.cookie,csrf,"/api/admin/access","POST",{})).status,405);
});

test("permissions (oiksys.permisos.v1, #255): the panel reads and writes with CSRF, it stays in the audit and the service API does not exist until configured",async t=>{
  const f=await fixture(t); f.control.names={[OWNER]:"Propietaria",[MEMBER]:"Miembro"};
  const owner=await f.login(), member=await f.login(MEMBER);
  const csrf=(await (await f.authenticated(owner.cookie,"/auth/session")).json()).csrf_token;
  const put=(cookie,token,body,origin=PUBLIC_ORIGIN)=>f.authenticated(cookie,"/api/admin/permisos",{method:"PUT",headers:{origin,"x-csrf-token":token,"content-type":"application/json"},body:JSON.stringify(body)});
  const read=await (await f.authenticated(owner.cookie,"/api/admin/permisos")).json();
  assert.equal(read.schema_version,"oiksys.permisos.v1"); assert.equal(read.version,0);
  assert.deepEqual(read.templates,{}); assert.deepEqual(read.exceptions,{});
  const change={kind:"persona",user_id:MEMBER,app:"anuncios",action:"leer",clients:"*"};
  assert.equal((await put(owner.cookie,"otro",{version:0,changes:[change]})).status,403,"sin CSRF");
  assert.equal((await put(owner.cookie,csrf,{version:0,changes:[change]},"https://otro.example")).status,403,"otro Origin");
  assert.deepEqual(await (await put(owner.cookie,csrf,{version:0,changes:[change]})).json(),{version:1});
  assert.equal(await f.server.permisosStore.check(MEMBER,"anuncios","leer").then(r=>r.permitido),true);
  const [entry]=(await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries;
  assert.deepEqual([entry.kind,entry.scope,entry.app,entry.operation,entry.after,entry.target.display_name],["permiso","persona","anuncios","leer","*","Miembro"]);
  const memberCsrf=(await (await f.authenticated(member.cookie,"/auth/session")).json()).csrf_token;
  assert.equal((await f.authenticated(member.cookie,"/api/admin/permisos")).status,403);
  assert.equal((await put(member.cookie,memberCsrf,{version:1,changes:[change]})).status,403);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/permisos?x=1")).status,400);
  // With no service credentials or peers, the internal route does not exist, not even with a session.
  for(const cookie of [undefined,owner.cookie])
    assert.equal((await f.request(`/internal/permisos/v1/personas/${MEMBER}`,{headers:{...(cookie?{cookie}:{}),authorization:"Bearer "+"x".repeat(40)}})).status,404);
});

test("access: a PUT with its body held back does not write if the actor becomes a guest before it ends (#247)", async t => {
  const f = await fixture(t), owner = await f.login(), member = await f.login(MEMBER);
  const csrf = async login => (await (await f.authenticated(login.cookie, "/auth/session")).json()).csrf_token;
  const send = async (path, body) => f.authenticated(owner.cookie, path, { method: "PUT",
    headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": await csrf(owner), "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await send("/api/admin/roles", { user_id: MEMBER, role: "management" })).status, 200);
  assert.equal((await send("/api/admin/config", { version: 0, values: { "clientes.pueden_entrar": true } })).status, 200);
  const token = await csrf(member), authenticated = Promise.withResolvers(), seen = f.server.roleStore.seen.bind(f.server.roleStore);
  f.server.roleStore.seen = async identity => {
    const current = await seen(identity);
    if (identity.id === MEMBER) authenticated.resolve();
    return current;
  };
  const body = JSON.stringify({ version: 0, changes: [{ role: "agile", section: "studio", level: "full" }] }), response = Promise.withResolvers();
  const pending = httpRequest(`http://127.0.0.1:${f.server.address().port}/api/admin/access`, { method: "PUT",
    headers: { cookie: member.cookie, origin: PUBLIC_ORIGIN, "x-csrf-token": token, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
    res.resume(); res.on("end", () => response.resolve(res.statusCode));
  });
  pending.on("error", response.reject); t.after(() => pending.destroy());
  pending.write(body.slice(0, 1)); await authenticated.promise;
  f.users.set(MEMBER, 5);
  const now = (await (await f.authenticated(member.cookie, "/auth/session")).json()).user;
  assert.equal(now.is_guest, true); assert.equal(now.can_manage_roles, false);
  pending.end(body.slice(1));
  assert.equal(await response.promise, 403, "vale la condición de invitado de ahora, no la del principio de la petición");
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM role_access"))[0].n, 0);
  assert.equal((await f.db.query("SELECT count(*)::int AS n FROM role_access_audit"))[0].n, 0);
});

for (const membershipMode of ["0", "1"]) for (const method of ["POST", "PATCH"])
  test(`client registry: a held ${method} does not write if the administrator becomes a client before it ends (membership mode ${membershipMode}, #982)`, async t => {
    const f = await fixture(t, { membershipMode });
    if (membershipMode === "1") await f.db.run("INSERT INTO local_membership VALUES ($1,'team'),($2,'team')", [OWNER, MEMBER]);
    const owner = await f.login(), member = await f.login(MEMBER);
    const csrf = async login => (await (await f.authenticated(login.cookie, "/auth/session")).json()).csrf_token;
    const send = async (verb, path, body) => f.authenticated(owner.cookie, path, { method: verb,
      headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": await csrf(owner), "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await send("PUT", "/api/admin/roles", { user_id: MEMBER, role: "management" })).status, 200);
    assert.equal((await send("PUT", "/api/admin/config", { version: 0, values: { "clientes.pueden_entrar": true } })).status, 200);
    const created = await send("POST", "/api/admin/client-registry", { name: "Synthetic client A" });
    assert.equal(created.status, 201);
    const client = await created.json();
    const registry = async () => (await f.authenticated(owner.cookie, "/api/admin/client-registry")).json();
    const before = await registry();
    assert.equal((await (await f.authenticated(member.cookie, "/auth/session")).json()).user.can_manage_roles, true);
    const token = await csrf(member), authenticated = Promise.withResolvers(), seen = f.server.roleStore.seen.bind(f.server.roleStore);
    f.server.roleStore.seen = async (identity, ...rest) => {
      const current = await seen(identity, ...rest);
      if (identity.id === MEMBER) authenticated.resolve();
      return current;
    };
    const path = method === "POST" ? "/api/admin/client-registry" : "/api/admin/client-registry/" + client.id;
    const body = JSON.stringify(method === "POST" ? { name: "Synthetic client B" } : { version: client.version, name: "Renamed" }), response = Promise.withResolvers();
    const pending = httpRequest(`http://127.0.0.1:${f.server.address().port}${path}`, { method,
      headers: { cookie: member.cookie, origin: PUBLIC_ORIGIN, "x-csrf-token": token, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
      res.resume(); res.on("end", () => response.resolve(res.statusCode));
    });
    pending.on("error", response.reject); t.after(() => pending.destroy());
    pending.write(body.slice(0, 1)); await authenticated.promise;
    // The route guard has passed. Now the person stops being team: the role and the session stay.
    if (membershipMode === "1") assert.equal((await send("PUT", "/api/admin/membership", { user_id: MEMBER, member_type: "client" })).status, 200);
    else f.users.set(MEMBER, 5);
    const now = (await (await f.authenticated(member.cookie, "/auth/session")).json()).user;
    assert.equal(now.is_guest, true);
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM role_assignments WHERE user_id=$1 AND role='management'", [MEMBER]))[0].n, 1);
    pending.end(body.slice(1));
    assert.equal(await response.promise, 403, "membership is the one of now, not the one at the start of the request");
    assert.deepEqual(await registry(), before, "nothing written: same clients, versions and revision");
  });

test("audit (#242): a person created without Plane and linked later keeps their id and their name",async t=>{
  const f=await fixture(t), owner=await f.login();
  const A="00000000-0000-4000-8000-0000000000a1", B="00000000-0000-4000-8000-0000000000b2", C="00000000-0000-4000-8000-0000000000c3";
  await f.db.run("INSERT INTO identities VALUES ($1, 'Persona Sintética', false)",[A]);
  await f.db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1, NULL, 'active', 0)",[A]);
  await f.db.run("INSERT INTO oiksys_identity_audit (at, actor, action, user_id) VALUES (1, $1, 'user_created', $2)",[OWNER,A]);
  const before=(await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries[0].target;
  await f.db.run("UPDATE oiksys_users SET plane_user_id=$1 WHERE id=$2",[B,A]);
  const after=(await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries[0].target;
  assert.deepEqual(before,{id:A,display_name:"Persona Sintética"});
  assert.deepEqual(after,before,"vincular con Plane no cambia el sujeto ni su nombre");
  // If the name is only known by the Plane UUID, it comes out through it; the id is still the audited one.
  await f.db.run("INSERT INTO identities VALUES ($1, 'Por Plane', false)",[B]);
  await f.db.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1, $2, 'active', 0)",[C,"00000000-0000-4000-8000-0000000000d4"]);
  await f.db.run("INSERT INTO identities VALUES ($1, 'Plane de C', false)",["00000000-0000-4000-8000-0000000000d4"]);
  await f.db.run("INSERT INTO oiksys_identity_audit (at, actor, action, user_id) VALUES (2, $1, 'plane_linked', $2)",[OWNER,C]);
  assert.deepEqual((await (await f.authenticated(owner.cookie,"/api/admin/audit")).json()).entries[0].target,{id:C,display_name:"Plane de C"});
});

test("register of clients (oiksys.client-registry.v1, #261): the panel edits it and a module reads it from inside",async t=>{
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const identity = { signer: createIdentitySigner({ privateKey, kid: "test-key" }),
    isInternalRequest: async (req, purpose) => req.headers["x-test-peer"] === purpose };
  const sha=token=>createHash("sha256").update(token).digest("hex");
  const clientRegistry={services:parseRegistryServices(JSON.stringify({anuncios:{token_sha256:sha("token-anuncios-sintetico"),apps:["anuncios"],client_registry:"read"},
    tableros:{token_sha256:sha("token-tableros-sintetico"),apps:["tableros"]}}))};
  const f=await fixture(t,{identity,clientRegistry});
  const owner=await f.login(), member=await f.login(MEMBER);
  const csrf=(await (await f.authenticated(owner.cookie,"/auth/session")).json()).csrf_token;
  const write=(cookie,method,path,body)=>f.authenticated(cookie,path,{method,headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf,"content-type":"application/json"},body:JSON.stringify(body)});
  const P="11111111-1111-4111-8111-111111111111";
  assert.equal((await f.authenticated(member.cookie,"/api/admin/client-registry")).status,403);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/client-registry?x=1")).status,400);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/client-registry",{method:"DELETE",headers:{origin:PUBLIC_ORIGIN,"x-csrf-token":csrf}})).status,405);
  assert.equal((await f.authenticated(owner.cookie,"/api/admin/client-registry",{method:"POST",headers:{origin:PUBLIC_ORIGIN},body:"{}"})).status,403,"sin CSRF");
  const created=await write(owner.cookie,"POST","/api/admin/client-registry",{name:"Concesionario A",plane_project_id:P});
  assert.equal(created.status,201);
  const client=await created.json();
  assert.equal(client.schema_version,"oiksys.client-registry.cliente.v1");
  assert.match(client.id,/^cl_[0-9a-hjkmnp-tv-z]{26}$/);
  assert.equal((await write(owner.cookie,"POST","/api/admin/client-registry",{name:"B",plane_project_id:P})).status,409);
  const bad=await write(owner.cookie,"POST","/api/admin/client-registry",{name:"a@b"});
  assert.deepEqual([bad.status,await bad.json()],[400,{error:{code:"invalid_client"}}]);
  const stale=await write(owner.cookie,"PATCH","/api/admin/client-registry/"+client.id,{version:9,name:"B"});
  assert.deepEqual([stale.status,await stale.json()],[409,{error:{code:"version_conflict"},version:1}]);
  const renamed=await write(owner.cookie,"PATCH","/api/admin/client-registry/"+client.id,{version:1,name:"B"});
  const renamedClient=await renamed.json();
  assert.equal(renamedClient.schema_version,"oiksys.client-registry.cliente.v1");
  assert.equal(renamedClient.name,"B");
  assert.equal((await write(member.cookie,"PATCH","/api/admin/client-registry/"+client.id,{version:2,name:"C"})).status,403);
  assert.equal((await write(owner.cookie,"PATCH","/api/admin/client-registry/"+P,{version:2,name:"C"})).status,404);
  const links=await (await f.authenticated(owner.cookie,"/api/admin/client-registry/"+client.id+"/plane-links")).json();
  assert.deepEqual(links.links.map(l=>l.project_id),[P]);
  const list=await (await f.authenticated(owner.cookie,"/api/admin/client-registry")).json();
  // Inside: only from the peer «proxy» and with the credential of a service that reads the audit; the same as the panel
  // sees.
  const inner=(headers={},options={})=>f.request("/internal/client-registry/v1/clients",{...options,headers});
  const reader={"x-test-peer":"proxy",authorization:"Bearer token-anuncios-sintetico"};
  assert.equal((await inner()).status,404,"listener público: sin peer proxy");
  assert.equal((await inner({"x-test-peer":"anuncios",authorization:reader.authorization})).status,404,"la IP de un módulo no basta");
  assert.equal((await inner({"x-test-peer":"proxy"})).status,401);
  assert.equal((await inner({"x-test-peer":"proxy",authorization:"Bearer token-ajeno-sintetico"})).status,401);
  assert.equal((await inner({"x-test-peer":"proxy",authorization:"Bearer token-tableros-sintetico"})).status,403,"servicio sin client_registry");
  assert.equal((await inner({...reader,"x-oiksys-identity":"forjada","x-oiksys-peer":"anuncios"})).status,200,"las cabeceras de fuera no cambian nada");
  const inside=await inner(reader);
  assert.equal(inside.status,200);
  assert.equal(inside.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await inside.json(),list);
  assert.equal(list.schema_version,"oiksys.client-registry.v1");
  assert.equal((await f.request("/internal/client-registry/v1/clients?x=1",{headers:reader})).status,400);
  assert.equal((await inner(reader,{method:"POST"})).status,405);
  const audit=await (await f.authenticated(owner.cookie,"/api/admin/audit")).json();
  assert.ok(audit.entries.some(e=>e.kind==="cliente"&&e.action==="client_renamed"&&e.client.id===client.id));
});

test("register of clients with no module identity or no services file: the internal route does not exist",async t=>{
  const f=await fixture(t);
  assert.equal((await f.request("/internal/client-registry/v1/clients",{headers:{authorization:"Bearer token-anuncios-sintetico"}})).status,404);
});


test("MCP connection: shell session, linked person and specific assertion; closed by default", async t => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const identity = { signer: createIdentitySigner({ privateKey, kid: "test-key" }), isInternalRequest: async () => false };
  const f = await fixture(t, { identity, mcpConnect: true });
  const request = randomBytes(32).toString("base64url"), path = "/auth/mcp/connect?request=" + request;
  const missing = await f.request(path); assert.equal(missing.status, 302);
  assert.equal(missing.headers.get("location"), "/?next=%2Fauth%2Fmcp%2Fcontinue");
  const flow = missing.headers.getSetCookie()[0];
  assert.match(flow, /Secure; HttpOnly; SameSite=Lax/); assert.doesNotMatch(flow, /Domain=/);
  const login = await f.login();
  assert.equal((await f.authenticated(login.cookie, path + "&request=" + request)).status, 400);
  assert.equal((await f.authenticated(login.cookie, path, {method:"POST"})).status, 405);
  assert.equal((await f.authenticated(login.cookie, "/auth/mcp/continue")).status, 400);
  assert.equal((await f.authenticated(login.cookie, path)).status, 401, "sin vínculo no se firma");
  const PERSON = "00000000-0000-4000-8000-000000000099";
  await f.db.run("INSERT INTO oiksys_users (id,plane_user_id,status,created) VALUES ($1,$2,'active',0)", [PERSON, OWNER]);
  const response = await f.authenticated(login.cookie, "/auth/mcp/continue", { headers: { cookie: login.cookie + "; " + flow.split(";")[0] } });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  const target = new URL(response.headers.get("location"));
  assert.equal(target.origin, "https://mcp.oiksys.example"); assert.equal(target.pathname, "/oauth/connect/receive"); assert.equal(target.search, "");
  const token = new URLSearchParams(target.hash.slice(1)).get("assertion"), parts = token.split(".");
  assert.equal(verify("RSA-SHA256", Buffer.from(parts.slice(0, 2).join(".")), publicKey, Buffer.from(parts[2], "base64url")), true);
  const header = JSON.parse(Buffer.from(parts[0], "base64url"));
  const claims = JSON.parse(Buffer.from(parts[1], "base64url"));
  assert.deepEqual(header, { alg: "RS256", typ: "oiksys.mcp-connect.v1+jwt", kid: "test-key" });
  assert.equal(claims.aud, "oiksys-mcp-connect"); assert.equal(claims.sub, PERSON); assert.equal(claims.request, request);
  assert.equal(claims.exp - claims.iat, 60); assert.ok(claims.jti);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [PERSON]);
  assert.equal((await f.authenticated(login.cookie, path)).status, 401);
  f.advance(900_001);
  assert.equal((await f.authenticated(login.cookie, "/auth/mcp/continue", { headers: { cookie: login.cookie + "; " + flow.split(";")[0] } })).status, 400);
  const off = await fixture(t, { identity });
  assert.equal((await off.request(path)).status, 404);
});

test("CSP: public reports limited, normalized and visible only for administration", async t => {
  const f = await fixture(t), owner = await f.login(), member = await f.login(MEMBER);
  const path = "/api/bff/v1/csp-informes", admin = "/api/admin/csp-informes";
  const post = (body, type = "application/csp-report") => f.request(path, { method: "POST", headers: { "content-type": type, cookie: "privado=secreto", authorization: "Bearer secreto" }, body });
  const legacy = JSON.stringify({ "csp-report": { "document-uri": "https://oiksys.example/aplicaciones/usuario-privado?token=secreto#fragmento", "effective-directive": "script-src-elem", "blocked-uri": "https://cdn.example.test/ruta?token=secreto", "script-sample": "secreto" } });
  assert.equal((await post(legacy)).status, 200);
  const modern = JSON.stringify([{ type: "csp-violation", body: { documentURL: "https://id.oiksys.example/if/flow/persona/?correo=secreto", effectiveDirective: "script-src-elem", blockedURL: "https://cdn.example.test/otra" } }]);
  assert.equal((await post(modern, "application/reports+json; charset=utf-8")).status, 200);
  assert.equal((await post(legacy, "application/json")).status, 415);
  assert.equal((await post("x".repeat(16385))).status, 413);
  assert.equal((await post("{" )).status, 400);
  assert.equal((await f.request(admin)).status, 401);
  assert.equal((await f.authenticated(member.cookie, admin)).status, 403);
  const response = await f.authenticated(owner.cookie, admin);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.agregados, [
    { directiva: "script-src-elem", origen_bloqueado: "https://cdn.example.test", pagina: "https://oiksys.example/aplicaciones/", documento: "shell", total: 1 },
    { directiva: "script-src-elem", origen_bloqueado: "https://cdn.example.test", pagina: "https://id.oiksys.example/", documento: "iam", total: 1 },
  ]);
  assert.equal(data.recientes.length, 2);
  assert.doesNotMatch(JSON.stringify(data), /secreto|privado|usuario-privado|persona|fragmento/);
  assert.equal((await post(legacy)).status, 200);
  assert.equal((await (await f.authenticated(owner.cookie, admin)).json()).agregados.find(item => item.documento === "shell").total, 2);
  for (let i = 0; i < 114; i++) assert.equal((await post(legacy)).status, 200);
  assert.equal((await post(legacy)).status, 429);
  f.advance(60_000);
  assert.equal((await post(legacy)).status, 200);
  assert.equal((await (await f.authenticated(owner.cookie, admin)).json()).recientes.length, 100);
});

test("CSP: the report of Safari, the modern form under the older type, is counted like the others", async t => {
  const f = await fixture(t), owner = await f.login();
  const post = body => f.request("/api/bff/v1/csp-informes", { method: "POST", headers: { "content-type": "application/csp-report" }, body: JSON.stringify(body) });
  const body = { documentURL: "https://oiksys.example/aplicaciones/usuario-privado?token=secreto", effectiveDirective: "script-src-elem", blockedURL: "https://cdn.example.test/ruta?token=secreto", sample: "secreto" };
  const report = { type: "csp-violation", url: body.documentURL, body };
  assert.equal((await post(report)).status, 200);
  assert.equal((await post({ "csp-report": { "document-uri": body.documentURL, "effective-directive": body.effectiveDirective, "blocked-uri": body.blockedURL } })).status, 200);
  const data = await (await f.authenticated(owner.cookie, "/api/admin/csp-informes")).json();
  assert.deepEqual(data.agregados, [{ directiva: "script-src-elem", origen_bloqueado: "https://cdn.example.test", pagina: "https://oiksys.example/aplicaciones/", documento: "shell", total: 2 }]);
  assert.doesNotMatch(JSON.stringify(data), /secreto|privado/);
  for (const wrong of [{ ...report, type: "deprecation" }, { type: "csp-violation" }, { ...report, body: { ...body, effectiveDirective: "invented" } }, { ...report, body: { ...body, documentURL: "https://elsewhere.example/" } }, body, null, []])
    assert.equal((await post(wrong)).status, 400, JSON.stringify(wrong));
});

test("CSP: after 413, 415 or 429 the BFF cuts the connection and does not go on reading a body in parts", async t => {
  const { connect } = await import("node:net");
  const f = await fixture(t), port = f.server.address().port, REPORT = "application/csp-report";
  async function open(type, length = "Transfer-Encoding: chunked") {
    const socket = connect(port, "127.0.0.1"), seen = { text: "", closed: false };
    await once(socket, "connect");
    socket.on("data", chunk => { seen.text += chunk; });
    socket.on("error", () => {});
    // Not events.once: it rejects when the connection is cut with a reset, which is one of the ways to close it.
    const done = new Promise(resolve => socket.once("close", () => { seen.closed = true; resolve(); }));
    socket.write(`POST /api/bff/v1/csp-informes HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: ${type}\r\n${length}\r\n\r\n`);
    const end = async () => {
      let timer; await Promise.race([done, new Promise(r => { timer = setTimeout(r, 10_000); })]); clearTimeout(timer);
      socket.destroy();
      return { status: Number(seen.text.match(/^HTTP\/1\.1 (\d{3})/)?.[1]), connectionClose: /\r\nconnection: close\r\n/i.test(seen.text), closed: seen.closed };
    };
    return { socket, seen, end };
  }
  // The answer is asked for with a body that stops halfway: the client never ends it, and it sends nothing the BFF will
  // leave unread. Closing with unread bytes resets the connection, and then the client can lose an answer already sent.
  async function refused(status, type, length, body = "") {
    const { socket, end } = await open(type, length);
    if (body) socket.write(body);
    assert.deepEqual(await end(), { status, connectionClose: true, closed: true }, `${status}: answers and closes without waiting for the rest`);
  }
  // Whoever goes on sending is cut. It may or may not get to read the answer, so only the cut is asked for.
  async function cut(status, type, first) {
    const { socket, seen, end } = await open(type), chunk = n => `${n.toString(16)}\r\n${"x".repeat(n)}\r\n`;
    socket.write(chunk(first));
    let sentAfter = 0;
    for (let i = 0; i < 200 && !seen.closed; i++) {
      await new Promise(r => setTimeout(r, 5));
      if (!seen.closed && socket.writable) { socket.write(chunk(8192)); sentAfter++; }
    }
    const result = await end();
    assert.ok(result.closed && sentAfter < 200, `${status}: the server does not go on reading blocks`);
    if (seen.text) assert.equal(result.status, status);
  }
  await refused(413, REPORT, undefined, "10000\r\n" + "x".repeat(16385));
  await refused(415, "application/json");
  await refused(413, REPORT, "Content-Length: 20000");
  await cut(413, REPORT, 16385);
  await cut(415, "application/json", 1024);
  const legacy = JSON.stringify({ "csp-report": { "document-uri": "https://oiksys.example/", "effective-directive": "img-src", "blocked-uri": "data" } });
  // Five requests so far: these reach the 120 of a minute.
  for (let i = 0; i < 115; i++) {
    const response = await f.request("/api/bff/v1/csp-informes", { method: "POST", headers: { "content-type": REPORT }, body: legacy });
    assert.equal(response.status, 200); await response.arrayBuffer();
  }
  await refused(429, REPORT);
  await cut(429, REPORT, 1024);
});

test("Inicio read benchmark", async t => {
  const f = await fixture(t), { cookie } = await f.login();
  const paths = ["/auth/session", ...["notices", "notifications", "inbox", "plan"].map(s => "/api/sections/" + s)];
  for (const path of paths) {
    f.control.sectionBody = path.endsWith("/plan") ? {schema_version:"nexo-plan.v1",workspace_slug:"demo",state:"partial",areas:["hoy","ofertas","recepcion"],items:[],sources:{hoy:{state:"available"}},more:false} : undefined;
    const samples = [];
    for (let i = 0; i < 31; i++) {
      const start = performance.now(), response = await f.authenticated(cookie, path);
      assert.equal(response.status, 200);
      const timing = response.headers.get("server-timing");
      assert.match(timing, /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})+$/);
      assert.match(timing, /oiksys-db;dur=/);
      assert.match(timing, /plane;dur=/);
      await response.arrayBuffer();
      if (i) samples.push(performance.now() - start);
    }
    samples.sort((a,b) => a-b);
    console.log(`BENCH ${path} p50=${samples[14].toFixed(2)} p95=${samples[28].toFixed(2)} ms`);
  }
  const denied = await f.request("/api/sections/notices");
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("server-timing"), /^total;dur=\d+\.\d{2}(?:, oiksys-db;dur=\d+\.\d{2})*$/);
});


test("Inicio cache isolates authenticated sessions and invalidates on writes", async t => {
  const f = await fixture(t, { personCacheTtl: 1000 });
  const a = await f.login(), same = await f.login(), b = await f.login(MEMBER), guest = await f.login(GUEST);
  const read = cookie => f.authenticated(cookie, "/api/sections/notices");
  let response = await read(a.cookie); assert.match(response.headers.get("server-timing"), /cache;desc=miss/);
  const aBody = await response.text();
  response = await read(a.cookie); assert.match(response.headers.get("server-timing"), /cache;desc=hit/);
  assert.equal(await response.text(), aBody); assert.equal(response.headers.get("cache-control"), "private, no-store");
  response = await read(same.cookie); assert.match(response.headers.get("server-timing"), /cache;desc=miss/);
  response = await read(b.cookie); assert.match(response.headers.get("server-timing"), /cache;desc=miss/);
  assert.equal((await response.json()).user_id, MEMBER);
  assert.equal((await read(guest.cookie)).status, 403);
  const session = await (await f.authenticated(a.cookie, "/auth/session")).json();
  assert.equal((await f.authenticated(a.cookie, "/api/admin/roles", { method: "PUT", headers: { origin: PUBLIC_ORIGIN,
    "x-csrf-token": session.csrf_token, "content-type": "application/json" }, body: JSON.stringify({user_id: MEMBER, role: "administration"}) })).status, 200);
  assert.match((await read(a.cookie)).headers.get("server-timing"), /cache;desc=miss/);
  f.advance(1000); assert.match((await read(a.cookie)).headers.get("server-timing"), /cache;desc=miss/);
});

test('Inicio cache off preserves response bytes and always reads upstream', async t => {
  const f = await fixture(t), a = await f.login();
  const first = await f.authenticated(a.cookie, '/api/sections/notices');
  const firstBody = await first.text();
  const second = await f.authenticated(a.cookie, '/api/sections/notices');
  assert.equal(await second.text(), firstBody);
  assert.doesNotMatch(second.headers.get('server-timing'), /cache;desc=/);
  assert.equal(f.calls.filter(call => call.path === '/nexo/avisos').length, 2);
});

test("Menu reads include duration-only timings on success and authentication failure", async t => {
  const f = await fixture(t, { staticFiles: { "roles.json": "{}" }, tools: true }), { cookie } = await f.login();
  const paths = ["/api/profile", "/roles.json", "/api/herramientas/v1", "/auth/session", "/api/sections/notices", "/api/sections/plan"];
  const timing = /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})*$/;
  for (const path of paths) {
    f.control.sectionBody = path.endsWith("/plan") ? {schema_version:"nexo-plan.v1",workspace_slug:"demo",state:"partial",areas:["hoy","ofertas","recepcion"],items:[],sources:{hoy:{state:"available"}},more:false} : undefined;
    for (const [response, status] of [[await f.authenticated(cookie, path), 200], [await f.request(path), 401]]) {
      assert.equal(response.status, status, path);
      assert.match(response.headers.get("server-timing"), timing, path);
    }
    const otherMethod = await f.request(path, { method: "POST" });
    assert.equal(otherMethod.headers.get("server-timing"), null, path);
  }
  const query = await f.authenticated(cookie, "/api/profile?view=menu");
  assert.equal(query.status, 200);
  assert.match(query.headers.get("server-timing"), timing);
  assert.equal((await f.request("/api/profile/other")).headers.get("server-timing"), null);
});

test("Frame section read timings", async t => {
  const f = await fixture(t), { cookie } = await f.login();
  const report = `project_id=${MEMBER}&from=2026-10-01&to=2026-10-20&compare_from=2026-09-01&compare_to=2026-09-20&granularity=week`;
  for (const path of ["/api/sections/planner?month=2026-11", "/api/sections/studio", "/api/sections/paid", "/api/sections/results?" + report]) {
    const samples = [];
    for (let i = 0; i < 31; i++) {
      const start = performance.now(), response = await f.authenticated(cookie, path);
      assert.equal(response.status, 200, path);
      const timing = response.headers.get("server-timing");
      assert.match(timing, /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})+$/);
      assert.match(timing, /oiksys-db;dur=/);
      assert.match(timing, /plane;dur=/);
      await response.arrayBuffer();
      if (i) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    console.log(`BENCH ${path.split("?")[0]} p50=${samples[14].toFixed(2)} p95=${samples[28].toFixed(2)} ms`);
    const denied = await f.request(path);
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("server-timing"), /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})*$/);
  }
});

test("Section hourly timing writes route literals and numbers only, and nothing when off", async t => {
  const lines = [];
  const f = await fixture(t, { homeTiming: true, timingLog: line => lines.push(line), personCacheTtl: 1000 });
  const { cookie } = await f.login();
  const secret = { query: "marker-query-zz9", session: cookie.split("=")[1] };
  const path = `/api/sections/notices?client=${secret.query}&user=${OWNER}`;
  // Each response's own Server-Timing says what the aggregate must have seen: total and summed Plane entries.
  const seen = [];
  const keep = async response => {
    const header = response.headers.get("server-timing"), span = name => [...header.matchAll(new RegExp(`(?:^|, )${name};dur=([0-9.]+)`, "g"))].map(m => Number(m[1]));
    const plane = span("plane");
    seen.push({ total: span("total")[0], plane: plane.length ? plane.reduce((a, b) => a + b, 0) : null });
    await response.arrayBuffer(); return response;
  };
  for (let i = 0; i < 2; i++) await keep(await f.authenticated(cookie, "/api/sections/notices"));
  assert.equal((await keep(await f.authenticated(cookie, path))).status, 400, "notices takes no query; it still counts");
  await keep(await f.request("/api/sections/notices"));
  const sections = ["/api/sections/paid", "/api/sections/studio"];
  for (const section of sections) {
    const response = await f.authenticated(cookie, `${section}?project_id=${MEMBER}`, { headers: { "x-test-marker": secret.query } });
    assert.equal(response.status, 200, section);
    assert.match(response.headers.get("server-timing"), /^total;dur=\d+\.\d{2}(?:, (?:oiksys-db|plane);dur=\d+\.\d{2})+$/);
    assert.deepEqual(await response.json(), { schema_version: "synthetic-section", user_id: OWNER });
  }
  await (await f.authenticated(cookie, "/auth/session")).arrayBuffer();
  await (await f.authenticated(cookie, "/api/bff/v1/buscar?q=" + secret.query)).arrayBuffer();
  assert.deepEqual(lines, [], "nothing is written inside the hour");
  f.advance(3_600_000);
  await (await f.authenticated(cookie, "/api/sections/inbox")).arrayBuffer();
  assert.equal(lines.length, 3);
  const line = JSON.parse(lines[0]);
  assert.deepEqual(Object.keys(line), ["event", "hour", "route", "n", "total_ms", "plane_ms", "plane_n", "plane_none", "cache_hit", "status", "sampled"]);
  assert.equal(line.route, "/api/sections/notices");
  assert.equal(line.n, 4);
  assert.deepEqual(line.status, { "2xx": 2, "3xx": 0, "4xx": 2, "5xx": 0 });
  // The Plane span is every Plane call of the request, identity (/nexo/me) included: the cache hit and the 400 still
  // read it. The 401 never reached Plane and is counted apart, not as 0.
  assert.equal(line.plane_n, 3); assert.equal(line.plane_none, 1); assert.equal(line.cache_hit, 1);
  // Nearest rank over the header values; each header entry is rounded to 0.01 ms, the line to 0.1 ms.
  const ranks = values => { const v = values.sort((a, b) => a - b); return { p50: v[Math.ceil(v.length / 2) - 1], p95: v[Math.ceil(0.95 * v.length) - 1] }; };
  const near = (actual, expected, what) => { for (const k of ["p50", "p95"]) assert.ok(Math.abs(actual[k] - expected[k]) <= 0.1, `${what} ${k}: ${actual[k]} vs ${expected[k]}`); };
  near(line.total_ms, ranks(seen.map(r => r.total)), "total");
  near(line.plane_ms, ranks(seen.filter(r => r.plane !== null).map(r => r.plane)), "plane");
  assert.equal(seen.filter(r => r.plane === null).length, line.plane_none);
  const added = lines.slice(1).map(raw => JSON.parse(raw));
  assert.deepEqual(added.map(entry => entry.route), sections);
  for (const entry of added) {
    assert.deepEqual(Object.keys(entry), Object.keys(line));
    assert.equal(entry.n, 1);
    assert.equal(entry.plane_n, 1);
    assert.equal(entry.status["2xx"], 1);
    assert.ok(entry.total_ms.p50 >= entry.plane_ms.p50 && entry.plane_ms.p50 > 0);
  }
  for (const leak of [secret.query, secret.session, OWNER, MEMBER, "client=", "project_id", "?", "127.0.0.1", "cookie", "Synthetic", "demo"])
    assert.ok(lines.every(raw => !raw.includes(leak)), leak);

  const off = [], g = await fixture(t, { homeTiming: false, timingLog: line => off.push(line) }), other = await g.login();
  await (await g.authenticated(other.cookie, "/api/sections/notices")).arrayBuffer();
  g.advance(3_600_000);
  await (await g.authenticated(other.cookie, "/api/sections/notices")).arrayBuffer();
  await new Promise(resolve => { g.server.close(resolve); g.server.closeAllConnections(); });
  assert.deepEqual(off, []);
});
