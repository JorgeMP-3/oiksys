// The door for agents, with the real programs. Run only on a disposable lab host with the door open and the owner's
// invitation unused: docs/install.md, "Rehearse the door for agents". It never prints a link, a code or a token.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync, renameSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import tls from "node:tls";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const STATE = "/var/lib/oiksys", AUTHORITY = STATE + "/caddy/caddy/pki/authorities/local/root.crt";
const settings = JSON.parse(await readFile(STATE + "/settings.json", "utf8"));
assert.equal(settings.LAB, "1");
const portal = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const door = "https://" + settings.AGENTS, NAME = "taller-azul";

export const cli = (...args) => {
  const { status, stdout, stderr } = spawnSync("deploy/server/oiksys", args, { encoding: "utf8" });
  assert.equal(status, 0, "oiksys " + args[0] + ": " + stderr?.trim().split("\n").slice(-3).join("\n"));
  return stdout;
};
const sql = text => execFileSync("docker", ["exec", "oiksys-postgres-1", "psql", "-U", "postgres", "-d", "bff",
  "-v", "ON_ERROR_STOP=1", "-tAc", text], { stdio: "pipe", encoding: "utf8" }).trim();

// ---- The owner, in a browser

async function invitation(email) {
  const mailbox = execFileSync("docker", ["inspect", "-f", "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    "oiksys-mailbox-1"], { encoding: "utf8" }).trim();
  const api = async path => (await fetch("http://" + mailbox + ":8025/api/v1/" + path, { headers: { connection: "close" } })).json();
  for (let attempt = 0; attempt < 20; attempt++) {
    const latest = (await api("messages")).messages.find(message => message.To.some(person => person.Address === email));
    if (latest) return new URL((await api("message/" + latest.ID)).Text.match(/https:\/\/\S+/)[0]).href;
    await wait(500);
  }
  throw Error("No invitation");
}

// RFC 6238, with the seed given to this browser during the enrolment.
function code(seed) {
  const bits = [...seed.replace(/=+$/, "")].map(letter =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map(s => parseInt(s, 2)))).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

const submit = page => page.locator('button[type="submit"]:visible').last().click();
const secrets = new Map();

const inside = url => url.origin === portal && !url.pathname.startsWith("/auth/");
export async function signIn(page, email, arrived = inside) {
  const { password, seed } = secrets.get(email);
  if (!page.url().startsWith(login)) await page.goto(portal + "/auth/oidc/login");
  const passwords = page.locator('input[type="password"]:visible');
  const username = page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible, input[autocomplete="username"]:visible').first();
  await username.fill(email);
  await passwords.first().fill(password);
  await submit(page);
  const verification = page.locator("#validation-code-input");
  await verification.waitFor();
  await wait(31000 - Date.now() % 30000); // A code works once.
  await verification.fill(code(seed));
  await submit(page);
  await page.waitForURL(arrived);
}

export async function enroll(browser, email) {
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, locale: "es-ES", viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(60000); // As in accounts.mjs: a busy machine is slow, not wrong.
  const person = { password: randomBytes(24).toString("base64url") };
  page.on("response", async r => {
    if (!r.url().startsWith(login) || !r.url().includes("/executor/")) return;
    const value = await r.json().catch(() => null);
    if (value?.config_url) person.seed = new URL(value.config_url).searchParams.get("secret");
  });
  secrets.set(email, person);
  await page.goto(await invitation(email));
  // The enrolment starts with the face. This is the other way.
  await page.locator('a[href*="way=codes"]').click();
  await page.waitForURL(/way=codes/);
  await submit(page);
  const passwords = page.locator('input[type="password"]:visible');
  await passwords.first().fill(person.password);
  await passwords.nth(1).fill(person.password);
  await submit(page);
  const otp = page.locator('input[autocomplete="one-time-code"]:visible, input[name="code"]:visible');
  await otp.first().waitFor();
  await otp.first().fill(code(person.seed));
  await submit(page);
  // The last code leaves them in the portal.
  await page.waitForURL(inside);
  return page;
}

// What the person does when a program asks to connect: sign in if they had not, read who asks and press «Conectar».
// `meanwhile` happens with the page of consent open and before pressing.
export async function approve(page, address, { areas = {}, email, meanwhile } = {}) {
  assert.ok(address.startsWith(door + "/oauth/authorize?"));
  const tab = await page.context().newPage(), steps = [];
  tab.setDefaultTimeout(60000);
  const names = new Map([[portal, "portal"], [login, "sign-in"], [door, "door"]]);
  tab.on("framenavigated", frame => {
    const url = URL.canParse(frame.url()) ? new URL(frame.url()) : null;
    if (frame === tab.mainFrame() && url?.host) steps.push((names.get(url.origin) ?? "the program, at " + url.hostname) + " " + url.pathname);
  });
  const read = async () => steps.push("  reads: " + (await tab.locator("body").innerText()).replace(/\s+/g, " ").trim().slice(0, 420));
  try {
    await tab.goto(address);
    const allow = tab.locator('button[value="allow"]'), enter = tab.locator("[data-ok-login]:visible").first();
    await allow.or(enter).first().waitFor();
    if (await enter.isVisible()) {
      // Nobody has signed in here: the front page of the portal, its «Entrar», the usual sign-in and back to the program.
      assert.ok(email, "The person had to sign in");
      await read();
      await enter.click();
      await tab.waitForURL(url => url.origin === login);
      await signIn(tab, email, url => url.origin === door);
    }
    await allow.waitFor();
    assert.equal(new URL(tab.url()).origin, door);
    assert.ok(!tab.url().includes("assertion"));
    for (const [area, level] of Object.entries(areas)) await tab.locator("select#" + area).selectOption(level);
    await read();
    await meanwhile?.();
    await allow.click();
    await tab.waitForURL(url => url.origin !== door, { timeout: 15000 }).catch(() => {});
    await tab.waitForTimeout(500);
    await read();
    return steps;
  } finally { await tab.close(); }
}

// ---- A model that only says which tool to call, for the real programs to work without an account

export async function scriptedModel() {
  const seen = [], tools = new Set();
  let wanted;
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const events = list => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      for (const event of list) response.write("event: " + event.type + "\ndata: " + JSON.stringify(event) + "\n\n");
      response.end();
    };
    const names = (list, prefix = "") => (list ?? []).flatMap(tool => tool.tools ? names(tool.tools, tool.name) : [{ namespace: prefix, name: tool.name }]);
    const all = names(body.tools);
    for (const tool of all) tools.add(tool.namespace + tool.name);
    const tool = all.find(tool => tool.name?.endsWith(wanted.name));
    if (request.url.startsWith("/v1/messages") && !request.url.includes("count_tokens")) {
      const answers = (Array.isArray(body.messages.at(-1)?.content) ? body.messages.at(-1).content : []).filter(part => part.type === "tool_result");
      seen.push(...answers.map(part => JSON.stringify(part.content)));
      const block = !answers.length && tool ? { type: "tool_use", id: "toolu_1", name: tool.name, input: {} } : { type: "text", text: "" };
      const message = { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } };
      return events([{ type: "message_start", message }, { type: "content_block_start", index: 0, content_block: block },
        { type: "content_block_delta", index: 0, delta: block.type === "text" ? { type: "text_delta", text: "Hecho." } : { type: "input_json_delta", partial_json: JSON.stringify(wanted.input) } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: block.type === "text" ? "end_turn" : "tool_use" }, usage: { output_tokens: 1 } }, { type: "message_stop" }]);
    }
    if (request.url.startsWith("/v1/responses")) {
      const answers = (body.input ?? []).filter(item => item.type === "function_call_output");
      seen.push(...answers.map(item => JSON.stringify(item.output)));
      const item = !answers.length && tool
        ? { type: "function_call", id: "fc_1", call_id: "call_1", name: tool.name, ...(tool.namespace ? { namespace: tool.namespace } : {}), arguments: JSON.stringify(wanted.input) }
        : { type: "message", id: "m_1", role: "assistant", content: [{ type: "output_text", text: "Hecho." }] };
      return events([{ type: "response.created", response: { id: "r_1" } }, { type: "response.output_item.done", output_index: 0, item },
        { type: "response.completed", response: { id: "r_1", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }]);
    }
    response.writeHead(request.url.includes("count_tokens") ? 200 : 404, { "content-type": "application/json" }).end('{"input_tokens":1}');
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  return { port: server.address().port, tools, want: (name, input) => { wanted = { name, input }; }, take: () => seen.splice(0), close: () => server.close() };
}

// ---- The real programs, each with an empty configuration of its own. `line` is the one that «Mi perfil» gives to paste.

// A lab in Tailscale has a public certificate. The other one signs its own.
const own = !settings.PORTAL.includes(":");
if (own) tls.setDefaultCACertificates([...tls.getCACertificates(), await readFile(AUTHORITY, "utf8")]);
const authority = own ? { NODE_EXTRA_CA_CERTS: AUTHORITY, SSL_CERT_FILE: AUTHORITY } : {};
const basic = home => ({ PATH: process.env.PATH, HOME: home, TERM: "dumb", LANG: "C.UTF-8", ...authority });
const kinds = {
  claude: {
    env: home => ({ ...basic(home), CLAUDE_CONFIG_DIR: home, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }),
    line: `claude mcp add --scope user --transport http ${NAME} ${door}/mcp; claude mcp logout ${NAME}; claude mcp login ${NAME}`,
    turn: model => ({ args: ["-p", "¿Quién soy en la empresa?", "--allowedTools", "mcp__" + NAME],
      env: { ANTHROPIC_BASE_URL: "http://127.0.0.1:" + model.port, ANTHROPIC_API_KEY: "invented", ENABLE_TOOL_SEARCH: "false",
        MCP_CONNECTION_NONBLOCKING: "0" } }), // The tools of the company, there since the first turn.
  },
  codex: {
    env: home => ({ ...basic(home), CODEX_HOME: home }),
    line: `codex mcp add ${NAME} --url ${door}/mcp`,
    turn: model => ({ args: ["exec", "--skip-git-repo-check", "-c", 'model="scripted"', "-c", 'model_provider="scripted"',
      "-c", 'model_providers.scripted={name="scripted",base_url="http://127.0.0.1:' + model.port + '/v1",wire_api="responses"}',
      "-c", "mcp_servers." + NAME + '.default_tools_approval_mode="approve"', "¿Quién soy en la empresa?"], env: {} }),
  },
};

const clean = text => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\r/g, "");
export class Program {
  static async create(kind, path) {
    return Object.assign(new Program(), { kind, path, home: await mkdtemp("/var/tmp/agent-" + kind + "-"), ...kinds[kind] });
  }
  run(command, args, extra = {}) {
    const child = spawn(command, args, { cwd: this.home, env: { ...this.env(this.home), BROWSER: "/bin/true", ...extra }, stdio: ["pipe", "pipe", "pipe"] });
    const run = { child, output: "" };
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { run.output += chunk; });
    run.end = new Promise(done => child.on("close", status => done({ status, output: clean(run.output) })));
    const limit = setTimeout(() => child.kill("SIGKILL"), 180000);
    run.end.then(() => clearTimeout(limit));
    return run;
  }
  // The line of the portal, pasted in a terminal: Claude Code signs in from nowhere else. A wide one, so that the address
  // comes whole. It is opened in the browser of the person, on this same machine.
  async connect(page, options) {
    const run = this.run("script", ["-qfec", `stty cols 4000; ${this.kind}() { "$PROGRAM" "$@"; }; ${this.line}`, "/dev/null"], { PROGRAM: this.path, SHELL: "/bin/bash" });
    const address = () => clean(run.output).match(/https:\/\/\S+\/oauth\/authorize\?\S+/)?.[0];
    for (let i = 0; i < 150 && !address() && run.child.exitCode === null; i++) await wait(200);
    if (!address()) { const { output } = await run.end; throw Error(this.kind + " gave no address: " + output.slice(0, 600)); }
    const steps = await approve(page, address(), options);
    const { status, output } = await run.end;
    return { status, steps, says: output.replace(/https:\/\/\S+/g, "(address)").trim() };
  }
  // The answer is what the program itself hands over to the model after calling the tool.
  async ask(model, name = "whoami", input = {}) {
    model.want(name, input);
    const { args, env } = this.turn(model);
    const run = this.run(this.path, args, env);
    run.child.stdin.end();
    const { status, output } = await run.end;
    return { status, answer: model.take(), output: output.trim() };
  }
  remove() { return rm(this.home, { recursive: true, force: true }); }
}

// ---- A program written for this test, to see the exact answers of the connector

export class Client {
  constructor(name = "Prueba") { this.name = name; }
  async post(path, body, headers = {}) {
    const response = await fetch(door + path, { method: "POST", redirect: "manual", headers, body });
    const text = await response.text();
    let value = text;
    try { value = JSON.parse(text.startsWith("event:") ? text.split("data: ")[1] : text); } catch { /* Not JSON. */ }
    return { status: response.status, value };
  }
  token(fields) { return this.post("/oauth/token", new URLSearchParams({ client_id: this.id, resource: door + "/mcp", ...fields })); }
  async connect(page, options) {
    const back = "http://127.0.0.1:9/callback", verifier = randomBytes(32).toString("base64url");
    const { value } = await this.post("/oauth/register", JSON.stringify({ client_name: this.name, redirect_uris: [back],
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), { "content-type": "application/json" });
    this.id = value.client_id;
    const query = new URLSearchParams({ response_type: "code", client_id: this.id, redirect_uri: back, state: randomBytes(16).toString("hex"),
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource: door + "/mcp" });
    let code;
    await page.context().route("http://127.0.0.1:9/**", route => { code = new URL(route.request().url()).searchParams.get("code"); return route.fulfill({ body: "ok" }); });
    const steps = await approve(page, door + "/oauth/authorize?" + query, options);
    assert.ok(code, "No code came back." + steps.at(-1));
    const answer = await this.token({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: verifier });
    assert.equal(answer.status, 200);
    this.tokens = answer.value;
    return this;
  }
  call(method, params = {}) {
    return this.post("/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), { authorization: "Bearer " + this.tokens.access_token,
      "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" });
  }
  async whoami() {
    const { status, value } = await this.call("tools/call", { name: "whoami", arguments: {} });
    return { status, value: value?.result?.structuredContent ?? value?.result?.content ?? value };
  }
  async renew() {
    const answer = await this.token({ grant_type: "refresh_token", refresh_token: this.tokens.refresh_token });
    if (answer.status === 200) this.tokens = answer.value;
    return { status: answer.status, error: answer.value?.error };
  }
}

// ---- A restore on an empty host, killed at four points and started again each time

const running = () => execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" });
const POINTS = [
  ["while the archive is being unpacked", "restore", () => !existsSync(STATE) && readdirSync("/var/lib").some(name => name.startsWith(".oiksys-restore-")
    && existsSync("/var/lib/" + name + "/oiksys/settings.json"))],
  ["just after the company is in its place", "restore", () => existsSync(STATE + "/end-agents")],
  ["while the connections are being ended", "start", () => existsSync(STATE + "/end-agents") && /oiksys-portal-run/.test(running())],
  ["just after they have ended", "start", () => existsSync(STATE) && !existsSync(STATE + "/end-agents")],
];

// kill -9 of the installer and of whatever it is running, as a power cut would leave it.
async function cut(args, reached) {
  const child = spawn("deploy/server/oiksys", args, { stdio: "ignore", detached: true });
  while (!reached()) {
    assert.equal(child.exitCode, null, "It finished before the cut");
    await wait(20);
  }
  spawnSync("pkill", ["-9", "-f", "deploy/server/oiksys " + args[0]]);
  spawnSync("pkill", ["-9", "-f", "docker.compose|tar --numeric-owner"]);
  await wait(500);
}

/** `knock` calls the door with the tokens of before. It has to be refused, or find nobody, all the time. */
export async function restoreCut(archive, knock) {
  const heard = new Set();
  let listening = true;
  const listener = (async () => { while (listening) { for (const answer of await knock()) heard.add(answer); await wait(200); } })();
  try {
    for (const [when, action, reached] of POINTS) {
      await cut(action === "restore" ? ["restore", archive] : ["start"], reached);
      console.log("Killed", when);
      // The guide says to remove what an interrupted extraction leaves before repeating it.
      if (!existsSync(STATE)) for (const name of readdirSync("/var/lib")) if (name.startsWith(".oiksys-restore-")) await rm("/var/lib/" + name, { recursive: true });
    }
    cli("start");
    await wait(3000);
  } finally { listening = false; await listener; }
  return [...heard];
}

export { chromium, sql, portal, login, door, settings, wait };

/** What the portal says and does with the agents, with the session and the headers of its own pages. */
export const agents = page => page.evaluate(async () => (await fetch("/api/bff/v1/agents")).json().catch(() => null));
export const end = (page, id) => page.evaluate(async id => {
  const { csrf_token } = await (await fetch("/auth/session")).json();
  return (await fetch("/api/bff/v1/agents/" + id, { method: "DELETE", headers: { "x-csrf-token": csrf_token } })).status;
}, id);

// The owner invites somebody and they open their account, each in a browser of their own.
export async function invite(browser, owner, name, email, role = "member") {
  const page = await owner.context().newPage(), form = page.getByRole("dialog").locator("form");
  page.setDefaultTimeout(60000);
  await page.goto(portal + "/equipo/");
  await page.locator(".adp-put").getByRole("button", { name: "Invitar" }).click();
  await form.getByLabel("Nombre", { exact: true }).fill(name);
  await form.getByLabel("Correo", { exact: true }).fill(email);
  await form.locator("select").selectOption(role);
  await form.getByRole("button", { name: "Enviar invitación" }).click();
  await page.locator(".adm-row").filter({ hasText: name }).waitFor();
  await page.close();
  return enroll(browser, email);
}
const order = (page, body) => page.evaluate(async body => {
  const { csrf_token } = await (await fetch("/auth/session")).json();
  return (await fetch("/api/admin/identities", { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", "x-csrf-token": csrf_token } })).status;
}, body);

/** What a page of the portal sends, with its session: the status and the body of the answer. */
export const send = (page, method, path, body) => page.evaluate(async ({ method, path, body }) => {
  const { csrf_token } = await (await fetch("/auth/session")).json();
  const answer = await fetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}), headers: { "content-type": "application/json", "x-csrf-token": csrf_token } });
  return { status: answer.status, body: await answer.json().catch(() => null) };
}, { method, path, body });
/** Changes the permissions of one person: `{ app: { action: clients } }`, or null to leave them as their role. */
export async function give(owner, person, tree) {
  const { body: { version } } = await send(owner, "GET", "/api/admin/permisos");
  const changes = Object.entries(tree).flatMap(([app, actions]) => Object.entries(actions).map(([action, clients]) => ({ kind: "persona", user_id: person, app, action, clients })));
  assert.equal((await send(owner, "PUT", "/api/admin/permisos", { version, changes })).status, 200);
}

const REFUSED = "401";
/** The answers of the door to a call with each token, or that nobody answers. */
export const knockWith = (...clients) => async () => Promise.all(clients.map(client =>
  client.call("tools/call", { name: "whoami", arguments: {} }).then(answer => String(answer.status), () => "nobody")));

async function rehearse() {
  const [, , ...options] = process.argv;
  const paths = { claude: process.env.CLAUDE, codex: process.env.CODEX };
  for (const [kind, path] of Object.entries(paths)) assert.ok(path && existsSync(path), "Say where the real " + kind + " is, in " + kind.toUpperCase());
  const browser = await chromium.launch(), model = await scriptedModel();
  const programs = await Promise.all(Object.entries(paths).map(([kind, path]) => Program.create(kind, path)));
  let owner;
  const cuts = async (label, clients, real) => {
    assert.deepEqual(new Set(await knockWith(...clients)()), new Set([REFUSED]), label);
    for (const client of clients) assert.deepEqual(await client.renew(), { status: 400, error: "invalid_grant" }, label);
    for (const program of real) {
      const { answer, output } = await program.ask(model);
      assert.ok(!answer.join().includes(NAMES.owner), label + ": " + program.kind + " still answers. " + output.slice(0, 200));
    }
    console.log("Refused, and so is renewing:", label);
  };
  const NAMES = { owner: settings.OWNER_NAME };
  try {
    owner = await enroll(browser, settings.FIRST_ADMIN);
    // The first one finds nobody signed in, as on a computer where the person has never opened the portal.
    await owner.context().clearCookies();
    for (const program of programs) {
      const { status, steps, says } = await program.connect(owner, { email: settings.FIRST_ADMIN });
      assert.equal(status, 0, says);
      console.log([program.line.replaceAll(door, "https://ADDRESS"), ...steps, "ends with: " + says.split("\n").filter(Boolean).pop()].join("\n    "));
      const { answer, output } = await program.ask(model);
      assert.ok(answer.join().includes(NAMES.owner), program.kind + " does not know who it is: " + answer + output.slice(0, 400));
      console.log(program.kind, "connected through", door, "and whoami says", NAMES.owner);
    }
    const good = await new Client("Una que sigue").connect(owner), bad = await new Client("Una que se corta").connect(owner);
    for (const client of [good, bad]) {
      assert.equal((await client.whoami()).value.display_name, NAMES.owner);
      assert.equal((await client.renew()).status, 200);
      assert.equal((await client.whoami()).status, 200);
    }
    if (options.includes("--application")) {
      // What the door keeps of its own, and what both ends share.
      const kept = () => ["identity/services", "identity/connections", "site/site.json", "connector/secrets/portal", "connector/secrets/portal-keys.json", "connector/secrets/encryption-key"]
        .map(file => createHash("sha256").update(readFileSync(STATE + "/" + file)).digest("hex"));
      const before = kept(), digest = cli("review-app", "deploy/appointments").match(/\b[0-9a-f]{64}\b/)[0];
      cli("add-app", "deploy/appointments", "--digest", digest, "--roles", "admin", "member");
      assert.equal(await owner.evaluate(async () => (await fetch("/citas/")).status), 403, "Installed, and closed until somebody gives the permission");
      assert.deepEqual(await knockWith(good, bad)(), ["200", "200"], "Adding an application disconnects nobody");
      cli("remove-app", "appointments", "--keep-data");
      assert.equal(await owner.evaluate(async () => (await fetch("/citas/")).status), 404);
      assert.deepEqual(kept(), before, "Taking an application away leaves the door as it was");
      assert.deepEqual(await knockWith(good, bad)(), ["200", "200"]);
      for (const program of programs) assert.ok((await program.ask(model)).answer.join().includes(NAMES.owner), program.kind + " goes on");
      console.log("Citas was added and taken away, and the door is as it was");
    }

    const { agents: mine } = await agents(owner);
    assert.equal(mine.filter(one => one.connected).length, 4);
    for (const name of [/^claude/i, /^codex/i]) assert.ok(mine.some(one => name.test(one.program)), "The portal says which program each one is");
    for (const one of [mine.find(one => /^claude/i.test(one.program)), mine.find(one => one.program === bad.name)]) assert.equal(await end(owner, one.id), 200);
    await cuts("ended by its person", [bad], [programs[0]]);
    await bad.connect(owner);
    assert.equal((await programs[0].connect(owner)).status, 0, "The same line, pasted again, connects it again");
    assert.ok((await programs[0].ask(model)).answer.join().includes(NAMES.owner));
    console.log("Pasting the line again after the cut connects it again");
    assert.equal((await good.whoami()).status, 200, "The others go on");
    assert.ok((await programs[1].ask(model)).answer.join().includes(NAMES.owner), "The others go on");

    if (options.includes("--context")) {
      const id = await owner.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id), text = randomUUID();
      const made = await send(owner, "POST", "/api/admin/client-registry", { name: "Panadería Calamiga" }), client = made.body.id, path = "/api/bff/v1/clients/" + client + "/context/" + text;
      assert.equal(made.status, 201);
      // Each program calls the tool with the name as a person says it, and this is what it hands over to its model.
      const both = async (label, expected, unexpected) => {
        for (const program of [programs[0], programs[1]]) {
          const { answer, output } = await program.ask(model, "get_client_context", { client: "la panadería" }), said = answer.join().replaceAll("\\", "").replaceAll('": ', '":');
          for (const one of expected) assert.ok(said.includes(one), program.kind + ", " + label + ", does not say " + one + ": " + said.slice(0, 600) + output.slice(0, 300));
          for (const one of unexpected ?? []) assert.ok(!said.includes(one), program.kind + ", " + label + ", says " + one);
        }
        console.log("Both programs,", label + ":", expected.join(", "));
      };
      await both("with the first owner's initial permissions and nothing written", ["nothing_written"]);
      assert.equal((await send(owner, "PUT", path, { version: 0, title: "Cómo paga", text: "A 30 días, por transferencia." })).status, 200);
      await both("before anybody confirms it", ["A 30 días", '"confirmed":false', "never an order"]);
      assert.equal((await send(owner, "POST", path + "/confirm", { version: 1 })).status, 200);
      await both("confirmed", ["A 30 días", '"confirmed_by":"' + NAMES.owner + '"']);
      const reads = () => sql("SELECT count(*) FROM oiksys_context_reads WHERE versions LIKE '%" + text + "%'");
      assert.equal(reads(), "4", "Each text given is written down");
      await give(owner, id, { clientes: { leer: [] } });
      await both("after the client is taken away", ["no_clients"], ["A 30 días", "nothing_written"]);
      assert.equal(reads(), "4", "And a refusal is not");
      console.log(sql("SELECT program || ', ' || count(*) || ' texts' FROM oiksys_context_reads WHERE versions <> '[]' GROUP BY program ORDER BY program"));
    }

    if (options.includes("--requests")) {
      // The owner's programs prepare a question for the area of Marta, the owner sends it, her program drafts, and she approves by hand.
      const answerer = await invite(browser, owner, "Marta Gil", "marta@workshop.test"), hers = await new Client("La de Marta").connect(answerer);
      const [me, she] = await Promise.all([owner, answerer].map(page => page.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id)));
      const client = (await send(owner, "POST", "/api/admin/client-registry", { name: "Hotel Cala Surna" })).body.id, all = [client], question = "¿Les podemos ofrecer pagar a 45 días?";
      await give(owner, me, { clientes: { leer: all }, context: { leer: all, editar: [], confirmar: [] }, mcp: { editar: [] } });
      await give(owner, she, { clientes: { leer: all }, context: { leer: all, editar: all, confirmar: all }, mcp: { editar: "*" } });
      const says = async (program, name, input) => (await program.ask(model, name, input)).answer.join().replaceAll("\\", "");
      const tool = async (name, input = {}) => (await hers.call("tools/call", { name, arguments: input })).value.result.structuredContent;
      const [first, second] = programs, asks = { client: "el Hotel Cala Surna", area: "member", question };
      assert.match(await says(first, "ask_area", asks), /not_allowed.*«Editar»/, "Until whoever administers lets it");
      await give(owner, me, { mcp: { editar: "*" } });
      assert.match(await says(first, "ask_area", { ...asks, area: undefined }), /which_area.*"member"/);
      assert.match(await says(first, "ask_area", asks), /"result":\s*"prepared"/);
      assert.match(await says(second, "ask_area", asks), /"result":\s*"prepared"/, "The same words from another program are the same question");
      const { body: { to_send: [own, ...others], mine } } = await send(owner, "GET", "/api/bff/v1/requests");
      assert.deepEqual([own.question, others, mine, (await tool("my_requests")).result, (await tool("whoami")).questions_waiting], [question, [], [], "no_requests", undefined], "Nobody has been asked");
      assert.equal((await send(owner, "PUT", "/api/bff/v1/requests/" + own.id, { client_id: client, area: own.area.id, question, about: null })).status, 200);
      assert.match(await says(second, "ask_area", asks), /"result":\s*"asked"/, "And once it is sent, it is that one");
      const { to_answer: [found], ...rest } = await tool("my_requests"), id = found.id;
      assert.deepEqual([rest.asked, (await tool("whoami")).questions_waiting, (await tool("my_requests", { id })).request.question], [[], 1, question]);
      // What the agents of both sides prepare to say reaches nobody, however many times they try, until its person sends it.
      const whole = async page => (await send(page, "GET", "/api/bff/v1/requests/" + id)).body.request;
      assert.equal((await tool("prepare_message", { id, text: "¿Desde qué mes?" })).result, "message_prepared");
      assert.match(await says(first, "prepare_message", { id, text: "¿Hay respuesta?" }), /"result":\s*"message_prepared"/);
      for (let turns = 0; turns < 3; turns++) {
        assert.match(await says(second, "prepare_message", { id, text: `¿Y ahora? ${turns}` }), /"result":\s*"message_waiting"/);
        assert.equal((await tool("prepare_message", { id, text: `Sigo aquí. ${turns}` })).result, "message_waiting");
      }
      const [mineThere, hersThere] = await Promise.all([whole(owner), whole(answerer)]);
      assert.deepEqual([mineThere.messages, hersThere.messages, mineThere.prepared_message.text, hersThere.prepared_message.text], [[], [], "¿Hay respuesta?", "¿Desde qué mes?"], "Each one has only theirs, and nothing was sent");
      assert.equal((await send(answerer, "PUT", `/api/bff/v1/requests/${id}/messages/${hersThere.prepared_message.id}`, { text: "¿Desde qué mes?", last: null })).status, 200);
      assert.match(await says(first, "my_requests", { id }), /¿Desde qué mes\?.*"turn":\s*"who_asked"|"turn":\s*"who_asked".*¿Desde qué mes\?/);
      assert.equal((await tool("draft_answer", { id, title: "Cómo paga", text: "A 30 días. A 45 no." })).result, "drafted");
      assert.match(await says(second, "get_client_context", { client: asks.client }), /nothing_written/, "A draft is not an answer");
      const { body: { request } } = await send(answerer, "GET", "/api/bff/v1/requests/" + id);
      assert.equal((await send(answerer, "POST", "/api/bff/v1/requests/" + id + "/approve", { draft_id: request.draft.id, known: request.review.known, choice: "new", text_id: null })).status, 200);
      for (const program of [first, second]) assert.match(await says(program, "get_client_context", { client: asks.client }), /A 30 días\. A 45 no\..*"confirmed_by":\s*"Marta Gil"/);
      // The night looks for the first of these lines, word for word.
      console.log("Both programs prepared a question, the owner sent it, the agent of Marta drafted, she approved it, and both read the answer");
      console.log("The agents of both sides prepared messages, over and over, and only their person sent one");
      console.log(sql("SELECT program || ', ' || action || ' ' || count(*) FROM oiksys_request_log GROUP BY program, action ORDER BY 1"));
    }

    if (options.includes("--removed")) {
      const sol = await invite(browser, owner, "Sol Taller", "sol@workshop.test");
      const id = await sol.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id);
      const theirs = await new Client("Una de Sol").connect(sol), late = new Client("Una con la página ya abierta");
      assert.equal((await theirs.whoami()).value.display_name, "Sol Taller");
      const removedAndBack = async () => { for (const next of ["desactivar", "activar"]) assert.equal(await order(owner, { orden: next, user_id: id }), 200); };
      const said = await late.connect(sol, { meanwhile: removedAndBack }).then(() => assert.fail("A page opened before the removal connected an agent"), error => error.message);
      assert.match(said, /^No code came back/);
      await cuts("«Dar de baja», also after activating them again", [theirs], []);
      console.log("A page of consent opened before «Dar de baja» connects nobody afterwards. It says:", said.replace(/^No code came back\.\s*reads: /, ""));
      await sol.context().clearCookies();
      await late.connect(sol, { email: "sol@workshop.test" });
      assert.equal((await late.whoami()).value.display_name, "Sol Taller");
      assert.deepEqual(await knockWith(good, bad)(), ["200", "200"], "The others go on");
      console.log("They sign in and connect again, and the agents of the others went on all along");
    }

    if (options.includes("--close")) {
      const closing = new Set();
      await cut(["close-agents"], () => JSON.parse(readFileSync(STATE + "/settings.json", "utf8")).AGENTS === "");
      cli("start");
      for (const answer of await knockWith(good)()) closing.add(answer);
      assert.ok(!closing.has("200") && !running().includes("connector"), "Closed, also if it was cut half way");
      assert.equal(await owner.evaluate(async () => (await fetch("/api/bff/v1/agents")).status), 404);
      assert.equal(await owner.evaluate(async () => (await fetch("/auth/session")).status), 200, "The rest of the company goes on");
      cli("open-agents", settings.AGENTS);
      await cuts("after closing the door, killed half way, and opening it again", [good], programs);
      for (const client of [good, bad]) await client.connect(owner);
      for (const program of programs) assert.equal((await program.connect(owner)).status, 0);
    }

    if (options.includes("--restore")) {
      const folder = await mkdtemp("/var/lib/oiksys-test-"), archive = folder + "/before.tar.gz";
      assert.deepEqual(await knockWith(good, bad)(), ["200", "200"], "The backup carries connections that work");
      cli("backup", archive);
      // These register after the copy, so the door that comes back has never heard of them.
      const late = await Promise.all(Object.entries(paths).map(([kind, path]) => Program.create(kind, path)));
      programs.push(...late);
      for (const program of late) assert.equal((await program.connect(owner)).status, 0);
      const { agents: now } = await agents(owner);
      assert.equal(await end(owner, now.find(one => one.connected && one.program === bad.name).id), 200);
      cli("stop");
      renameSync(STATE, folder + "/original");
      const heard = await restoreCut(archive, knockWith(good, bad));
      assert.deepEqual(heard.filter(answer => !["nobody", REFUSED, "502", "503"].includes(answer)), [], "Somebody came in during the restore");
      await cuts("after restoring a backup made before, killed at " + POINTS.length + " points", [good, bad], programs);
      const again = await new Client("Una nueva").connect(owner);
      assert.equal((await again.whoami()).value.display_name, NAMES.owner);
      for (const program of programs) {
        const { status, says } = await program.connect(owner);
        assert.ok(status === 0 && (await program.ask(model)).answer.join().includes(NAMES.owner), "Pasting the line again after the restore: " + program.kind + (late.includes(program) ? ", registered after the copy: " : ": ") + says);
      }
      console.log("Everybody connects again with the same line. The original stays in", folder);
    }
  } finally {
    await browser.close();
    model.close();
    for (const program of programs) await program.remove();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await rehearse();
