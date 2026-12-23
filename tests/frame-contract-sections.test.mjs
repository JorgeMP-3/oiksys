import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, readdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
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
  const dir=await mkdtemp(join(tmpdir(), "cx6-webs-"));t.after(()=>rm(dir,{recursive:true,force:true})); const identities=new Map();let calls=0, sectionBody;
  await mkdir(join(dir,"shell"));await writeFile(join(dir,"index.html"),"portal");await writeFile(join(dir,"shell/index.html"),"shell");
  const config={websDir:join(dir,"webs"),dist:dir,key:randomBytes(32),secret:"synthetic-secret-for-webs-test-only",ownerIds:[OWNER],matrix,workspace:"demo"};
  const options={db:await testDb(t),fetchImpl:async (url,options)=>{
    calls++;
    const identity=identities.get(options.headers.authorization.slice(7));
    if (!url.startsWith(INTERNAL_ORIGIN+"/nexo/me?")) return Response.json(sectionBody);
    return identity ? Response.json({schema_version:"nexo-me.v1",user:{id:identity.id},workspace:{slug:"demo",role:identity.role},projects:identity.projects.map(id=>({id}))}) : Response.json({error:"invalid_token"},{status:401});
  }};
  let server;
  async function start(){server=createBffServer(config,options);server.listen(0,"127.0.0.1");await once(server,"listening");}
  // Otra instancia con la misma base, clave y volumen de Webs (bff-a y bff-b).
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
  return {setSectionBody(value){ sectionBody=value; },instance,db:options.db,get server(){return server;},get calls(){return calls;},dir,config,login,request,create,ingest,restart:async()=>{await stop();await start();}};
}

test("Webs reads expose the fields used by the frame", async t => {
  const f = await fixture(t), owner = await f.login(), guest = await f.login(PROJECT, 5);
  const created = await f.create(owner);
  assert.equal(created.status, 201);
  assert.equal((await f.ingest(created.body.publish_token)).status, 201);
  assert.equal((await f.create(owner, "github", { source: { type: "github", repository: "https://github.com/example/site" } })).status, 201);
  assert.equal((await f.request("/api/webs/demo/versions/v1/decisions", { session: owner, method: "POST", body: { state: "aprobada", expected_state: "propuesta", comment: "Reviewed" } })).status, 200);
  const paths = ["/api/webs", "/api/webs/admin", "/api/webs/demo", "/api/webs/demo/versions/v1"];
  const expected = [["capabilities", "webs"], ["audit", "permissions", "revision", "storage", "storage_warning_bytes"], ["capabilities", "versions", "web"], ["capabilities", "decisions", "version", "web"]];
  const keys = (value, wanted) => assert.deepEqual(Object.keys(value).sort(), wanted.toSorted());
  const type = (value, fields) => { for (const [key, kind] of Object.entries(fields)) assert.equal(typeof value[key], kind, key); };
  for (const [index, path] of paths.entries()) {
    const denied = await f.request(path), forbidden = await f.request(path, { session: guest });
    assert.equal(denied.status, 401, path); assert.deepEqual(denied.body, { error: { code: "authentication_required" } }); assert.equal(forbidden.status, 403, path); assert.deepEqual(forbidden.body, { error: { code: "forbidden" } });
    const response = await f.request(path, { session: owner });
    assert.equal(response.status, 200, path); keys(response.body, expected[index]);
    const { capabilities, web, webs, version, versions, storage, permissions, audit, decisions } = response.body;
    if (capabilities) type(capabilities, Object.fromEntries(["can_read", "can_add", "can_publish", "can_decide", "can_admin", "can_upload"].map(key => [key, "boolean"])));
    for (const item of [web, ...(webs ?? [])].filter(Boolean)) { type(item, { slug: "string", name: "string" }); type(item.source, { type: "string" }); if (item.source.type === "github") type(item.source, { repository: "string" }); assert.ok(item.project_id === null || typeof item.project_id === "string"); }
    for (const item of [version, ...(versions ?? [])].filter(Boolean)) { type(item, { label: "string", state: "string", created_at: "string", size_bytes: "number", preview_url: "string" }); type(item.source, { type: "string" }); assert.ok(item.source.ref === null || typeof item.source.ref === "string"); }
    if (storage) { type(storage, { used_bytes: "number", warning_bytes: "number", warning: "boolean" }); type(response.body, { revision: "number", storage_warning_bytes: "number" }); for (const rule of Object.values(permissions)) { type(rule, { all_internal: "boolean" }); assert.ok(Array.isArray(rule.roles)); assert.ok(Array.isArray(rule.user_ids)); } assert.ok(Array.isArray(audit)); assert.ok(audit.length); for (const event of audit) { type(event, { action: "string", actor_id: "string", created_at: "string", comment: "string" }); assert.ok(Object.hasOwn(event, "before_value")); assert.ok(Object.hasOwn(event, "after_value")); } }
    if (decisions) { assert.ok(Array.isArray(decisions)); assert.ok(decisions.length); for (const decision of decisions) type(decision, { to_state: "string", created_at: "string", actor_id: "string", comment: "string" }); }
  }
});

// Section responses are supplied by Plane; these fixtures pin what the BFF relays,
// rather than proving that a deployed Plane emits the same shapes.
const work = { name: "Work", key: "DEMO-1", href: "/demo/work/" };
const project = { name: "Client", identifier: "CLI" };
const counter = { count: 2, more: false };
const row = { work_item: work, project, client: { name: "Client" }, ad: { name: "Ad" }, creative: { name: "Creative" }, name: "Work", href: "/demo/work/", date: "2026-11-01", due_date: "2026-11-01", phase: "producing", kind: "design", what: "proposal", assignees: [{ display_name: "Person" }], reviewers: [{ display_name: "Person" }], value: 1, formats: ["story"], verdict: { state: "vigilar" }, metrics: { spend: "10", impressions: 2, ctr: "2", leads: 1, cpl: "10" }, period: { from: "2026-11-01", to: "2026-11-02" }, currency: "EUR", delivery: { href: "/demo/work/" }, state: "vencida", valid_until: "2026-11-01", active_ads: 1, ads: [{ name: "Ad", href: "/demo/ad/" }] };
const segment = { unit: "lead", status: "complete", table: { total: { total: { current: 2, previous: 1 } }, rows: [{ brand: "Brand", vehicle: "car", channels: { total: { current: 2, previous: 1 } }, meta: { current: 2, previous: 1 } }] }, models: { rows: [{ brand: "Brand", model: "Model", vehicle: "car", channels: { total: { current: 2, previous: 1 } } }] }, series: { granularity: "week", current: [], previous: [] } };
const planner = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url)));
const sections = {
  today: { schema_version: "nexo-hoy.v1", today: { total: 1, items: [{ name: "Work", href: "/demo/work/", date: "2026-11-01", client: { name: "Client" } }] } },
  notices: { schema_version: "nexo-avisos.v1", workspace_slug: "demo", inbox: counter, to_review: counter, ready_to_publish: counter, alerts: counter, offer_alerts: counter },
  notifications: { schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/", unread: { total: 2, mentions: 1 }, items: [{ kind: "state", value: "Done", actor: { display_name: "Person" }, work_item: work, project, created_at: "2026-11-01T09:00:00Z", read: false }] },
  inbox: { schema_version: "nexo-recepcion.v1", total: 1, next_cursor: { items: "next" }, items: [{ channel: "email", received_at: "2026-11-01T09:00:00Z", last_message_at: "2026-11-01T09:00:00Z", title: "Subject", summary: "Summary", sender: "Person", forwarded: false, unassigned: false, project, href: "/demo/inbox/" }] },
  plan: { schema_version: "nexo-plan.v1", workspace_slug: "demo", state: "available", areas: ["hoy", "ofertas", "recepcion"], items: [{ rank: 1, title: "Work", reason: "Due", href: "/demo/work/", urgent: true, scope: "personal", date: "2026-11-01", source: { section: "hoy" } }], sources: { hoy: { state: "available" } }, more: false },
  planner,
  studio: { schema_version: "nexo-estudio.v1", pending: [row], to_review: [row], performance: [row], next_cursor: { pending: "next", to_review: null, performance: null } },
  paid: { schema_version: "nexo-paid.v1", ready_to_publish: [row], stats: [row], alerts: [row], offer_alerts: [row], next_cursor: { ready_to_publish: null, stats: null, alerts: null, offer_alerts: "next" } },
  results: { schema_version: "nexo-resultados.v1", report: { project_id: PROJECT, project_name: "Client", totals: [segment], sources: [{ name: "CRM", provider: "crm", tables: [segment] }] }, unavailable: [{ dimension: "comercial" }] },
};
const sectionKeys = {
  today: "schema_version today", notices: "schema_version workspace_slug inbox to_review ready_to_publish alerts offer_alerts",
  notifications: "schema_version workspace_slug href unread items", inbox: "schema_version total next_cursor items",
  plan: "schema_version workspace_slug state areas items sources more", planner: "schema_version generated_at today month previous_month periods projects current previous next_cursor decision",
  studio: "schema_version pending to_review performance next_cursor", paid: "schema_version ready_to_publish stats alerts offer_alerts next_cursor",
  results: "schema_version report unavailable",
};
// Unlike an equality assertion, this permits values to change while checking every
// represented nested field and its type, including populated arrays and nullable cursors.
function shape(actual, sample, path = "response") {
  if (sample === null) return assert.equal(actual, null, path);
  if (Array.isArray(sample)) {
    assert.ok(Array.isArray(actual), path); assert.equal(actual.length, sample.length, path);
    sample.forEach((value, i) => shape(actual[i], value, `${path}[${i}]`)); return;
  }
  if (typeof sample === "object") {
    assert.ok(actual && typeof actual === "object" && !Array.isArray(actual), path);
    for (const [key, value] of Object.entries(sample)) { assert.ok(Object.hasOwn(actual, key), `${path}.${key}`); shape(actual[key], value, `${path}.${key}`); }
    return;
  }
  assert.equal(typeof actual, typeof sample, path);
}

test("Section reads preserve the frame's Plane response fields and access rules", async t => {
  const f = await fixture(t), owner = await f.login(), guest = await f.login(PROJECT, 5);
  for (const [section, body] of Object.entries(sections)) {
    const path = `/api/sections/${section}` + (section === "results" ? `?project_id=${PROJECT}&from=2026-10-01&to=2026-10-20&compare_from=2026-09-01&compare_to=2026-09-20` : "");
    f.setSectionBody(body);
    const anonymous = await f.request(path); assert.equal(anonymous.status, 401, path);
    const guestResponse = await f.request(path, { session: guest });
    assert.deepEqual(anonymous.body, { error: "authentication_required" });
    if (section !== "results") assert.deepEqual(guestResponse.body, { error: "forbidden" });
    assert.equal(guestResponse.status, section === "results" ? 200 : 403, path);
    if (section === "results") { assert.deepEqual(Object.keys(guestResponse.body).sort(), sectionKeys[section].split(" ").sort()); shape(guestResponse.body, body, `${path} guest`); }
    const response = await f.request(path, { session: owner });
    assert.equal(response.status, 200, path);
    assert.deepEqual(Object.keys(response.body).sort(), sectionKeys[section].split(" ").sort(), path);
    shape(response.body, body, path);
  }
});
