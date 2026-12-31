// On a disposable Linux host, after mcp/build.sh: node --test test-support/claude-desktop.mjs.
// The real portal, connector and downloaded file. Only Desktop, its OS browser launcher and the clicks are simulated.
import assert from "node:assert/strict";
import { execFileSync, fork, spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { request, createServer } from "node:http";
import { createServer as https } from "node:https";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { parseServices, tokenHash } from "../src/permissions.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "./pg.mjs";
import { tempDir } from "./tmp.mjs";

const loopback = "127.0.0.1", origin = "https://oiksys.example", agents = "/api/bff/v1/agents";
async function listen(t, server) {
  server.listen(0, loopback);
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}

async function company(t, dir) {
  const local = createServer(), port = await listen(t, local), door = "http://" + loopback + ":" + port;
  const cert = join(dir, "cert.pem");
  const key = execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=example", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", "-", "-out", cert], { stdio: "pipe" });
  const network = { mode: "up", calls: [] };
  const proxy = https({ key, cert: await readFile(cert) }, (req, res) => {
    network.calls.push(req.url.split("?")[0]);
    if (network.mode === "down") return req.socket.destroy();
    if (network.mode === "maintenance") return res.writeHead(503, { "retry-after": "30" }).end();
    if (network.mode === "redirect") return res.writeHead(307, { location: "/elsewhere" }).end();
    const upstream = request(door + req.url, { headers: req.headers, method: req.method }, reply => {
      if (network.mode === "lost" && req.url === "/oauth/token" && reply.statusCode === 200) {
        network.mode = "up";
        reply.resume();
        return res.destroy();
      }
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    upstream.on("error", () => res.destroy());
    req.pipe(upstream);
  });
  const address = "https://" + loopback + ":" + await listen(t, proxy);
  const db = await testDb(t), issuer = "https://id.test/", people = { Luis: randomUUID(), Ana: randomUUID() };
  for (const [name, id] of Object.entries(people)) {
    await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,false)", [id, name]);
    await db.run("INSERT INTO local_membership (user_id,member_type) VALUES ($1,'team')", [id]);
    await db.run("INSERT INTO oiksys_identities (issuer,subject,user_id,created) VALUES ($1,$2,$2,0)", [issuer, id]);
  }
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "test" });
  const random = () => randomBytes(32).toString("hex"), service = random(), token = random();
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(service), apps: ["*"], scopes: ["identidad:person", "apps:read"] } }));
  const portal = createBffServer({ key: randomBytes(32), secret: random(), ownerIds: [people.Luis], dist: dir, workspace: "demo",
    matrix: JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url))), membershipMode: "1", clientsPanel: "1",
    oidc: { signIn: false, client: { issuer } }, mcpConnect: true, mcpPerson: true, permissions: { services },
    identity: { signer, isInternalRequest: async () => true }, agents: { origin: door, token, address: address + "/mcp" },
  }, { db });
  const base = "http://" + loopback + ":" + await listen(t, portal);
  const sessions = {};
  for (const [name, id] of Object.entries(people))
    sessions[name] = await portal.sessionStore.create({ provider: "oidc", issuer, subject: id, user: { id }, name, mfa: true });
  const visit = (path, method = "GET", who = "Luis") => fetch(base + path, { method, redirect: "manual", headers: {
    cookie: "__Host-nexo=" + sessions[who].cookie, origin, "x-csrf-token": sessions[who].csrf } });
  await new Promise(resolve => local.close(resolve));
  const name = "claude-" + randomUUID();
  const child = spawn("docker", ["run", "--rm", "-i", "--network", "host", "--name", name, "oiksys-mcp:local", "python", "-c",
    'import json, os, sys, uvicorn; data=json.load(sys.stdin); open("/tmp/jwks","w").write(json.dumps(data.pop("jwks"))); os.environ.update(data); uvicorn.run("plane_mcp.main:app",host="127.0.0.1",port=' + port + ',access_log=False)'],
    { stdio: ["pipe", "ignore", "ignore"] });
  t.after(() => { if (child.exitCode === null) execFileSync("docker", ["stop", "-t", "2", name], { stdio: "ignore" }); });
  child.stdin.end(JSON.stringify({ jwks: { keys: [signer.jwk] }, PLANE_MCP_CONNECT_BFF_KEYS_FILE: "/tmp/jwks",
    PLANE_MCP_SERVICE_SECRET: random(), PLANE_MCP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    PLANE_MCP_OIKSYS_BFF_TOKEN: service, PLANE_MCP_OIKSYS_BFF_URL: base, PLANE_MCP_CONNECTIONS_TOKEN: token,
    PLANE_MCP_PUBLIC_BASE_URL: address, PLANE_MCP_CONNECT_ENABLED: "true", PLANE_MCP_CONSENT_AREAS_V2_ENABLED: "true",
    OIKSYS_MCP_PRINCIPAL: "person" }));
  for (let n = 0; ; n++) {
    if (child.exitCode !== null) throw Error("Connector exited");
    if (await fetch(door + "/healthz").then(r => r.ok, () => false)) break;
    if (n >= 300) throw Error("The connector never became ready");
    await wait(200);
  }
  async function approve(url, decision = "allow", who = "Luis", failure) {
    assert.ok(url.startsWith(address + "/oauth/authorize?"));
    const { search, searchParams } = new URL(url);
    const redirect = searchParams.get("redirect_uri");
    assert.equal((await fetch(redirect + "?state=wrong")).status, 400);
    const begin = await fetch(door + "/oauth/authorize" + search, { redirect: "manual" });
    assert.equal(begin.status, 302);
    const cookie = begin.headers.get("set-cookie").split(";")[0];
    const signed = await visit("/auth/mcp/connect" + new URL(begin.headers.get("location")).search, "GET", who);
    assert.equal(signed.status, 302);
    const assertion = signed.headers.get("location").split("#assertion=")[1];
    const page = await fetch(door + "/oauth/connect/receive", { method: "POST", headers: { origin: address, cookie,
      "content-type": "application/json" }, body: JSON.stringify({ assertion }) });
    assert.equal(page.status, 200);
    const { csrf, client_name, person, redirect_host, areas } = await page.json();
    assert.deepEqual([client_name, person, redirect_host], ["Claude Desktop", who, loopback]);
    const consent = await fetch(door + "/oauth/connect/consent", { method: "POST", headers: { origin: address, cookie },
      body: new URLSearchParams({ csrf, decision, ...Object.fromEntries(areas.map(area => [area, "read"])) }) });
    assert.equal(consent.status, 200);
    const callback = consent.headers.get("refresh").split("url=")[1];
    assert.ok(callback.startsWith(redirect + "?"));
    const result = await (await fetch(callback)).text();
    assert.match(result, failure || (decision === "allow" ? new RegExp("ya está conectado como «" + who + "»") : /No se terminó/));
  }
  const folder = join(dir, "Claude Desktop");
  async function install(who) {
    const download = await visit(agents + "/claude.mcpb", "GET", who);
    assert.equal(download.status, 200);
    await mkdir(folder);
    for (const [file, bytes] of Object.entries(unzipSync(await download.bytes()))) await writeFile(join(folder, file), bytes);
  }
  await install("Luis");
  return { visit, approve, cert, folder, network, install };
}

async function desktop(t, { cert, folder }, home) {
  await mkdir(home, { recursive: true });
  const manifest = JSON.parse(await readFile(join(folder, "manifest.json")));
  const { command, args } = manifest.server.mcp_config;
  assert.equal(command, "node");
  const [entry] = args.map(value => value.replace("${__dirname}", folder));
  // Stand in for macOS /usr/bin/open, without changing any byte of the extension.
  const launcher = join(home, "launcher.cjs");
  await writeFile(launcher, 'require("node:child_process").execFileSync = (file, args) => { if (file !== "/usr/bin/open") process.exit(1); process.send(args); };');
  const app = fork(entry, [], { silent: true, cwd: home, execArgv: ["--require", launcher], env: { HOME: home, NODE_EXTRA_CA_CERTS: cert } });
  const replies = new Map(), changed = Promise.withResolvers(), opened = Promise.withResolvers();
  let errors = 0, index = 0, launches = 0;
  app.on("message", async args => {
    launches++;
    // Nothing identifying the OAuth request in the opener's process arguments.
    assert.ok(args.length === 1 && args[0].startsWith("file:///") && !/[?#]|state|oauth/i.test(args[0]));
    const file = fileURLToPath(args[0]);
    assert.ok(file.startsWith(home + "/.oiksys-") && file.endsWith("/connect.html"));
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    const html = await readFile(file, "utf8");
    const target = html.match(/content="0;url=([^"]+)"/)?.[1].replaceAll("&amp;", "&");
    assert.ok(target && new URL(target).searchParams.has("state"));
    opened.resolve(target);
  });
  app.stderr.on("data", bytes => { errors += bytes.length; });
  createInterface({ input: app.stdout }).on("line", line => {
    assert.ok(!/plane_(?:at|rt|ac)_|code_verifier|access_token|refresh_token/.test(line));
    const reply = JSON.parse(line);
    if (reply.method === "notifications/tools/list_changed") changed.resolve();
    else replies.get(reply.id)(reply.result);
  });
  const close = async () => {
    if (app.signalCode === "SIGKILL") return;
    if (app.exitCode === null && !app.signalCode) {
      app.stdin.end();
      await once(app, "exit");
    }
    assert.equal(errors, 0);
    assert.equal(app.exitCode, 0);
  };
  t.after(close);
  const send = message => app.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const ask = (method, params = {}) => new Promise(resolve => {
    replies.set(++index, resolve);
    send({ id: index, method, params });
  });
  const hello = await ask("initialize", { capabilities: {}, protocolVersion: "2025-11-25", clientInfo: { name: "test", version: "1" } });
  assert.equal(hello.capabilities.tools.listChanged, true);
  send({ method: "notifications/initialized" });
  const crash = async () => { app.kill("SIGKILL"); await once(app, "exit"); };
  return { close, crash, changed: changed.promise, launches: () => launches,
    get opened() {
      return Promise.race([opened.promise, wait(45000, null, { ref: false }).then(() => { throw Error("No browser handoff"); })]);
    },
    list: async () => (await ask("tools/list")).tools, call: name => ask("tools/call", { name, arguments: {} }) };
}

test("Luis installs the file, reads his day with consent, returns and cuts only one device", { timeout: 240000 }, async t => {
  const dir = await tempDir(t, "claude-"), site = await company(t, dir);
  const { visit, approve, network } = site;
  const list = async () => (await (await visit(agents)).json()).agents;
  const home = join(dir, "one"), open = (place = home) => desktop(t, site, place);
  let first = await open();
  await first.opened;
  const pending = await first.list();
  assert.deepEqual(pending.map(tool => tool.name), ["connection_status"]);
  await first.close();
  assert.equal((await list()).length, 0);
  first = await open();
  await approve(await first.opened, "deny");
  assert.match((await first.list())[0].description, /No se terminó/);
  await first.close();
  first = await open();
  await first.list();
  await approve(await first.opened);
  await first.changed;
  assert.ok((await first.list()).some(tool => tool.name === "my_home"));
  assert.equal((await first.call("whoami")).structuredContent.display_name, "Luis");
  const [one] = await list();
  const consent = async agent => {
    const { stamp } = agent.reads.find(read => read.id === "oiksys-home.read@1");
    assert.equal((await visit(agents + "/" + agent.id + "/reads/" + stamp, "PUT")).status, 200);
  };
  assert.equal((await first.call("my_home")).isError, true);
  await consent(one);
  const today = async app => {
    const result = await app.call("my_home");
    assert.equal(result.isError, false);
    assert.ok(Array.isArray(result.structuredContent.waits));
  };
  await today(first);
  await first.close();
  const privateDir = join(home, (await readdir(home)).find(file => file.startsWith(".oiksys-")));
  const saved = join(privateDir, "connection");
  assert.equal((await stat(privateDir)).mode & 0o777, 0o700);
  assert.equal((await stat(saved)).mode & 0o777, 0o600);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(saved))), ["installation", "client_id", "refresh_token"]);
  for (const [mode, reason] of [["down", /red privada/], ["maintenance", /mantenimiento/], ["redirect", /respuesta válida/]]) {
    network.mode = mode;
    network.calls = [];
    first = await open();
    assert.match((await first.list())[0].description, reason);
    assert.deepEqual(network.calls, Array(mode === "down" ? 2 : 1).fill("/oauth/token"));
    await first.close();
    assert.ok(existsSync(saved));
  }
  network.mode = "lost";
  network.calls = [];
  first = await open();
  await first.list();
  await today(first);
  assert.equal(network.calls.filter(path => path === "/oauth/token").length, 2);
  assert.deepEqual((await list()).map(agent => [agent.id, agent.connected]), [[one.id, true]]);
  assert.equal(first.launches(), 0);
  const second = await open(join(dir, "two"));
  await approve(await second.opened);
  await second.list();
  const two = (await list()).find(agent => agent.id !== one.id);
  await consent(two);
  assert.equal((await visit(agents + "/" + one.id, "DELETE")).status, 200);
  assert.match((await first.call("my_home")).content[0].text, /terminado el acceso/);
  assert.ok(!existsSync(saved));
  await today(second);
  await first.close();
  first = await open();
  await approve(await first.opened);
  await first.list();
  const again = (await list()).find(agent => agent.connected && agent.id !== two.id);
  assert.equal(again.reads[0].allowed, false);
  await consent(again);
  await today(first);
  await first.close();
  await second.close();
});

test("a new download in the same home ends Luis's connection and asks Ana", { timeout: 240000 }, async t => {
  const dir = await tempDir(t, "claude-"), site = await company(t, dir), home = join(dir, "shared home");
  const open = () => desktop(t, site, home);
  const list = async who => (await (await site.visit(agents, "GET", who)).json()).agents;
  const named = async (app, who) => {
    assert.ok((await app.list()).some(tool => tool.name === "whoami"));
    assert.equal((await app.call("whoami")).structuredContent.display_name, who);
    assert.ok((await app.call("connection_status")).content[0].text.includes("«" + who + "»"));
  };
  let app = await open();
  await site.approve(await app.opened);
  await named(app, "Luis");
  await app.crash();
  const folder = join(home, (await readdir(home)).find(file => file.startsWith(".oiksys-")));
  const owner = join(folder, "owner"), page = join(folder, "connect.html");
  assert.ok(!existsSync(page));
  // Both starts find an abandoned lock containing a PID now used for an unrelated process.
  await writeFile(owner, String(process.pid), { mode: 0o600 });
  const pair = await Promise.all([open(), open()]);
  const lists = await Promise.all(pair.map(other => other.list()));
  const active = lists.findIndex(tools => tools.some(tool => tool.name === "whoami"));
  assert.ok(active >= 0);
  assert.match(lists[1 - active][0].description, /demás ventanas/);
  await named(pair[active], "Luis");
  await Promise.all(pair.map(other => other.close()));
  await writeFile(owner, "");
  app = await open();
  await named(app, "Luis");
  assert.equal(app.launches(), 0);
  await app.close();
  await rm(site.folder, { recursive: true });
  await site.install("Ana");
  site.network.mode = "maintenance";
  site.network.calls = [];
  app = await open();
  assert.match((await app.list())[0].description, /mantenimiento/);
  assert.deepEqual(site.network.calls, ["/oauth/revoke"]);
  await app.close();
  site.network.mode = "up";
  app = await open();
  const url = await app.opened;
  assert.deepEqual((await app.list()).map(tool => tool.name), ["connection_status"]);
  assert.deepEqual((await list("Luis")).map(agent => [agent.connected, agent.ended_by]), [[false, "program"]]);
  assert.equal((await list("Ana")).length, 0);
  await site.approve(url, "allow", "Ana");
  await named(app, "Ana");
  assert.ok(!existsSync(page));
  assert.deepEqual((await list("Ana")).map(agent => agent.connected), [true]);
  await app.close();
  app = await open();
  await named(app, "Ana");
  assert.equal(app.launches(), 0);
  site.network.mode = "maintenance";
  assert.deepEqual((await app.list()).map(tool => tool.name), ["connection_status"]);
  site.network.mode = "up";
  assert.ok((await app.call("connection_status")).content[0].text.includes("«Ana»"));
  await app.changed;
  const [ana] = await list("Ana");
  assert.equal((await site.visit(agents + "/" + ana.id, "DELETE", "Ana")).status, 200);
  assert.match((await app.call("connection_status")).content[0].text, /terminado el acceso/);
  await app.close();
  for (const broken of ["", "{", "{}"]) {
    await writeFile(join(folder, "connection"), broken, { mode: 0o600 });
    app = await open();
    await app.opened;
    await app.close();
    assert.ok(!existsSync(page));
  }
  // If the local save fails after approval, do not leave a live, ownerless connection.
  app = await open();
  await app.opened;
  await mkdir(join(folder, "new"));
  await site.approve(await app.opened, "allow", "Ana", /guardar la conexión/);
  assert.equal((await list("Ana")).filter(agent => agent.connected).length, 0);
  await app.close();
});
