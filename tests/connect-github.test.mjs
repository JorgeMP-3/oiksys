// Connecting GitHub from Administración, with a real portal, a real collector and the stand-in's pages. What cannot happen:
// that somebody who is not an owner connects or disconnects, that an address counts twice or in another session, that the code
// or the key comes out in an answer, an address, a log or the record, and that a failed step takes away what there was.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { serve } from "../deploy/herramientas/collector.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { CSP } from "../src/serve.mjs";
import { build } from "../test-support/build.mjs";
import { gitHost, ORGANISATION } from "../test-support/git-host.mjs";
import { createApp, installApp } from "../test-support/press-git-pages.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, GUEST, OWNER, bff } from "../test-support/tools.mjs";

const KEY = "synthetic-key-of-the-server", API = "/api/admin/handed-in/connection", ADMIN = "00000000-0000-4000-8000-000000000008", HOUR = 3600_000;
const PAGES = "https://git.example", PAGE = "/equipo/?ver=ajustes&abre=github&github=";
const built = await tempDir({ after }, "connect-github-dist-");
before(() => build(join(built, "dist")));

async function start(t) {
  const root = await tempDir(t, "connect-github-"), clock = { ahead: 0 }, now = () => Date.now() + clock.ahead, app = join(root, "app"), toolsRoot = join(root, "tools"), incoming = join(toolsRoot, ".handed-in"), socket = join(root, "collector.sock");
  await mkdir(join(root, "host")); await mkdir(toolsRoot); await mkdir(app, { mode: 0o700 });
  const host = await gitHost({ dir: join(root, "host"), readers: [KEY], members: ["synthetic-member"], now });
  t.after(() => host.close());
  const program = await serve({ dir: incoming, address: host.address, key: KEY, app, socket });
  t.after(() => program.close());
  // Everything that goes through the socket, to look for what should not be in it, and a way to cut it.
  const passed = [], cut = { next: null, after: null };
  const ask = (path, body = {}) => new Promise((done, fail) => {
    if (cut.next === path) { cut.next = null; return fail(new Error("socket hang up")); }
    request({ socketPath: socket, path, method: "POST" }, async (res) => {
      let text = ""; for await (const part of res.setEncoding("utf8")) text += part;
      passed.push(text); const value = JSON.parse(text);
      // It was done, and its answer does not arrive.
      if (cut.after === path) { cut.after = null; return fail(new Error("socket hang up")); }
      if (res.statusCode === 200) done(value); else fail(new Error(value.error));
    }).on("error", fail).end(JSON.stringify(body));
  });
  const collector = { pages: PAGES, look: () => ask("/look"), publish: async () => { throw new Error("unused"); }, connection: () => ask("/connection"), connect: (value) => ask("/connect", value), finish: () => ask("/finish"), disconnect: (value) => ask("/disconnect", value) };
  const env = await bff(t, { dist: join(built, "dist"), members: { [ADMIN]: 15 }, names: { [OWNER]: "Olga Ejemplo" }, collector, toolsRoot, now });
  await env.server.roleStore.seen({ id: ADMIN, display_name: "Persona", is_guest: false });
  await env.server.db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [ADMIN, OWNER]);
  const answers = [];
  const as = async (id) => {
    const cookie = await env.signIn(id), { csrf_token: csrf } = await (await env.request("/auth/session", cookie)).json();
    const said = async (r) => { const text = await r.text(); answers.push(text, JSON.stringify([...r.headers])); return { status: r.status, body: text.startsWith("{") ? JSON.parse(text) : text, headers: r.headers, to: r.headers.get("location") }; };
    return { cookie, get: async (path, headers = {}) => said(await env.request(path, cookie, { headers, redirect: "manual" })),
      post: async (path, body = {}, headers = {}) => said(await env.request(path, cookie, { method: "POST", headers: { origin: PUBLIC_ORIGIN, "content-type": "application/json", "x-csrf-token": csrf, ...headers }, body: JSON.stringify(body) })) };
  };
  // What the page and the person do until GitHub sends them back.
  const press = async (who, { organisation = ORGANISATION, ...options } = {}) => {
    const { status, body } = await who.post(API + "/begin", { organisation });
    assert.equal(status, 200, JSON.stringify(body));
    const action = new URL(body.action), manifest = JSON.parse(body.manifest);
    assert.equal(action.origin + action.pathname, `${PAGES}/organizations/${organisation}/settings/apps/new`);
    const { back, code, slug } = await createApp(host, { manifest, state: action.searchParams.get("state"), ...options });
    assert.equal(back.origin, PUBLIC_ORIGIN);
    return { path: back.pathname + back.search, state: back.searchParams.get("state"), code, slug, manifest };
  };
  return { host, env, as, press, clock, cut, passed, answers, app, incoming, look: async (who) => (await who.post("/api/admin/handed-in/look")).body.state };
}

test("an owner connects it and takes it away, and nothing private is anywhere", { timeout: 60_000 }, async (t) => {
  const { host, env, as, press, passed, answers, app, incoming, look } = await start(t), olga = await as(OWNER), logged = [];
  for (const name of ["log", "error", "warn"]) t.mock.method(console, name, (...args) => { logged.push(args.map(String).join(" ")); });
  host.create("gasto");
  await look(olga);
  const before = (await olga.get(API)).body;
  assert.deepEqual({ ...before, looked: null }, { schema_version: "oiksys-handed-in.v1", by: "server", organisation: ORGANISATION, all: null, looked: null, state: "ok", pending: null, left: null, can_connect: true, manage: null, install: null });
  assert.ok(before.looked);

  const pressed = await press(olga), { manifest } = pressed;
  assert.deepEqual([manifest.default_permissions, manifest.default_events, manifest.hook_attributes.active, manifest.public], [{ contents: "read", metadata: "read" }, [], false, false]);
  assert.ok(manifest.name.length <= 34 && manifest.redirect_url === PUBLIC_ORIGIN + "/auth/github/created" && !manifest.hook_attributes.url.includes(new URL(PUBLIC_ORIGIN).hostname));
  const back = await olga.get(pressed.path, { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" });
  assert.deepEqual([back.status, back.to, back.body, back.headers.get("cache-control"), back.headers.get("referrer-policy")], [303, `${PAGES}/apps/${pressed.slug}/installations/new`, "", "no-store", "no-referrer"]);
  const half = (await olga.get(API)).body;
  assert.deepEqual([half.by, half.pending, half.install, half.state], ["server", { organisation: ORGANISATION }, back.to, "ok"], "the one there was goes on");
  assert.deepEqual((await olga.post(API + "/finish")).body, { error: "not_installed" });

  // The installation that the address names is not believed: GitHub is asked.
  const forged = await olga.get("/auth/github/installed?installation_id=1&setup_action=install");
  assert.deepEqual([forged.status, forged.to], [303, PAGE + "installed"]);
  assert.deepEqual((await olga.post(API + "/finish")).body, { error: "not_installed" });
  const there = await installApp(host, pressed.slug);
  assert.equal((await olga.get(there.pathname + there.search)).to, PAGE + "installed");
  const done = await olga.post(API + "/finish");
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual([done.body.by, done.body.organisation, done.body.all, done.body.pending, done.body.manage], ["app", ORGANISATION, true, null, `${PAGES}/organizations/${ORGANISATION}/settings/apps/${pressed.slug}`]);
  assert.equal(await look(olga), "ok");
  assert.ok((await olga.get(API)).body.looked >= before.looked);

  assert.deepEqual((await olga.post(API + "/disconnect", { organisation: "otra-empresa" })).body, { error: "another_organisation" });
  const off = await olga.post(API + "/disconnect", { organisation: ORGANISATION });
  assert.deepEqual([off.body.left, off.body.manage], [{ organisation: ORGANISATION }, done.body.manage], "where it is still to be deleted");
  assert.deepEqual([off.status, off.body.by, off.body.organisation, off.body.state, off.body.looked], [200, null, null, "not_connected", null]);
  assert.equal(await look(olga), "not_connected");
  assert.deepEqual((await olga.post(API + "/disconnect", { organisation: ORGANISATION })).body, { error: "not_connected" });
  // The record says who and what, as any other setting.
  const { entries } = (await olga.get("/api/admin/audit")).body;
  assert.deepEqual(entries.filter((one) => one.kind === "ajuste").map((one) => [one.key, one.before, one.after]), [["herramientas.github", ORGANISATION, null], ["herramientas.github", ORGANISATION, ORGANISATION]]);

  const flows = JSON.stringify([await env.server.db.query("SELECT * FROM flows"), await env.server.db.query("SELECT * FROM settings_audit"), await env.server.db.query("SELECT tokens FROM sessions")]);
  const everything = answers.concat(passed, logged, flows, await readFile(join(incoming, "index.json"), "utf8")).join("\n");
  for (const secret of [pressed.code, "PRIVATE KEY", KEY, "ghs_", "synthetic-client-secret", "synthetic-webhook-secret"]) assert.ok(!everything.includes(secret), secret.slice(0, 14));
  assert.ok(!flows.includes(pressed.state.split(".")[0]), "only its hash is kept");
  assert.ok(!(await readFile(join(app, "connection.json"), "utf8")).includes("PRIVATE KEY"));
});

test("only an owner: who administers sees it, and nobody else", { timeout: 60_000 }, async (t) => {
  const { env, as, press, host, passed } = await start(t), olga = await as(OWNER), admin = await as(ADMIN), ana = await as(ANA), guest = await as(GUEST);
  const seen = (await admin.get(API)).body;
  assert.deepEqual([seen.organisation, seen.can_connect, "manage" in seen, "install" in seen], [ORGANISATION, false, false, false]);
  const { path, slug } = await press(olga), state = passed.length;
  for (const [who, reads] of [[admin, 200], [ana, 403], [guest, 403]]) {
    assert.equal((await who.get(API)).status, reads);
    for (const [part, body] of [["/begin", { organisation: ORGANISATION }], ["/finish", {}], ["/disconnect", { organisation: ORGANISATION }]]) assert.equal((await who.post(API + part, body)).status, 403, part);
    for (const address of [path, "/auth/github/installed?installation_id=1"]) assert.equal((await who.get(address)).to, PAGE + "forbidden");
  }
  const nobody = await env.request(path, "", { redirect: "manual" });
  assert.deepEqual([nobody.status, nobody.headers.get("location")], [303, PAGE + "session"]);
  assert.equal(passed.slice(state).filter((one) => !one.includes('"by"')).length, 0, "the collector was not told anything");
  // Without Origin or CSRF not even the owner, and each address with its method only.
  for (const headers of [{ origin: "https://git.example" }, { "x-csrf-token": "x" }]) for (const part of ["/begin", "/finish", "/disconnect"]) assert.equal((await olga.post(API + part, { organisation: ORGANISATION }, headers)).status, 403);
  assert.deepEqual([(await olga.get(API + "/finish")).status, (await olga.post("/auth/github/created")).status, (await olga.get(API + "?x=1")).status], [405, 405, 400]);
  // Whoever stops being an owner halfway: what was asked for before does not count.
  const { path: later } = await press(olga, { name: "OikSys two" });
  env.server.roleStore.owners.delete(OWNER);
  assert.equal((await olga.get(later)).to, PAGE + "forbidden");
  env.server.roleStore.owners.add(OWNER);
  assert.equal((await olga.get(path)).to, `${PAGES}/apps/${slug}/installations/new`, "and hers is still good, once");
  assert.equal(host.apps.apps.size, 2);
});

test("the address of return counts once, in its session, for its organisation and for an hour", { timeout: 60_000 }, async (t) => {
  const { as, press, clock, passed } = await start(t), olga = await as(OWNER), elsewhere = await as(OWNER);
  const first = await press(olga);
  assert.equal((await elsewhere.get(first.path)).to, PAGE + "expired", "another session of the same person");
  const other = first.path.replace(encodeURIComponent(first.state), `${first.state.split(".")[0]}.otra-empresa`);
  assert.notEqual(other, first.path);
  for (const odd of [other, `/auth/github/created?code=${first.code}`, `/auth/github/created?code=${first.code}&state=`, `/auth/github/created?code=${first.code}&state=${"x".repeat(43)}.${ORGANISATION}`, `/auth/github/created?code=${first.code}&state=a.b.c`, "/auth/github/created"]) assert.equal((await olga.get(odd)).to, PAGE + "expired");
  const count = passed.length;
  assert.match((await olga.get(first.path)).to, /installations\/new$/);
  assert.equal((await olga.get(first.path)).to, PAGE + "expired", "twice is once");
  assert.equal(passed.length, count + 1);
  // A code that is not one never reaches the collector, and spends the state.
  const second = await press(olga, { name: "OikSys two" });
  assert.equal((await olga.get(`/auth/github/created?code=..%2F..%2Forgs&state=${second.state}`)).to, PAGE + "code_refused");
  assert.equal((await olga.get(second.path)).to, PAGE + "expired");
  const third = await press(olga, { name: "OikSys three" });
  clock.ahead += HOUR + 1000;
  const late = await olga.get(third.path);
  assert.ok([PAGE + "expired", PAGE + "session"].includes(late.to), late.to);
  for (const odd of [{}, { organisation: "" }, { organisation: "a/b" }, { organisation: "-a" }, { organisation: "a--b" }, { organisation: "a".repeat(40) }, { organisation: 1 }, { organisation: "a", more: 1 }, []]) {
    const { status, body } = await (await as(OWNER)).post(API + "/begin", odd);
    assert.deepEqual([status, body], [400, { error: "invalid_organisation" }]);
  }
});

test("what fails or is cut leaves the connection there was, and it can be done again", { timeout: 60_000 }, async (t) => {
  const { host, as, press, cut, look } = await start(t), olga = await as(OWNER);
  host.create("gasto");
  const whole = async (name) => { const one = await press(olga, { name }); assert.match((await olga.get(one.path)).to, /installations\/new$/); await installApp(host, one.slug); assert.equal((await olga.post(API + "/finish")).status, 200); return one; };
  const { slug } = await whole("OikSys one"), now = async () => { const { by, manage, pending } = (await olga.get(API)).body; return [by, manage?.split("/").at(-1), pending]; };
  // The collector is not there when the code comes: the address is clean all the same.
  const lost = await press(olga, { name: "OikSys lost" });
  cut.next = "/connect";
  assert.equal((await olga.get(lost.path)).to, PAGE + "down");
  assert.deepEqual(await now(), ["app", slug, null]);
  // One of another organisation, or that asks for more than reading.
  const wide = await press(olga, { name: "OikSys wide" });
  host.apps.apps.get(wide.slug).permissions = { contents: "write", metadata: "read" };
  assert.equal((await olga.get(wide.path)).to, PAGE + "other_permissions");
  assert.deepEqual(await now(), ["app", slug, null]);
  // Created and never installed: the one before goes on reading, and beginning again is enough.
  const half = await press(olga, { name: "OikSys half" });
  await olga.get(half.path);
  cut.next = "/finish";
  assert.deepEqual((await olga.post(API + "/finish")).body, { error: "collector_down" });
  assert.deepEqual(await now(), ["app", slug, { organisation: ORGANISATION }]); assert.equal(await look(olga), "ok");
  const next = await whole("OikSys next");
  assert.deepEqual(await now(), ["app", next.slug, null]); assert.equal(await look(olga), "ok");
  cut.next = "/connection";
  assert.deepEqual((await olga.get(API)).body, { error: "collector_down" });
});

test("whoever connects or disconnects is always written down, once, also if the record or the answer fails at that moment", { timeout: 60_000 }, async (t) => {
  const { env, host, as, press, cut } = await start(t), db = env.server.db, olga = await as(OWNER), admin = await as(ADMIN), GITHUB = "herramientas.github";
  const ready = async (name) => { const one = await press(olga, { name }); await olga.get(one.path); await installApp(host, one.slug); };
  const record = async () => (await olga.get("/api/admin/audit")).body.entries.filter((one) => one.key === GITHUB || one.kind === "github").map((one) => [one.action, one.actor.display_name, one.organisation ?? one.after]);
  // As if that table could not be written at that moment.
  const without = async (table, condition, run) => { await db.run(`ALTER TABLE ${table} ADD CONSTRAINT broken CHECK (${condition}) NOT VALID`); const value = await run(); return [value, () => db.run(`ALTER TABLE ${table} DROP CONSTRAINT broken`)]; };
  const finish = () => olga.post(API + "/finish"), disconnect = () => olga.post(API + "/disconnect", { organisation: ORGANISATION });
  const connected = ["setting_changed", "Olga Ejemplo", ORGANISATION], off = ["setting_changed", "Olga Ejemplo", null];

  // Without the name nothing is done.
  await ready("OikSys one");
  const [refused, again] = await without("tool_connection_audit", "action <> 'connect'", finish); await again();
  assert.equal(refused.status, 503); assert.equal((await olga.get(API)).body.by, "server"); assert.deepEqual(await record(), []);
  // Done, and it cannot be said that it was: her name is there, and whoever looks finishes it.
  const [done, mend] = await without("settings_audit", `key <> '${GITHUB}'`, finish);
  assert.deepEqual([done.status, done.body.by], [200, "app"]); assert.deepEqual(await record(), [["connect_requested", "Olga Ejemplo", ORGANISATION]]);
  await mend(); await admin.get(API); await admin.get(API);
  assert.deepEqual(await record(), [connected]);
  assert.deepEqual((await finish()).body, { error: "nothing_pending" }); assert.deepEqual(await record(), [connected]);
  const [away, mended] = await without("settings_audit", `key <> '${GITHUB}'`, disconnect); await mended();
  assert.equal(away.status, 200); assert.deepEqual((await disconnect()).body, { error: "not_connected" }); assert.deepEqual(await record(), [off, connected]);
  // Its answer is lost, and what there is now says that it was done.
  await ready("OikSys two"); cut.after = "/finish";
  assert.equal((await finish()).status, 200); assert.deepEqual(await record(), [connected, off, connected]);
  // Lost before it was done: it says who asked, and somebody else who does it later has it in their own name.
  cut.next = "/disconnect";
  assert.deepEqual((await disconnect()).body, { error: "collector_down" }); await olga.get(API);
  assert.deepEqual((await record())[0], ["disconnect_requested", "Olga Ejemplo", ORGANISATION]);
  env.server.roleStore.owners.add(ADMIN); const other = await as(ADMIN);
  assert.equal((await other.post(API + "/disconnect", { organisation: ORGANISATION })).status, 200); await olga.get(API);
  const { entries } = (await olga.get("/api/admin/audit")).body;
  assert.deepEqual(entries.filter((one) => one.key === GITHUB || one.kind === "github").slice(0, 2).map((one) => [one.action, one.actor.id]), [["setting_changed", ADMIN], ["disconnect_requested", OWNER]]);
  // Two at once are one after the other, and what GitHub refuses is nobody's change.
  await ready("OikSys three"); const before = (await record()).length;
  assert.deepEqual((await Promise.all([finish(), other.post(API + "/finish"), olga.get(API)])).map((one) => one.status).sort(), [200, 200, 409]);
  assert.equal((await record()).length, before + 1);
  await assert.rejects(db.run("UPDATE tool_connection_audit SET actor_id='x'")); await assert.rejects(db.run("DELETE FROM tool_connection_audit"));
});

test("only the page of an owner may send its form to GitHub", { timeout: 60_000 }, async (t) => {
  const { as } = await start(t), policy = async (who, path) => (await who.get(path, { accept: "text/html" })).headers.get("content-security-policy");
  const olga = await as(OWNER);
  assert.equal(await policy(olga, "/equipo/"), CSP.replace("form-action 'self'", `form-action 'self' ${PAGES}`));
  assert.equal(await policy(olga, "/next/"), CSP); assert.equal(await policy(await as(ADMIN), "/equipo/"), CSP);
});
