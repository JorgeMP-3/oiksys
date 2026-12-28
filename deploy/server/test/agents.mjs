// The door for agents, with the real programs. Run only on a disposable lab host with the door open and the owner's
// invitation unused: docs/install.md, "Rehearse the door for agents". It never prints a link, a code or a token.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const STATE = "/var/lib/oiksys", AUTHORITY = STATE + "/caddy/caddy/pki/authorities/local/root.crt";
const settings = JSON.parse(await readFile(STATE + "/settings.json", "utf8"));
assert.equal(settings.LAB, "1");
const portal = "https://" + settings.PORTAL, login = "https://" + settings.LOGIN;
const door = "https://" + settings.AGENTS, NAME = "workshop";

export const cli = (...args) => execFileSync("deploy/server/oiksys", args, { stdio: "pipe", encoding: "utf8" });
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

export async function signIn(page, email) {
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
  await page.waitForURL(url => url.origin === portal && !url.pathname.startsWith("/auth/"));
}

export async function enroll(browser, email) {
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, locale: "es-ES", viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(20000);
  const person = { password: randomBytes(24).toString("base64url") };
  page.on("response", async r => {
    if (!r.url().startsWith(login) || !r.url().includes("/executor/")) return;
    const value = await r.json().catch(() => null);
    if (value?.config_url) person.seed = new URL(value.config_url).searchParams.get("secret");
  });
  secrets.set(email, person);
  await page.goto(await invitation(email));
  await submit(page);
  const passwords = page.locator('input[type="password"]:visible');
  await passwords.first().fill(person.password);
  await passwords.nth(1).fill(person.password);
  await submit(page);
  const otp = page.locator('input[autocomplete="one-time-code"]:visible, input[name="code"]:visible');
  await otp.first().waitFor();
  await otp.first().fill(code(person.seed));
  await submit(page);
  await page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible').first().waitFor();
  await signIn(page, email);
  return page;
}

// What the person does when a program asks to connect: read who asks and press «Conectar».
export async function approve(page, address, areas = {}) {
  assert.ok(address.startsWith(door + "/oauth/authorize?"));
  const tab = await page.context().newPage();
  try {
    await tab.goto(address);
    await tab.locator('button[value="allow"]').waitFor();
    assert.equal(new URL(tab.url()).origin, door);
    assert.ok(!tab.url().includes("assertion"));
    for (const [area, level] of Object.entries(areas)) await tab.locator("select#" + area).selectOption(level);
    const text = await tab.locator(".page").innerText();
    await tab.locator('button[value="allow"]').click();
    await tab.waitForURL(url => url.origin !== door, { timeout: 15000 }).catch(() => {});
    return { text, back: tab.url() };
  } finally { await tab.close(); }
}

// ---- A model that only says «call whoami», for the real programs to work without an account

export async function scriptedModel() {
  const seen = [], tools = new Set();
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
    const whoami = all.find(tool => tool.name?.endsWith("whoami"));
    if (request.url.startsWith("/v1/messages") && !request.url.includes("count_tokens")) {
      const answers = (Array.isArray(body.messages.at(-1)?.content) ? body.messages.at(-1).content : []).filter(part => part.type === "tool_result");
      seen.push(...answers.map(part => JSON.stringify(part.content)));
      const block = !answers.length && whoami ? { type: "tool_use", id: "toolu_1", name: whoami.name, input: {} } : { type: "text", text: "" };
      const message = { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } };
      return events([{ type: "message_start", message }, { type: "content_block_start", index: 0, content_block: block },
        { type: "content_block_delta", index: 0, delta: block.type === "text" ? { type: "text_delta", text: "Hecho." } : { type: "input_json_delta", partial_json: "{}" } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: block.type === "text" ? "end_turn" : "tool_use" }, usage: { output_tokens: 1 } }, { type: "message_stop" }]);
    }
    if (request.url.startsWith("/v1/responses")) {
      const answers = (body.input ?? []).filter(item => item.type === "function_call_output");
      seen.push(...answers.map(item => JSON.stringify(item.output)));
      const item = !answers.length && whoami
        ? { type: "function_call", id: "fc_1", call_id: "call_1", name: whoami.name, ...(whoami.namespace ? { namespace: whoami.namespace } : {}), arguments: "{}" }
        : { type: "message", id: "m_1", role: "assistant", content: [{ type: "output_text", text: "Hecho." }] };
      return events([{ type: "response.created", response: { id: "r_1" } }, { type: "response.output_item.done", output_index: 0, item },
        { type: "response.completed", response: { id: "r_1", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }]);
    }
    response.writeHead(request.url.includes("count_tokens") ? 200 : 404, { "content-type": "application/json" }).end('{"input_tokens":1}');
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  return { port: server.address().port, tools, take: () => seen.splice(0), close: () => server.close() };
}

// ---- The real programs, each with an empty configuration of its own

const authority = settings.PORTAL.includes(":") ? {} : { NODE_EXTRA_CA_CERTS: AUTHORITY, SSL_CERT_FILE: AUTHORITY };
const basic = home => ({ PATH: process.env.PATH, HOME: home, TERM: "dumb", LANG: "C.UTF-8", ...authority });
const kinds = {
  claude: {
    env: home => ({ ...basic(home), CLAUDE_CONFIG_DIR: home, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }),
    add: ["mcp", "add", "--scope", "user", "--transport", "http", NAME, door + "/mcp"],
    login: ["mcp", "login", NAME],
    logout: ["mcp", "logout", NAME],
    turn: model => ({ args: ["-p", "¿Quién soy en la empresa?", "--allowedTools", "mcp__" + NAME + "__whoami"],
      env: { ANTHROPIC_BASE_URL: "http://127.0.0.1:" + model.port, ANTHROPIC_API_KEY: "invented", ENABLE_TOOL_SEARCH: "false" } }),
  },
  codex: {
    env: home => ({ ...basic(home), CODEX_HOME: home }),
    add: ["mcp", "add", NAME, "--url", door + "/mcp"],
    login: ["mcp", "login", NAME],
    logout: ["mcp", "logout", NAME],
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
  start(args, extra = {}) {
    const child = spawn(this.path, args, { cwd: this.home, env: { ...this.env(this.home), BROWSER: "/bin/true", ...extra }, stdio: ["pipe", "pipe", "pipe"] });
    const run = { child, output: "" };
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { run.output += chunk; });
    run.end = new Promise(done => child.on("close", status => done({ status, output: clean(run.output) })));
    const limit = setTimeout(() => child.kill("SIGKILL"), 90000);
    run.end.then(() => clearTimeout(limit));
    return run;
  }
  // The address the program prints is opened in the browser of the person, on this same machine.
  async connect(page, areas) {
    let run = this.start(this.add);
    const address = () => clean(run.output).match(/https:\/\/\S+\/oauth\/authorize\?\S+/)?.[0];
    // Codex signs in by itself when it adds a server that asks for it. Claude Code waits to be told.
    if (this.kind === "claude") { run.child.stdin.end(); await run.end; run = this.start(this.login); }
    for (let i = 0; i < 100 && !address() && run.child.exitCode === null; i++) await wait(200);
    if (!address()) { const { output } = await run.end; throw Error(this.kind + " gave no address: " + output.slice(0, 600)); }
    const consent = await approve(page, address(), areas);
    const { status, output } = await run.end;
    return { status, consent: consent.text, says: output.replace(/https:\/\/\S+/g, "(address)").trim() };
  }
  // The answer is what the program itself hands over to the model after calling the tool.
  async ask(model) {
    const { args, env } = this.turn(model);
    const run = this.start(args, env);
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
  async connect(page, areas = { mcp: "read" }) {
    const back = "http://127.0.0.1:9/callback", verifier = randomBytes(32).toString("base64url");
    const { value } = await this.post("/oauth/register", JSON.stringify({ client_name: this.name, redirect_uris: [back],
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), { "content-type": "application/json" });
    this.id = value.client_id;
    const query = new URLSearchParams({ response_type: "code", client_id: this.id, redirect_uri: back, state: randomBytes(16).toString("hex"),
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource: door + "/mcp" });
    let code;
    await page.context().route("http://127.0.0.1:9/**", route => { code = new URL(route.request().url()).searchParams.get("code"); return route.fulfill({ body: "ok" }); });
    await approve(page, door + "/oauth/authorize?" + query, areas);
    assert.ok(code, "No code came back");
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

export { chromium, sql, portal, login, door, settings, wait, existsSync, writeFile };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The sequence goes here once every part has been seen working.
}
