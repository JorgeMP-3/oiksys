import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
const OWNER="00000000-0000-4000-8000-000000000001", PROJECT="00000000-0000-4000-8000-000000000004";
const matrix=JSON.parse(await readFile(new URL("../content/roles.json",import.meta.url)));
async function fixture(t) {
  const dir=await tempDir(t, "cx6-sections-"); const identities=new Map();let sectionBody;
  const config={dist:dir,websDir:join(dir,"uploads"),key:randomBytes(32),secret:"synthetic-secret-for-sections-test-only",ownerIds:[OWNER],matrix,workspace:"demo"};
  const options={db:await testDb(t),fetchImpl:async (url,options)=>{
    const identity=identities.get(options.headers.authorization.slice(7));
    if (!url.startsWith(INTERNAL_ORIGIN+"/nexo/me?")) return Response.json(sectionBody);
    return identity ? Response.json({schema_version:"nexo-me.v1",user:{id:identity.id},workspace:{slug:"demo",role:identity.role},projects:identity.projects.map(id=>({id}))}) : Response.json({error:"invalid_token"},{status:401});
  }};
  const server = createBffServer(config, options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  function login(id=OWNER,role=15,projects=[]) {
    const access_token=randomBytes(16).toString("hex");identities.set(access_token,{id,role,projects});
    return server.sessionStore.create({access_token,refresh_token:"synthetic-refresh",expires_at:Date.now()+3600_000,user:{id}});
  }
  function request(path, { session, method = "GET", host = "oiksys.example" } = {}) {
    return new Promise((resolve, reject) => {
      const headers = session ? { host, cookie: "__Host-nexo=" + session.cookie } : { host };
      const req = httpRequest({ host: "127.0.0.1", port: server.address().port, path, method, headers }, res => {
        const chunks = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("end", () => {
          const bytes = Buffer.concat(chunks);
          const body = res.headers["content-type"]?.startsWith("application/json") ? JSON.parse(bytes) : null;
          resolve({ status: res.statusCode, headers: res.headers, bytes, body });
        });
      });
      req.on("error", reject);
      req.end();
    });
  }
  return {setSectionBody(value){ sectionBody=value; },login,request,dir};
}

test("the example keeps its shared preview addresses outside the portal session", async t => {
  const { startExample } = await import("../deploy/example/server.mjs");
  const demo = await startExample({ port: 0, signIn: true });
  t.after(() => demo.close());
  const r = await fetch(demo.address + "/__vista/demo/v1/", { redirect: "manual" });
  assert.equal(r.status, 410);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.match(await r.text(), /^Esta vista previa se ha retirado/);
});

test("retired previews serve only a notice, even with a session and old files under the portal root", async t => {
  const f = await fixture(t), owner = await f.login(), guest = await f.login(PROJECT, 5);
  const dir = join(f.dir, "uploads", "demo", "v1"), file = join(dir, "index.html");
  await mkdir(dir, { recursive: true });
  await writeFile(file, "previous version");
  for (const session of [undefined, owner, guest]) {
    for (const method of ["GET", "HEAD", "POST"]) {
      const r = await f.request("/demo/v1/", { session, method, host: "VISTA.oiksys.example:443" });
      assert.equal(r.status, 410);
      assert.equal(r.headers["cache-control"], "no-store");
      assert.match(r.headers["content-type"], /^text\/plain/);
      assert.equal(r.headers["set-cookie"], undefined);
      assert.equal(r.headers.location, undefined);
      if (method === "HEAD") assert.equal(r.bytes.length, 0);
      else assert.match(r.bytes.toString(), /^Esta vista previa se ha retirado/);
    }
    for (const path of ["/api/webs", "/api/webs/demo/versions", "/api/webs/admin"]) {
      const r = await f.request(path, { session });
      assert.deepEqual([r.status, r.body], [410, { error: { code: "webs_retired" } }]);
    }
  }
  assert.equal((await f.request("/uploads/demo/v1/index.html", { session: owner })).status, 404);
  assert.equal(await readFile(file, "utf8"), "previous version");
});

// Section responses are supplied by Plane; these fixtures pin what the BFF relays,
// rather than proving that a deployed Plane emits the same shapes.
const work = { name: "Work", key: "DEMO-1", href: "/demo/work/" };
const project = { name: "Client", identifier: "CLI" };
const counter = { count: 2, more: false };
const row = { work_item: work, project, client: { name: "Client" }, ad: { name: "Ad" }, creative: { name: "Creative" }, name: "Work", href: "/demo/work/", date: "2026-11-01", due_date: "2026-11-01", phase: "producing", kind: "design", what: "proposal", assignees: [{ display_name: "Person" }], reviewers: [{ display_name: "Person" }], value: 1, formats: ["story"], verdict: { state: "vigilar" }, metrics: { spend: "10", impressions: 2, ctr: "2", leads: 1, cpl: "10" }, period: { from: "2026-11-01", to: "2026-11-02" }, currency: "EUR", delivery: { href: "/demo/work/" }, state: "vencida", valid_until: "2026-11-01", active_ads: 1, ads: [{ name: "Ad", href: "/demo/ad/" }] };
const segment = { unit: "lead", status: "complete", table: { total: { total: { current: 2, previous: 1 } }, rows: [{ brand: "Brand", vehicle: "catalogue", channels: { total: { current: 2, previous: 1 } }, meta: { current: 2, previous: 1 } }] }, models: { rows: [{ brand: "Brand", model: "Model", vehicle: "catalogue", channels: { total: { current: 2, previous: 1 } } }] }, series: { granularity: "week", current: [], previous: [] } };
const sections = {
  notices: { schema_version: "nexo-avisos.v1", workspace_slug: "demo", inbox: counter, to_review: counter, ready_to_publish: counter, alerts: counter, offer_alerts: counter },
  notifications: { schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/", unread: { total: 2, mentions: 1 }, items: [{ kind: "state", value: "Done", actor: { display_name: "Person" }, work_item: work, project, created_at: "2026-11-01T09:00:00Z", read: false }] },
  inbox: { schema_version: "nexo-recepcion.v1", total: 1, next_cursor: { items: "next" }, items: [{ channel: "email", received_at: "2026-11-01T09:00:00Z", last_message_at: "2026-11-01T09:00:00Z", title: "Subject", summary: "Summary", sender: "Person", forwarded: false, unassigned: false, project, href: "/demo/inbox/" }] },
  plan: { schema_version: "nexo-plan.v1", workspace_slug: "demo", state: "available", areas: ["hoy", "ofertas", "recepcion"], items: [{ rank: 1, title: "Work", reason: "Due", href: "/demo/work/", urgent: true, scope: "personal", date: "2026-11-01", source: { section: "hoy" } }], sources: { hoy: { state: "available" } }, more: false },
  paid: { schema_version: "nexo-paid.v1", ready_to_publish: [row], stats: [row], alerts: [row], offer_alerts: [row], next_cursor: { ready_to_publish: null, stats: null, alerts: null, offer_alerts: "next" } },
};
const sectionKeys = {
  notices: "schema_version workspace_slug inbox to_review ready_to_publish alerts offer_alerts",
  notifications: "schema_version workspace_slug href unread items", inbox: "schema_version total next_cursor items",
  plan: "schema_version workspace_slug state areas items sources more",
  paid: "schema_version ready_to_publish stats alerts offer_alerts next_cursor",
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
    const path = `/api/sections/${section}`;
    f.setSectionBody(body);
    const anonymous = await f.request(path); assert.equal(anonymous.status, 401, path);
    const guestResponse = await f.request(path, { session: guest });
    assert.deepEqual(anonymous.body, { error: "authentication_required" });
    assert.deepEqual(guestResponse.body, { error: "forbidden" });
    assert.equal(guestResponse.status, 403, path);
    const response = await f.request(path, { session: owner });
    assert.equal(response.status, 200, path);
    assert.deepEqual(Object.keys(response.body).sort(), sectionKeys[section].split(" ").sort(), path);
    shape(response.body, body, path);
  }
});
