// What the collector does with the application of GitHub that an owner connects: it is created and installed in the pages
// of the stand-in, and from there only the collector has its key. What cannot happen: that a code or a key comes out, that
// a half done connection takes away the one there was, and that what somebody disconnected goes on reading.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { once } from "node:events";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { connections } from "../deploy/herramientas/connection.mjs";
import { readIndex, serve } from "../deploy/herramientas/collector.mjs";
import { gitHost, ORGANISATION } from "../test-support/git-host.mjs";
import { createApp, installApp } from "../test-support/press-git-pages.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const KEY = "synthetic-key-of-the-server", HOUR = 3600_000;
const MANIFEST = { name: "OikSys ejemplo", url: "https://portal.example", redirect_url: "https://portal.example/auth/github/created", setup_url: "https://portal.example/auth/github/installed",
  public: false, hook_attributes: { url: "https://example.com/", active: false }, default_events: [], default_permissions: { contents: "read", metadata: "read" } };
const fails = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code); return true; });

async function start(t, { standing = { organisation: ORGANISATION, key: KEY }, clock = { ahead: 0 } } = {}) {
  const root = await tempDir(t, "git-connection-"), dir = join(root, "app"), now = () => Date.now() + clock.ahead;
  await mkdir(join(root, "host")); await mkdir(dir, { mode: 0o700 });
  const host = await gitHost({ dir: join(root, "host"), readers: [KEY], members: ["synthetic-member"], now });
  t.after(() => host.close());
  const open = (more = {}) => connections({ dir, host: host.origin, standing, now, ...more });
  const create = async (more = {}) => createApp(host, { manifest: { ...MANIFEST, ...more } });
  const list = async (connection) => (await (await connection.source()).source.list()).repositories.map((one) => one.name);
  return { root, dir, host, clock, open, create, list, connection: await open() };
}

test("created, installed and reading: the key is only in the private folder", async (t) => {
  const { dir, host, connection, create, list, open } = await start(t);
  host.create("gasto"); host.create("aparte");
  assert.deepEqual(await connection.state(), { by: "server", organisation: ORGANISATION, app: null, all: null, pending: null, left: null });
  const { code, slug } = await create(), answers = [await connection.connect({ organisation: ORGANISATION, code })];
  assert.deepEqual(answers[0], { by: "server", organisation: ORGANISATION, app: null, all: null, pending: { organisation: ORGANISATION, app: slug }, left: null }, "the one there was goes on");
  await fails(connection.finish(), "not_installed");
  assert.equal((await connection.state()).by, "server");
  await installApp(host, slug);
  answers.push(await connection.finish());
  assert.deepEqual(answers[1], { by: "app", organisation: ORGANISATION, app: slug, all: true, pending: null, left: null });
  assert.deepEqual(await list(connection), ["gasto", "aparte"]);

  const { pem } = host.apps.apps.get(slug), saved = await readFile(join(dir, "connection.json"), "utf8"), [token] = host.apps.tokens.keys();
  assert.deepEqual(await readdir(dir), ["connection.json"]);
  assert.equal((await stat(join(dir, "connection.json"))).mode & 0o777, 0o600);
  assert.equal(JSON.parse(saved).pem, pem);
  for (const secret of [code, token, "synthetic-client-secret", "synthetic-webhook-secret"]) assert.ok(!saved.includes(secret));
  for (const secret of [code, token, pem, "PRIVATE KEY"]) assert.ok(!JSON.stringify([answers, await connection.state()]).includes(secret));
  // After a restart, the same one, without asking anybody anything.
  const again = await open();
  assert.equal((await again.state()).by, "app"); assert.equal((await again.state()).all, null, "nobody knows until it asks");
  assert.deepEqual(await list(again), ["gasto", "aparte"]);
});

test("a code counts once, for its organisation, and only if the application reads and nothing else", async (t) => {
  const { host, clock, connection, create } = await start(t), nothing = await connection.state();
  const { code } = await create();
  await fails(connection.connect({ organisation: "otra-empresa", code }), "other_organisation");
  await fails(connection.connect({ organisation: ORGANISATION, code }), "code_refused");
  for (const [name, more] of [["writes", { default_permissions: { contents: "write" } }], ["more", { default_permissions: { contents: "read", issues: "read" } }], ["none", { default_permissions: {} }], ["calls", { default_events: ["push"] }]])
    await fails(connection.connect({ organisation: ORGANISATION, code: (await create({ name: `OikSys ${name}`, ...more })).code }), "other_permissions");
  const late = await create({ name: "OikSys late" });
  clock.ahead += HOUR + 1;
  await fails(connection.connect({ organisation: ORGANISATION, code: late.code }), "code_refused");
  for (const odd of ["", "../../orgs/x", "a".repeat(201), "abc?x=12345", null, { a: 1 }]) await fails(connection.connect({ organisation: ORGANISATION, code: odd }), "code_refused");
  await fails(connection.connect({ organisation: "../x", code: late.code }), "code_refused");
  await fails(connection.finish(), "nothing_pending");
  assert.deepEqual(await connection.state(), nothing);
  assert.ok(host.asked.every((one) => !one.includes("access_tokens")));
});

test("a cut at any step leaves the one before or the one after, and trying again starts clean", async (t) => {
  const { dir, host, create, open, list } = await start(t);
  host.create("gasto");
  const real = fetch;
  // The answer to the exchange is lost: the code is spent and nothing is kept.
  const first = await create(), lost = await open({ fetchImpl: async (...args) => { await real(...args); throw new Error("cut"); } });
  await fails(lost.connect({ organisation: ORGANISATION, code: first.code }), "unreachable");
  assert.deepEqual(await readdir(dir), []);
  await fails((await open()).connect({ organisation: ORGANISATION, code: first.code }), "code_refused");
  // Cut while it was being written: what is half written never counts.
  await writeFile(join(dir, ".next"), '{"state":"on"');
  const second = await create({ name: "OikSys two" });
  await (await open()).connect({ organisation: ORGANISATION, code: second.code });
  assert.deepEqual(await readdir(dir), ["pending.json"]);
  // Cut before installing it: after a restart it goes on from there.
  await installApp(host, second.slug);
  const down = await open({ fetchImpl: async () => { throw new Error("no route"); } });
  await fails(down.finish(), "unreachable");
  assert.equal((await down.state()).by, "server"); assert.equal((await down.state()).pending.app, second.slug);
  const connection = await open();
  assert.equal((await connection.finish()).app, second.slug);
  // Another one that is left half done does not touch it, and one more takes the place of the half done one.
  const third = await create({ name: "OikSys three" });
  await connection.connect({ organisation: ORGANISATION, code: third.code });
  assert.deepEqual([(await connection.state()).app, (await connection.state()).pending.app, await list(connection)], [second.slug, third.slug, ["gasto"]]);
  const fourth = await create({ name: "OikSys four" });
  await connection.connect({ organisation: ORGANISATION, code: fourth.code });
  await installApp(host, fourth.slug);
  assert.deepEqual([(await connection.finish()).app, (await connection.state()).pending], [fourth.slug, null]);
  await fails(connection.finish(), "nothing_pending");
});

test("disconnected, nothing reads, and not even the key of the server comes back by itself", async (t) => {
  const { dir, host, connection, create, open } = await start(t);
  await fails(connection.disconnect({ organisation: ORGANISATION }), "not_connected");
  const { code, slug } = await create();
  await connection.connect({ organisation: ORGANISATION, code }); await installApp(host, slug); await connection.finish();
  await fails(connection.disconnect({ organisation: "otra-empresa" }), "another_organisation");
  await fails(connection.disconnect({}), "another_organisation");
  const none = { by: null, organisation: null, app: null, all: null, pending: null, left: { organisation: ORGANISATION, app: slug } };
  assert.deepEqual(await connection.disconnect({ organisation: ORGANISATION.toUpperCase() }), none);
  assert.ok(!(await readFile(join(dir, "connection.json"), "utf8")).includes("PRIVATE KEY"));
  const again = await open();
  assert.deepEqual(await again.state(), none);
  await assert.rejects((await again.source()).source.list(), { reason: "not_connected" });
  // What cannot be read is not a connection, and nothing takes its place.
  for (const damaged of ["{", "{}", '{"state":"on"}']) { await writeFile(join(dir, "connection.json"), damaged); assert.equal((await (await open()).state()).by, null); }
});

test("a pass lasts an hour, and what the owner does in GitHub is noticed", async (t) => {
  const { host, clock, connection, create, list } = await start(t);
  host.create("gasto"); host.create("aparte");
  const { code, slug } = await create();
  await connection.connect({ organisation: ORGANISATION, code }); await installApp(host, slug, ["gasto"]); await connection.finish();
  assert.equal((await connection.state()).all, false); assert.deepEqual(await list(connection), ["gasto"]);
  assert.equal(host.apps.tokens.size, 1); await list(connection); assert.equal(host.apps.tokens.size, 1);
  clock.ahead += HOUR - 4 * 60_000;
  await list(connection); assert.equal(host.apps.tokens.size, 2, "before it ends");
  const app = host.apps.apps.get(slug), silent = async (reason) => { connection.forget(); await assert.rejects((await connection.source()).source.list(), { reason }); };
  app.installed.suspended = true; await silent("key_refused"); app.installed.suspended = false;
  const { installed } = app; app.installed = null; await silent("key_refused"); app.installed = installed;
  app.permissions = { contents: "write", metadata: "read" }; await silent("key_refused"); app.permissions = { contents: "read", metadata: "read" };
  assert.deepEqual(await list(connection), ["gasto"]);
  host.apps.apps.delete(slug); await silent("key_refused");
  assert.equal((await connection.state()).by, "app", "it is still said which one it was");
});

const ask = (socketPath, path, body) => new Promise((done, fail) => request({ socketPath, path, method: "POST" }, async (res) => {
  let text = ""; for await (const part of res.setEncoding("utf8")) text += part;
  done({ status: res.statusCode, body: text ? JSON.parse(text) : null, text });
}).on("error", fail).end(body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body)));

test("the program by itself: only its operations, in words, and nothing private in its log or in the index", async (t) => {
  const { root, dir, host, create } = await start(t), socket = join(root, "collector.sock"), incoming = join(root, "incoming");
  host.create("gasto");
  const child = spawn(process.execPath, [fileURLToPath(new URL("../deploy/herramientas/collector.mjs", import.meta.url))], { stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, OIKSYS_COLLECTOR_DIR: incoming, OIKSYS_COLLECTOR_ADDRESS: host.origin, OIKSYS_COLLECTOR_APP_DIR: dir, OIKSYS_COLLECTOR_SOCKET: socket } });
  t.after(() => child.kill());
  let log = "";
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (text) => { log += text; });
  await once(child.stdout, "data");
  const said = [await ask(socket, "/look")];
  assert.deepEqual(said[0].body, { state: "not_connected" }); assert.equal((await readIndex(incoming)).state, "not_connected");
  const { code, slug } = await create();
  said.push(await ask(socket, "/connect", { organisation: ORGANISATION, code: "wrong-code-of-somebody" }), await ask(socket, "/connect", { organisation: ORGANISATION, code }), await ask(socket, "/finish"));
  assert.deepEqual(said.slice(1).map((one) => [one.status, one.body.error ?? null]), [[409, "code_refused"], [200, null], [409, "not_installed"]]);
  await installApp(host, slug);
  said.push(await ask(socket, "/finish"), await ask(socket, "/look"), await ask(socket, "/connection"));
  assert.deepEqual(said.slice(-3).map((one) => one.body), [{ by: "app", organisation: ORGANISATION, app: slug, all: true, pending: null, left: null }, { state: "ok" }, { by: "app", organisation: ORGANISATION, app: slug, all: true, pending: null, left: null }]);
  const index = await readFile(join(incoming, "index.json"), "utf8");
  assert.equal(JSON.parse(index).organisation, ORGANISATION); assert.ok(JSON.parse(index).looked);
  for (const odd of ["{", '"x"', "x".repeat(2000)]) said.push(await ask(socket, "/connect", odd));
  assert.deepEqual(said.slice(-3).map((one) => one.status), [409, 409, 409]);
  assert.equal((await ask(socket, "/__proto__")).status, 404); assert.equal((await ask(socket, "/key")).status, 404);
  said.push(await ask(socket, "/disconnect", { organisation: ORGANISATION }), await ask(socket, "/look"));
  assert.deepEqual(said.at(-1).body, { state: "not_connected" });
  child.kill(); await once(child, "exit");
  for (const secret of [code, ...host.apps.tokens.keys(), "PRIVATE KEY", "wrong-code-of-somebody", "ghs_"]) assert.ok(!(log + index + said.map((one) => one.text).join()).includes(secret), secret.slice(0, 12));
});

test("a folder that others can read, or no way in at all, does not start", async (t) => {
  const { root, host } = await start(t), dir = join(root, "open");
  await mkdir(dir, { mode: 0o755 });
  await assert.rejects(connections({ dir, host: host.origin }), /private_folder_required/);
  await assert.rejects(serve({ dir: root, address: host.origin, socket: join(root, "x.sock") }), /missing_settings/);
});
