import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, chmod, symlink, link, rm } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig, loadPermisosConfig, loadClientRegistryConfig } from "../src/config.mjs";
import { sectionParams } from "../src/sections.mjs";
import { tempDir } from "../test-support/tmp.mjs";
const OWNER="00000000-0000-4000-8000-000000000001";
async function external(t) {
  const dir=await tempDir(t, "nexo-config-");
  const env={NEXO_TOKEN_KEY_FILE:join(dir,"key"),NEXO_OAUTH_CLIENT_SECRET_FILE:join(dir,"secret"),NEXO_OWNER_IDS_FILE:join(dir,"owners"),NEXO_PG_PASSWORD_FILE:join(dir,"pg")};
  await Promise.all([[env.NEXO_TOKEN_KEY_FILE,Buffer.alloc(32,7)],[env.NEXO_OAUTH_CLIENT_SECRET_FILE,"synthetic-"+"s".repeat(40)],[env.NEXO_OWNER_IDS_FILE,JSON.stringify([OWNER])],[env.NEXO_PG_PASSWORD_FILE,"synthetic-pg-password\n"]].map(([p,value])=>writeFile(p,value,{mode:0o600})));
  return {env,dir};
}
test("fixed internal origins and private external owner UUIDs at boot",async t=>{
  const {env}=await external(t), config=await loadConfig(env); assert.deepEqual(config.ownerIds,[OWNER]); assert.equal(config.port,8080); assert.equal(config.websDir,"/srv/nexo/webs");
  assert.equal(config.identity, undefined);
  // The Postgres of OikSys (#164): the values of oiksys-db by default and the password only from its private file.
  assert.deepEqual(config.database,{host:"oiksys-db",port:5432,database:"bff",user:"bff",password:"synthetic-pg-password"});
  assert.equal(config.slot,null);assert.equal((await loadConfig({...env,NEXO_SLOT:"b",NEXO_VERSION:"r1"})).slot,"b");
  // Inicio's hourly timing line (C1b): on unless the variable says 0.
  assert.equal(config.homeTiming,true); assert.equal((await loadConfig({...env,OIKSYS_BFF_HOME_TIMING:"1"})).homeTiming,true);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_HOME_TIMING:"0"})).homeTiming,false);
  await assert.rejects(()=>loadConfig({...env,NEXO_SLOT:"c"}),/Ranura/);
  for(const extra of [{NEXO_PG_PASSWORD_FILE:undefined},{NEXO_PG_HOST:"oiksys-db;drop"},{NEXO_PG_PORT:"0"},{NEXO_PG_DATABASE:"bff;x"},{NEXO_PG_USER:"Bff Admin"}])
    await assert.rejects(()=>loadConfig({...env,...extra}));
  await chmod(env.NEXO_PG_PASSWORD_FILE,0o644); await assert.rejects(()=>loadConfig(env),/privado/); await chmod(env.NEXO_PG_PASSWORD_FILE,0o600);
  assert.equal((await loadConfig({...env,NEXO_WEBS_DIR:"/srv/custom-webs"})).websDir,"/srv/custom-webs");
  for(const name of ["NEXO_PUBLIC_ORIGIN","NEXO_OAUTH_PUBLIC_ORIGIN","NEXO_OAUTH_ISSUER","NEXO_OAUTH_INTERNAL_ORIGIN","NEXO_OAUTH_CLIENT_ID","NEXO_OAUTH_RESOURCE","NEXO_OAUTH_SCOPE"])
    await assert.rejects(()=>loadConfig({...env,[name]:"https://elsewhere.invalid"}));
  await writeFile(env.NEXO_OWNER_IDS_FILE,JSON.stringify(["owner@example.invalid"])); await assert.rejects(()=>loadConfig(env));
});
test("external secrets reject symlink, shared inode and readable group modes",async t=>{
  const {env,dir}=await external(t), alias=join(dir,"alias");
  await symlink(env.NEXO_TOKEN_KEY_FILE,alias); await assert.rejects(()=>loadConfig({...env,NEXO_TOKEN_KEY_FILE:alias}));
  await rm(alias);await link(env.NEXO_TOKEN_KEY_FILE,alias);await assert.rejects(()=>loadConfig({...env,NEXO_OWNER_IDS_FILE:alias}),/inode/);
  await chmod(env.NEXO_TOKEN_KEY_FILE,0o640); await assert.rejects(()=>loadConfig(env),/privado/);
});
test("own login (#153): off without its secret; with it, a configurable issuer and its own secret",async t=>{
  const {env,dir}=await external(t), secret=join(dir,"oidc");
  assert.equal((await loadConfig(env)).oidc,null);
  await writeFile(secret,"synthetic-"+"o".repeat(48),{mode:0o600});
  const {client}=(await loadConfig({...env,NEXO_OIDC_CLIENT_SECRET_FILE:secret})).oidc;
  assert.equal(client.issuer,"https://id.oiksys.example/application/o/oiksys-app/");
  assert.equal(client.redirectUri,"https://oiksys.example/auth/oidc/callback");
  const other=(await loadConfig({...env,NEXO_OIDC_CLIENT_SECRET_FILE:secret,NEXO_OIDC_ISSUER:"https://login.oiksys.example/application/o/oiksys-app/",NEXO_OIDC_INTERNAL_ORIGIN:"http://192.0.2.60"})).oidc.client;
  assert.equal(other.issuer,"https://login.oiksys.example/application/o/oiksys-app/");assert.equal(other.internalOrigin,"http://192.0.2.60");
  await assert.rejects(()=>loadConfig({...env,NEXO_OIDC_CLIENT_SECRET_FILE:secret,NEXO_OIDC_ISSUER:"http://id.oiksys.example/application/o/oiksys-app/"}),/Issuer/);
  await assert.rejects(()=>loadConfig({...env,NEXO_OIDC_CLIENT_SECRET_FILE:env.NEXO_OAUTH_CLIENT_SECRET_FILE}),/inode/);
  await chmod(secret,0o640); await assert.rejects(()=>loadConfig({...env,NEXO_OIDC_CLIENT_SECRET_FILE:secret}),/privado/);
});
test("permissions (#255): with no file there is no service API; with it, private, valid and only with the identity of modules",async t=>{
  const dir=await tempDir(t,"nexo-permisos-"), file=join(dir,"servicios"), identity={isInternalRequest:()=>true};
  assert.equal(await loadPermisosConfig({},identity),null);
  await writeFile(file,JSON.stringify({mcp:{token_sha256:"a".repeat(64),apps:["*"]}}),{mode:0o600});
  const env={OIKSYS_PERMISOS_SERVICES_FILE:file};
  assert.deepEqual([...(await loadPermisosConfig(env,identity)).services.keys()],["mcp"]);
  await assert.rejects(()=>loadPermisosConfig(env,undefined),/identidad/);
  await chmod(file,0o644); await assert.rejects(()=>loadPermisosConfig(env,identity),/privado/); await chmod(file,0o600);
  await writeFile(file,JSON.stringify({mcp:{token_sha256:"corta",apps:["*"]}})); await assert.rejects(()=>loadPermisosConfig(env,identity));
});
test("removed applications leave no credentials in either internal API and never block active services", async t => {
  const file = join(await tempDir(t, "inactive-application-"), "services");
  const env = { OIKSYS_PERMISOS_SERVICES_FILE: file };
  const inactive = { cita: { token_sha256: "a".repeat(64), apps: ["cita"], client_registry: "read", directorio: "read" } };
  await writeFile(file, JSON.stringify(inactive), { mode: 0o600 });
  assert.equal(await loadPermisosConfig(env, undefined), null);
  assert.equal(await loadClientRegistryConfig(env, undefined), null);
  await writeFile(file, JSON.stringify({ ...inactive, mcp: { token_sha256: "b".repeat(64), apps: ["crm", "cita"] } }));
  const identity = { isInternalRequest: () => true };
  const { services } = await loadPermisosConfig(env, identity);
  assert.deepEqual([...services.keys()], ["mcp"]);
  assert.deepEqual(services.get("mcp").apps, ["crm"]);
  assert.deepEqual([...(await loadClientRegistryConfig(env, identity)).services.keys()], ["mcp"]);
  assert.equal(await loadPermisosConfig({ ...env, OIKSYS_IDENTITY_KEY_FILE: "unused" }, undefined), null);
});

test("section filters preserve opaque cursor and restrict dates, identity and granularity",()=>{
  const read=(section,query)=>sectionParams(section,new URLSearchParams(query));
  assert.deepEqual(read("studio","mine=1&cursor_pending=.opaque%3Asigned"),{mine:"1",cursor_pending:".opaque:signed"});
  assert.deepEqual(read("paid",""),{});
  assert.deepEqual(read("studio","project_ids="+OWNER+"&assignee_ids="+OWNER+"&kind=video"),{project_ids:OWNER,assignee_ids:OWNER,kind:"video"});
  assert.deepEqual(read("today",""),{});assert.throws(()=>read("today","mine=1"),{status:400});
  assert.throws(()=>read("paid","kind=video"),{status:400});assert.throws(()=>read("paid","cursor_pending=opaque"),{status:400});
  const report=`project_id=${OWNER}&from=2026-10-01&to=2026-10-20&compare_from=2026-09-01&compare_to=2026-09-20`;
  assert.equal(read("results",report+"&granularity=week").granularity,"week");
  for(const query of ["workspace=other","user_id="+OWNER,"view_as=admin","limit=200","mine=true","mine=0&mine=1","cursor=opaque","cursor_pending=","kind=other","project_ids="+OWNER+","+OWNER,"project_ids="+OWNER+"&project_id="+OWNER,"mine=1&assignee_ids="+OWNER,"from=2026-01-01&to=2026-07-01","project_id=","from=2026-02-30&to=2026-03-01","from=2026-10-01","from=2026-10-02&to=2026-10-01"])
    assert.throws(()=>read("studio",query),{status:400});
  for(const query of [report+"&granularity=month",report+"&mine=1",report.replace("2026-09-01","2026-09-30"),"project_id="+OWNER]) assert.throws(()=>read("results",query),{status:400});
});

test("Resultados accepts 180 inclusive days and rejects day 181 in either period",()=>{
  const read=query=>sectionParams("results",new URLSearchParams(query));
  const query={project_id:OWNER,from:"2026-01-01",to:"2026-06-29",compare_from:"2025-01-01",compare_to:"2025-06-29"};
  assert.deepEqual(read(query),query);
  assert.throws(()=>read({...query,to:"2026-06-30"}),{status:400});
  assert.throws(()=>read({...query,compare_to:"2025-06-30"}),{status:400});
});

for(const section of ["studio-orientation","studio-ai"])test(`${section} uses Studio filters without cursors or user-supplied authority`,()=>{
  const read=query=>sectionParams(section,new URLSearchParams(query));
  assert.deepEqual(read(`project_ids=${OWNER}&assignee_ids=${OWNER}&kind=design&from=2026-10-01&to=2026-10-24`),{project_ids:OWNER,assignee_ids:OWNER,kind:"design",from:"2026-10-01",to:"2026-10-24"});
  assert.deepEqual(read("mine=1&kind=video"),{mine:"1",kind:"video"});
  for(const query of ["cursor_pending=opaque","cursor_to_review=opaque","cursor_performance=opaque","kind=unknown","kind=all&kind=video","workspace=other",`user_id=${OWNER}`,"view_as=admin",`mine=1&assignee_ids=${OWNER}`,`project_ids=${OWNER}&project_id=${OWNER}`,"from=2026-01-01&to=2026-07-01"])
    assert.throws(()=>read(query),{status:400});
});

test("format approval flag defaults off and alone selects the additional scope",async t=>{
  const {env}=await external(t);
  assert.equal((await loadConfig(env)).formatApprovalsEnabled,false);
  assert.equal((await loadConfig({...env,NEXO_FORMAT_APPROVALS_ENABLED:"0"})).formatApprovalsEnabled,false);
  assert.equal((await loadConfig({...env,NEXO_FORMAT_APPROVALS_ENABLED:"1",NEXO_OAUTH_SCOPE:"nexo nexo.approve offline_access"})).formatApprovalsEnabled,true);
  await assert.rejects(()=>loadConfig({...env,NEXO_OAUTH_SCOPE:"nexo nexo.approve offline_access"}));
  await assert.rejects(()=>loadConfig({...env,NEXO_FORMAT_APPROVALS_ENABLED:"true"}));
});

test('the gate requires the own login and a private token different from the OIDC client', async t => {
  const { env, dir } = await external(t), oidc = join(dir, 'oidc'), token = join(dir, 'altas');
  await writeFile(oidc, 'o'.repeat(48), { mode: 0o600 });
  await writeFile(token, 't'.repeat(48), { mode: 0o600 });
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /sin login propio/);
  // The address of the login is the installation's: without it the BFF does not start.
  await assert.rejects(() => loadConfig({ ...env, NEXO_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /OIKSYS_BFF_IAM_ORIGIN/);
  env.OIKSYS_BFF_IAM_ORIGIN = 'http://192.0.2.59:8082';
  const config = await loadConfig({ ...env, NEXO_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token });
  assert.equal(config.puertaAltas.origin, 'http://192.0.2.59:8082');
  await assert.rejects(() => loadConfig({ ...env, NEXO_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: oidc }), /inode/);
  await chmod(token, 0o644);
  await assert.rejects(() => loadConfig({ ...env, NEXO_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /privado/);
});

test('catalogue: flag off by default and only admits 0 or 1', async t => {
  const {env}=await external(t);
  assert.equal((await loadConfig(env)).capacidades,false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_CAPACIDADES:'0'})).capacidades,false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_CAPACIDADES:'1'})).capacidades,true);
  await assert.rejects(() => loadConfig({...env,OIKSYS_BFF_CAPACIDADES:'true'}), /OIKSYS_BFF_CAPACIDADES/);
});

test('Plane autolink defaults off and accepts only explicit flag values', async t => {
  const { env } = await external(t);
  assert.equal((await loadConfig(env)).planeAutolink, false);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_PLANE_AUTOLINK: '0' })).planeAutolink, false);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_PLANE_AUTOLINK: '1' })).planeAutolink, true);
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_PLANE_AUTOLINK: 'true' }), /OIKSYS_BFF_PLANE_AUTOLINK/);
});

test('search and views are on unless 0 turns them off, and only accept 0 or 1', async t => {
  const {env}=await external(t);
  for (const [name, field] of [['OIKSYS_BFF_BUSCADOR','buscador'],['OIKSYS_BFF_VIEWS','views']]) {
    assert.equal((await loadConfig(env))[field],true,name);
    assert.equal((await loadConfig({...env,[name]:'1'}))[field],true,name);
    assert.equal((await loadConfig({...env,[name]:'0'}))[field],false,name);
    await assert.rejects(() => loadConfig({...env,[name]:'true'}), new RegExp(name));
  }
});

test('membership flag defaults off and accepts only shadow or authority modes', async t => {
  const { env } = await external(t);
  assert.equal((await loadConfig(env)).membershipMode, '0');
  for (const mode of ['0', 'sombra', '1']) assert.equal((await loadConfig({ ...env, OIKSYS_BFF_MIEMBRO_LOCAL: mode })).membershipMode, mode);
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_MIEMBRO_LOCAL: 'true' }), /OIKSYS_BFF_MIEMBRO_LOCAL/);
});


test('adopted enrollment resend flag defaults off and accepts only 0 or 1', async t => {
  const {env}=await external(t);
  assert.equal((await loadConfig(env)).altasResend, false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'0'})).altasResend, false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'1'})).altasResend, true);
  await assert.rejects(()=>loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'yes'}), /OIKSYS_BFF_ALTAS_RESEND/);
});

// The parallel entry of the new frame (#946): off unless the variable is exactly "1".
test("OIKSYS_BFF_NEW_FRAME: off by default, only 0 or 1", async t => {
  const { env } = await external(t);
  assert.equal((await loadConfig(env)).newFrame, false);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_NEW_FRAME: "0" })).newFrame, false);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_NEW_FRAME: "1" })).newFrame, true);
  for (const value of ["", "true", "false", "2", " 1", "01", "yes"]) await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_NEW_FRAME: value }), /OIKSYS_BFF_NEW_FRAME/, JSON.stringify(value));
});

test('person cache TTL defaults off and requires a non-negative safe integer', async t => {
  const { env } = await external(t);
  assert.equal((await loadConfig(env)).personCacheTtl, 0);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: '1000' })).personCacheTtl, 1000);
  assert.deepEqual((await loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: '0,1000,0,0' })).personCacheTtl, { '/api/sections/notices': 0, '/api/sections/notifications': 1000, '/api/sections/inbox': 0, '/api/sections/plan': 0 });
  for (const ttl of ['', '-1', '1.5', '01', '1e3', '9007199254740992', '1,2', '0,1,-1,0'])
    await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: ttl }), /OIKSYS_BFF_PERSON_CACHE_TTL_MS/);
});
