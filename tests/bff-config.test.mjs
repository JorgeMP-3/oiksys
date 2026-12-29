import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { cp, readFile, writeFile, chmod, symlink, link, rm, glob } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { loadConfig, loadPermissionsConfig, loadClientRegistryConfig } from "../src/config.mjs";
import { sectionParams } from "../src/sections.mjs";
import { currentSettings, RENAMED } from "../src/settings.mjs";
import { tempDir } from "../test-support/tmp.mjs";
const OWNER="00000000-0000-4000-8000-000000000001";
async function external(t) {
  const dir=await tempDir(t, "nexo-config-");
  const env={OIKSYS_TOKEN_KEY_FILE:join(dir,"key"),OIKSYS_OAUTH_CLIENT_SECRET_FILE:join(dir,"secret"),OIKSYS_OWNER_IDS_FILE:join(dir,"owners"),OIKSYS_PG_PASSWORD_FILE:join(dir,"pg")};
  await Promise.all([[env.OIKSYS_TOKEN_KEY_FILE,Buffer.alloc(32,7)],[env.OIKSYS_OAUTH_CLIENT_SECRET_FILE,"synthetic-"+"s".repeat(40)],[env.OIKSYS_OWNER_IDS_FILE,JSON.stringify([OWNER])],[env.OIKSYS_PG_PASSWORD_FILE,"synthetic-pg-password\n"]].map(([p,value])=>writeFile(p,value,{mode:0o600})));
  return {env,dir};
}
test("fixed internal origins and private external owner UUIDs at boot",async t=>{
  const {env}=await external(t), config=await loadConfig(env); assert.deepEqual(config.ownerIds,[OWNER]); assert.equal(config.port,8080); assert.equal(config.websDir,"/srv/nexo/webs");
  assert.equal(config.identity, undefined);
  // The Postgres of OikSys: the values of oiksys-db by default and the password only from its private file.
  assert.deepEqual(config.database,{host:"oiksys-db",port:5432,database:"bff",user:"bff",password:"synthetic-pg-password"});
  assert.equal(config.slot,null);assert.equal((await loadConfig({...env,OIKSYS_SLOT:"b",OIKSYS_VERSION:"r1"})).slot,"b");
  // Inicio's hourly timing line (C1b): on unless the variable says 0.
  assert.equal(config.homeTiming,true); assert.equal((await loadConfig({...env,OIKSYS_BFF_HOME_TIMING:"1"})).homeTiming,true);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_HOME_TIMING:"0"})).homeTiming,false);
  await assert.rejects(()=>loadConfig({...env,OIKSYS_SLOT:"c"}),/OIKSYS_SLOT/);
  for(const extra of [{OIKSYS_PG_PASSWORD_FILE:undefined},{OIKSYS_PG_HOST:"oiksys-db;drop"},{OIKSYS_PG_PORT:"0"},{OIKSYS_PG_DATABASE:"bff;x"},{OIKSYS_PG_USER:"Bff Admin"}])
    await assert.rejects(()=>loadConfig({...env,...extra}));
  await chmod(env.OIKSYS_PG_PASSWORD_FILE,0o644); await assert.rejects(()=>loadConfig(env),/only its owner/); await chmod(env.OIKSYS_PG_PASSWORD_FILE,0o600);
  assert.equal((await loadConfig({...env,OIKSYS_WEBS_DIR:"/srv/custom-webs"})).websDir,"/srv/custom-webs");
  for(const name of ["OIKSYS_PUBLIC_ORIGIN","OIKSYS_OAUTH_PUBLIC_ORIGIN","OIKSYS_OAUTH_ISSUER","OIKSYS_OAUTH_INTERNAL_ORIGIN","OIKSYS_OAUTH_CLIENT_ID","OIKSYS_OAUTH_RESOURCE","OIKSYS_OAUTH_SCOPE"])
    await assert.rejects(()=>loadConfig({...env,[name]:"https://elsewhere.invalid"}));
  await writeFile(env.OIKSYS_OWNER_IDS_FILE,JSON.stringify(["owner@example.invalid"])); await assert.rejects(()=>loadConfig(env));
});
test("the names of before, NEXO_…, give the same portal for one version, and the log says so once",async t=>{
  const {env}=await external(t), logged=t.mock.method(console,"warn",()=>{});
  const now={...env,OIKSYS_PORT:"9000",OIKSYS_SLOT:"b",OIKSYS_PG_HOST:"db.example"};
  const before=Object.fromEntries(Object.entries(now).map(([name,value])=>[name.replace("OIKSYS_","NEXO_"),value]));
  // The gate of delegation is a function: everything else is compared.
  const values=async source=>({...await loadConfig(source),delegationProxyKey:null});
  assert.deepEqual(await values(before),await values(now));
  assert.equal(logged.mock.callCount(),1);
  const line=logged.mock.calls[0].arguments.join(" ");
  for(const name of Object.keys(before)) assert.ok(line.includes(name),name);
  for(const value of Object.values(before)) assert.ok(!line.includes(value),"a value reached the log");
  assert.ok(before.NEXO_PORT,"the environment itself does not change");
});
test("with both names, the new one counts, also to close something",async t=>{
  const lines=[], env={NEXO_OIDC_ENTRADA:"1",OIKSYS_OIDC_ENTRADA:"0",NEXO_SLOT:"a",NEXO_ISSUES_EMAIL_DOMAINS:"example.invalid"};
  // A name that was never of the portal is left as it is.
  assert.deepEqual(currentSettings(env,line=>lines.push(line)),{OIKSYS_OIDC_ENTRADA:"0",OIKSYS_SLOT:"a",NEXO_ISSUES_EMAIL_DOMAINS:"example.invalid"});
  assert.match(lines[0],/rename NEXO_SLOT:.*remove NEXO_OIDC_ENTRADA: ignored/); assert.ok(!lines[0].includes("ISSUES"));
  const current={OIKSYS_SLOT:"a"}; assert.equal(currentSettings(current,line=>lines.push(line)),current); assert.equal(lines.length,1);
});
test("every renamed setting is read under its new name, and nothing else in the portal reads an old one",async()=>{
  let source="";
  for await(const file of glob("src/**/*.mjs",{cwd:join(import.meta.dirname,"..")}))
    if(file!=="src/settings.mjs") source+=await readFile(join(import.meta.dirname,"..",file),"utf8");
  assert.deepEqual(RENAMED.filter(name=>!new RegExp(`\\bOIKSYS_${name}\\b`).test(source)),[]);
  assert.doesNotMatch(source,/\bNEXO_[A-Z]/);
});
test("external secrets reject symlink, shared inode and readable group modes",async t=>{
  const {env,dir}=await external(t), alias=join(dir,"alias");
  await symlink(env.OIKSYS_TOKEN_KEY_FILE,alias); await assert.rejects(()=>loadConfig({...env,OIKSYS_TOKEN_KEY_FILE:alias}));
  await rm(alias);await link(env.OIKSYS_TOKEN_KEY_FILE,alias);await assert.rejects(()=>loadConfig({...env,OIKSYS_OWNER_IDS_FILE:alias}),/different file/);
  await chmod(env.OIKSYS_TOKEN_KEY_FILE,0o640); await assert.rejects(()=>loadConfig(env),/only its owner/);
});
test("own login: off without its secret; with it, a configurable issuer and its own secret",async t=>{
  const {env,dir}=await external(t), secret=join(dir,"oidc");
  assert.equal((await loadConfig(env)).oidc,null);
  await writeFile(secret,"synthetic-"+"o".repeat(48),{mode:0o600});
  const {client}=(await loadConfig({...env,OIKSYS_OIDC_CLIENT_SECRET_FILE:secret})).oidc;
  assert.equal(client.issuer,"https://id.oiksys.example/application/o/oiksys-app/");
  assert.equal(client.redirectUri,"https://oiksys.example/auth/oidc/callback");
  const other=(await loadConfig({...env,OIKSYS_OIDC_CLIENT_SECRET_FILE:secret,OIKSYS_OIDC_ISSUER:"https://login.oiksys.example/application/o/oiksys-app/",OIKSYS_OIDC_INTERNAL_ORIGIN:"http://192.0.2.60"})).oidc.client;
  assert.equal(other.issuer,"https://login.oiksys.example/application/o/oiksys-app/");assert.equal(other.internalOrigin,"http://192.0.2.60");
  await assert.rejects(()=>loadConfig({...env,OIKSYS_OIDC_CLIENT_SECRET_FILE:secret,OIKSYS_OIDC_ISSUER:"http://id.oiksys.example/application/o/oiksys-app/"}),/Invalid OIDC issuer/);
  await assert.rejects(()=>loadConfig({...env,OIKSYS_OIDC_CLIENT_SECRET_FILE:env.OIKSYS_OAUTH_CLIENT_SECRET_FILE}),/different file/);
  await chmod(secret,0o640); await assert.rejects(()=>loadConfig({...env,OIKSYS_OIDC_CLIENT_SECRET_FILE:secret}),/only its owner/);
});
test("permissions: with no file there is no service API; with it, private, valid and only with the identity of modules",async t=>{
  const dir=await tempDir(t,"nexo-permisos-"), file=join(dir,"servicios"), identity={isInternalRequest:()=>true};
  assert.equal(await loadPermissionsConfig({},identity),null);
  await writeFile(file,JSON.stringify({mcp:{token_sha256:"a".repeat(64),apps:["*"]}}),{mode:0o600});
  const env={OIKSYS_PERMISOS_SERVICES_FILE:file};
  assert.deepEqual([...(await loadPermissionsConfig(env,identity)).services.keys()],["mcp"]);
  await assert.rejects(()=>loadPermissionsConfig(env,undefined),/identity of the modules/);
  await chmod(file,0o644); await assert.rejects(()=>loadPermissionsConfig(env,identity),/only its owner/); await chmod(file,0o600);
  await writeFile(file,JSON.stringify({mcp:{token_sha256:"corta",apps:["*"]}})); await assert.rejects(()=>loadPermissionsConfig(env,identity));
});
test("removed applications leave no credentials in either internal API and never block active services", async t => {
  const file = join(await tempDir(t, "inactive-application-"), "services");
  const env = { OIKSYS_PERMISOS_SERVICES_FILE: file };
  const inactive = { cita: { token_sha256: "a".repeat(64), apps: ["cita"], client_registry: "read", directorio: "read" } };
  await writeFile(file, JSON.stringify(inactive), { mode: 0o600 });
  assert.equal(await loadPermissionsConfig(env, undefined), null);
  assert.equal(await loadClientRegistryConfig(env, undefined), null);
  await writeFile(file, JSON.stringify({ ...inactive, mcp: { token_sha256: "b".repeat(64), apps: ["crm", "cita"] } }));
  const identity = { isInternalRequest: () => true };
  const { services } = await loadPermissionsConfig(env, identity);
  assert.deepEqual([...services.keys()], ["mcp"]);
  assert.deepEqual(services.get("mcp").apps, ["crm"]);
  assert.deepEqual([...(await loadClientRegistryConfig(env, identity)).services.keys()], ["mcp"]);
  await assert.rejects(loadPermissionsConfig({ ...env, OIKSYS_IDENTITY_KEY_FILE: "unused" }, undefined), /identity of the modules/);
});

test("a folder without its policy still identifies a retired credential, and startup names unclaimed services", async t => {
  const { dir, env } = await external(t);
  const site = join(dir, "site");
  await cp("deploy/example", site, { recursive: true });
  await put(site, "cita", manifest);
  const key = join(dir, "signer"), services = join(dir, "services");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  await writeFile(key, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  const service = (hex, apps = ["*"]) => ({ token_sha256: hex.repeat(64), apps, client_registry: "read" });
  await writeFile(services, JSON.stringify({
    cita: service("a"), reader: service("b", ["clientes"]), mcp: service("c"),
    visits: service("d"), old: service("e", ["old"]),
  }), { mode: 0o600 });
  const start = () => promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
    import { loadConfig } from "./src/config.mjs";
    const { permissions, clientRegistry } = await loadConfig();
    console.log(JSON.stringify([[...permissions.services.keys()], [...clientRegistry.services.keys()]]));
  `], { env: { ...env, OIKSYS_INSTALLATION_DIR: site, OIKSYS_PERMISOS_SERVICES_FILE: services,
    OIKSYS_IDENTITY_KEY_FILE: key, OIKSYS_IDENTITY_KID: "test",
    OIKSYS_IDENTITY_PEERS: JSON.stringify({ proxy: ["127.0.0.1"], visits: ["127.0.0.2"] }) } });
  const { stdout, stderr } = await start();
  assert.deepEqual(JSON.parse(stdout), [["reader", "mcp"], ["reader", "mcp"]]);
  for (const name of ["cita", "visits", "old"]) assert.ok(stderr.includes("Dropping service credential " + name), stderr);
  assert.match(stderr, /Service credentials without an installed application: reader\n/);
  assert.doesNotMatch(stderr, /[a-f0-9]{64}/);
  await rm(join(site, "modules/cita"), { recursive: true });
  const removed = await start();
  assert.deepEqual(JSON.parse(removed.stdout), [["cita", "reader", "mcp"], ["cita", "reader", "mcp"]]);
  assert.match(removed.stderr, /Service credentials without an installed application: cita, reader\n/);
});

test("after the last application is removed each independent service can still start", async t => {
  const { env, dir } = await external(t);
  const file = async (name, value) => {
    const path = join(dir, name);
    await writeFile(path, value, { mode: 0o600 });
    return path;
  };
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const settings = { ...env, OIKSYS_IDENTITY_KID: "test",
    OIKSYS_IDENTITY_KEY_FILE: await file("signer", privateKey.export({ type: "pkcs8", format: "pem" })),
    OIKSYS_IDENTITY_PEERS: JSON.stringify({ proxy: ["127.0.0.1"], cita: ["127.0.0.2"], visits: ["127.0.0.3"] }),
    OIKSYS_IDENTITY_MODULES: JSON.stringify({ cita: ["team"] }) };
  const services = await file("services", JSON.stringify({
    cita: { apps: ["cita", "crm"], token_sha256: "a".repeat(64), client_registry: "read" },
    visits: { apps: ["*"], token_sha256: "c".repeat(64), client_registry: "read" },
    mcp: { apps: ["cita", "crm"], token_sha256: "b".repeat(64), client_registry: "read" },
  }));
  await t.test("permissions and client registry keep only the surviving service and applications", async () => {
    const config = await loadConfig({ ...settings, OIKSYS_PERMISOS_SERVICES_FILE: services });
    assert.deepEqual([...config.permissions.services.keys()], ["mcp"]);
    assert.deepEqual(config.permissions.services.get("mcp").apps, ["crm"]);
    assert.deepEqual([...config.clientRegistry.services.keys()], ["mcp"]);
    const peer = ip => ({ socket: { remoteAddress: ip } });
    assert.equal(await config.identity.isInternalRequest(peer("127.0.0.1"), "proxy"), true);
    assert.equal(await config.identity.isInternalRequest(peer("127.0.0.2"), "proxy"), false);
    assert.equal(await config.identity.isInternalRequest(peer("127.0.0.2"), "cita"), false);
    await assert.rejects(loadConfig({ ...settings, OIKSYS_PERMISOS_SERVICES_FILE: services, OIKSYS_IDENTITY_PEERS: "{}" }));
    await assert.rejects(loadConfig({ ...settings, OIKSYS_PERMISOS_SERVICES_FILE: services, OIKSYS_IDENTITY_KEY_FILE: undefined }));
  });
  await t.test("events", async () => {
    const secrets = await file("events", JSON.stringify({ schema: "oiksys.eventos.secretos.v1",
      suscripciones: { "bff-inicio-crm": ["whsec_" + randomBytes(32).toString("base64")] } }));
    assert.ok((await loadConfig({ ...settings, OIKSYS_BFF_EVENTOS: "1", OIKSYS_BFF_EVENTOS_SECRETOS_FILE: secrets })).events);
    const outbox = await loadConfig({ ...settings, OIKSYS_BFF_EVENTOS_SALIDA: "1" });
    assert.ok(outbox.eventsOutbox);
    assert.deepEqual(outbox.identity.signer.modules, []);
  });
  await t.test("WhatsApp binding", async () => {
    assert.ok((await loadConfig({ ...settings, OIKSYS_BFF_WHATSAPP_BINDING: "1",
      OIKSYS_BFF_WHATSAPP_KEY_FILE: await file("binding", randomBytes(32)) })).whatsappBinding);
  });
  await t.test("MCP connect signs no module passes", async () => {
    const { identity } = await loadConfig({ ...settings, OIKSYS_MCP_CONNECT: "1" });
    assert.deepEqual(identity.signer.modules, []);
    assert.ok(identity.signer.mcpConnect({ userId: OWNER, agentsGeneration: randomUUID(), request: randomBytes(32).toString("base64url") }));
    for (const audience of ["cita", "crm"]) {
      assert.equal(identity.signer.allowsMember(audience, "team"), false);
      assert.throws(() => identity.signer.issue({ audience, startedAt: Date.now(), authorization_version: "a".repeat(64),
        user: { id: OWNER, member_type: "team", email: null, email_verified: false, language: "es" } }), /invalid_identity/);
    }
  });
  await t.test("a full tool keeps only its configured audience", async () => {
    const tool = "00000000-0000-4000-8000-000000000022";
    const { identity } = await loadConfig({ ...settings,
      OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: dir, OIKSYS_BFF_HERRAMIENTAS_B2: "1",
      OIKSYS_IDENTITY_B2_PEERS: JSON.stringify({ [tool]: ["127.0.0.4"] }) });
    assert.deepEqual(identity.signer.modules, ["herramienta:" + tool]);
    assert.equal(identity.signer.allowsMember("cita", "team"), false);
  });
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

test("format approval flag defaults off and alone selects the additional scope",async t=>{
  const {env}=await external(t);
  assert.equal((await loadConfig(env)).formatApprovalsEnabled,false);
  assert.equal((await loadConfig({...env,OIKSYS_FORMAT_APPROVALS_ENABLED:"0"})).formatApprovalsEnabled,false);
  assert.equal((await loadConfig({...env,OIKSYS_FORMAT_APPROVALS_ENABLED:"1",OIKSYS_OAUTH_SCOPE:"nexo nexo.approve offline_access"})).formatApprovalsEnabled,true);
  await assert.rejects(()=>loadConfig({...env,OIKSYS_OAUTH_SCOPE:"nexo nexo.approve offline_access"}));
  await assert.rejects(()=>loadConfig({...env,OIKSYS_FORMAT_APPROVALS_ENABLED:"true"}));
});

test('the gate requires the own login and a private token different from the OIDC client', async t => {
  const { env, dir } = await external(t), oidc = join(dir, 'oidc'), token = join(dir, 'altas');
  await writeFile(oidc, 'o'.repeat(48), { mode: 0o600 });
  await writeFile(token, 't'.repeat(48), { mode: 0o600 });
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /needs the own login/);
  // The address of the login is the installation's: without it the BFF does not start.
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /OIKSYS_BFF_IAM_ORIGIN/);
  env.OIKSYS_BFF_IAM_ORIGIN = 'http://192.0.2.59:8082';
  const config = await loadConfig({ ...env, OIKSYS_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token });
  assert.equal(config.accountsGateway.origin, 'http://192.0.2.59:8082');
  // The gateway of a company refuses a field that it does not know: it gets the name of who invites only if it says so.
  assert.equal(config.accountsGateway.namesInviter, false);
  const own = { ...env, OIKSYS_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token };
  assert.equal((await loadConfig({ ...own, OIKSYS_BFF_IAM_INVITER: '1' })).accountsGateway.namesInviter, true);
  await assert.rejects(() => loadConfig({ ...own, OIKSYS_BFF_IAM_INVITER: 'yes' }), /OIKSYS_BFF_IAM_INVITER/);
  // The same with the name of the company, when somebody changes it.
  assert.equal(config.accountsGateway.namesCompany, false);
  assert.equal((await loadConfig({ ...own, OIKSYS_BFF_IAM_COMPANY: '1' })).accountsGateway.namesCompany, true);
  await assert.rejects(() => loadConfig({ ...own, OIKSYS_BFF_IAM_COMPANY: 'yes' }), /OIKSYS_BFF_IAM_COMPANY/);
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: oidc }), /different file/);
  await chmod(token, 0o644);
  await assert.rejects(() => loadConfig({ ...env, OIKSYS_OIDC_CLIENT_SECRET_FILE: oidc, OIKSYS_BFF_IAM_TOKEN_FILE: token }), /only its owner/);
});

test('catalogue: flag off by default and only admits 0 or 1', async t => {
  const {env}=await external(t);
  assert.equal((await loadConfig(env)).capabilities,false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_CAPACIDADES:'0'})).capabilities,false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_CAPACIDADES:'1'})).capabilities,true);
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
  for (const [name, field] of [['OIKSYS_BFF_BUSCADOR','search'],['OIKSYS_BFF_VIEWS','views']]) {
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
  assert.equal((await loadConfig(env)).adoptedResend, false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'0'})).adoptedResend, false);
  assert.equal((await loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'1'})).adoptedResend, true);
  await assert.rejects(()=>loadConfig({...env,OIKSYS_BFF_ALTAS_RESEND:'yes'}), /OIKSYS_BFF_ALTAS_RESEND/);
});

test("an installation that still sets the two settings of the interface starts: they are not read any more", async t => {
  const { env } = await external(t);
  const config = await loadConfig({ ...env, OIKSYS_BFF_NEW_FRAME: "1", OIKSYS_BFF_FRAME_DEFAULT: "1" });
  for (const name of ["newFrame", "frameDefault"]) assert.equal(name in config, false, name);
});

test('person cache TTL defaults off and requires a non-negative safe integer', async t => {
  const { env } = await external(t);
  assert.equal((await loadConfig(env)).personCacheTtl, 0);
  assert.equal((await loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: '1000' })).personCacheTtl, 1000);
  assert.deepEqual((await loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: '0,1000,0,0' })).personCacheTtl, { '/api/sections/notices': 0, '/api/sections/notifications': 1000, '/api/sections/inbox': 0, '/api/sections/plan': 0 });
  for (const ttl of ['', '-1', '1.5', '01', '1e3', '9007199254740992', '1,2', '0,1,-1,0'])
    await assert.rejects(() => loadConfig({ ...env, OIKSYS_BFF_PERSON_CACHE_TTL_MS: ttl }), /OIKSYS_BFF_PERSON_CACHE_TTL_MS/);
});
