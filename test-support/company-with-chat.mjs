// A company just installed that also has Canales (test-support/agency/chat-card), or Slack (deploy/slack): the real portal and the real way out of a program
// with an MCP, with an invented program, and between them what the gateway of the standalone server does.
import { generateKeyPairSync, randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "../deploy/server/mcp-out/keep.mjs";
import { mcpOut } from "../deploy/server/mcp-out/mcp-out.mjs";
import { AGENTS, connector } from "./connected-agents.mjs";
import { CLIENT, inventedChat } from "./invented-chat.mjs";
import { applicationFor, inventedSlack } from "./invented-slack.mjs";
import { justInstalled } from "./just-installed.mjs";

const LIST = "/api/bff/v1/proposals", cardOf = (folder) => JSON.parse(readFileSync(new URL(`../${folder}/oiksys-modulo.json`, import.meta.url), "utf8"));
export const READ = "canales.channel@1", SAY = "canales.say@1", manifest = cardOf("test-support/agency/chat-card");
const CHAT = { APP: "canales", READ, SAY, PACKAGE: "test-support/agency/chat-card", MCP: "https://mcp.canales.example.test/mcp", SIGN_IN: ["https://canales.example.test"], invented: inventedChat, registered: () => CLIENT };
/** Slack, at its own addresses, with the card that the release brings. Whoever administers makes the application there with its manifest. */
export const SLACK = { APP: "slack", READ: "slack.channel@1", SAY: "slack.say@1", PACKAGE: "deploy/slack", MCP: "https://mcp.slack.com/mcp", SIGN_IN: ["https://slack.com"], invented: inventedSlack, registered: (chat, back) => chat.create(applicationFor(back)) };

export async function companyWithChat(t, options = {}, program = CHAT) {
  const { APP, READ, SAY, PACKAGE, MCP, SIGN_IN } = program, manifest = cardOf(PACKAGE), ours = `/api/${APP}/_key/`, KEY = new RegExp(`^/(?:api/)?${APP}/_key/`), ITS = new RegExp(`^/(?:api/)?${APP}(?:/|$)`), GATEWAY = `http://gateway-${APP}:8080`;
  const start = await justInstalled(t, { ...options, applications: [APP], packages: { [APP]: PACKAGE }, outside: { [APP]: MCP }, signIn: { [APP]: SIGN_IN } });
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs"), { applicationOf } = await import("../src/modules.mjs");
  return async ({ times, ...more } = {}) => {
    const chat = await program.invented(), wire = connector(), { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"], ["clave:" + APP]: ["team"] } });
    const [credential, secret] = [1, 2].map(() => randomBytes(40).toString("hex")), folder = mkdtempSync(join(tmpdir(), "company-chat-")), db = new DatabaseSync(":memory:");
    const keep = openKeep({ folder, db, credential, addresses: [MCP, ...SIGN_IN] }), went = [], lines = [];
    // The names of the program are of nobody. Whatever else is called is written down, and goes nowhere.
    const fetchImpl = (url, given) => { went.push(url); const known = [new URL(MCP).origin, ...SIGN_IN].find((name) => url.startsWith(name + "/")); return known ? fetch(chat.address + url.slice(known.length), given) : Promise.reject(Error("nobody accepted " + url)); };
    let way = null, portal;
    const out = createServer((req, res) => way(req, res));
    out.listen(0, "127.0.0.1");
    await once(out, "listening");
    const own = "http://127.0.0.1:" + out.address().port;
    async function serve(req, res, { url, base, cookie }) {
      portal = base;
      way ??= mcpOut({ manifest, issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential, outside: MCP, signIn: SIGN_IN, keep, base: base + "/internal/", times, fetchImpl, tell: (line) => lines.push(line) });
      if (!ITS.test(url.pathname)) return false;
      const kept = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : []))), writes = !["GET", "HEAD"].includes(req.method);
      const pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": (KEY.test(url.pathname) ? "clave:" : "") + APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...kept(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch(own + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}), headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...kept(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(secret), apps: ["*"], scopes: ["apps:read", "apps:propose"] }, [APP]: { token_sha256: tokenHash(credential), apps: [APP] } }));
    const inside = (url, given) => (url.startsWith(GATEWAY + "/") ? fetch(own + url.slice(GATEWAY.length), given) : wire.fetch(url, given));
    const company = await start({ ...more, serve, fetchImpl: inside, config: { agents: AGENTS, identity: { signer, isInternalRequest: async (req, purpose) => purpose === applicationOf(purpose) }, permissions: { services } } });
    /** What the connector asks for an agent. */
    const post = async (address, one, input) => {
      const response = await fetch(portal + address, { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" }, body: JSON.stringify({ person_id: one.person_id, agents_generation: one.agents_generation, connection_id: one.id, program: one.program, ...input }) });
      return { status: response.status, body: await response.json() };
    };
    const as = async (who) => {
      const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
      const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
      return { api: async (url, method = "GET", body) => {
        const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
        return { status: answer.status, location: answer.headers.get("location"), text, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
      } };
    };
    // Lucía administers. Mateo is of the team.
    const [owner, member] = [await as("dueno"), await as("empleado")], users = (await owner.api("/api/admin/people")).body.users;
    [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
    const permit = async (...changes) => {
      const { version } = (await owner.api("/api/admin/permisos")).body, { status, text } = await owner.api("/api/admin/permisos", "PUT", { version, changes: changes.map(([user_id, app, action, clients = "*"]) => ({ kind: "persona", user_id, app, action, clients })) });
      if (status !== 200) throw Error(text);
    };
    const register = async (client) => owner.api(ours + "registration", "PUT", client ?? program.registered(chat, (await owner.api(ours + "registration")).body.return_address));
    /** As the page does: a secret of the tab, the program, and back with what it gave. */
    const begin = async (who, messages = false) => { const mine = randomBytes(32).toString("base64url"); return { mine, answer: await who.api(ours + (messages ? "messages" : "me"), "POST", { mark: createHash("sha256").update(mine).digest("base64url") }) }; };
    const connect = async (who, account, messages = false) => {
      const { mine, answer } = await begin(who, messages), { searchParams: back } = chat.agree(answer.body.go, account);
      return who.api(ours + "me", "PUT", { code: back.get("code"), state: back.get("state"), secret: mine });
    };
    const actions = async () => (await owner.api(ours + "actions")).body.actions;
    const accept = async (...names) => { for (const one of await actions()) if (!names.length || names.includes(one.name)) await owner.api(ours + "actions/" + one.name, "PUT", { on: true, print: one.print }); };
    const agentOf = async (who) => {
      const one = await wire.connect(company.db, who.id);
      one.areas.mcp = "write";
      const { reads, proposals = [] } = (await who.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === one.id);
      for (const [what, all] of [["reads", reads], ["proposals", proposals]]) for (const { id, stamp } of all) if ([READ, SAY].includes(id)) {
        const consent = `/api/bff/v1/agents/${one.id}/${what}/${stamp}`;
        if ((await who.api(consent, "PUT")).status !== 200) throw Error(id);
        (one.consents ??= {})[id] = consent;
      }
      return one;
    };
    const list = async (who = member) => (await who.api(LIST)).body.proposals;
    return { ...company, app: APP, lines, chat, wire, keep, went, owner, member, permit, register, begin, connect, actions, accept, agentOf, list, keys: () => readdirSync(folder), folder, round: () => way.round(),
      offered: (one) => post("/internal/app-reads/v1/list", one), home: (one) => post("/internal/app-reads/v1/home", one), leave: (one, waiting, answered = []) => post("/internal/app-reads/v1/leave", one, { waiting, answered }), read: (one, where, input = {}) => post("/internal/app-reads/v1/read", one, { operation: READ, where, ...input }),
      prepare: (one, where, text, input = {}) => post("/internal/proposals/v1/prepare", one, { operation: SAY, input: { where, text, ...input } }),
      approve: (one, text = one.parts[0].text, given = {}, who = member) => who.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen, text, ...given }),
      ended: async (id, who = member) => { for (let n = 0; n < 160; n++) { const row = (await list(who)).find((one) => one.id === id); if (row?.state === "ended") return row.parts[0]; await new Promise((resolve) => setTimeout(resolve, 100)); } throw Error("It did not end"); },
      close: async () => { await company.close(); out.closeAllConnections(); await new Promise((resolve) => out.close(resolve)); await chat.stop(); rmSync(folder, { recursive: true, force: true }); } };
  };
}
/** Everything ready: OikSys registered, its actions accepted, and Mateo with the account of `account` and an agent. */
export async function talking(t, start, { account = "marta", ...options } = {}) {
  const company = await start(options), { app, owner, member, permit, register, connect, accept, agentOf } = company;
  t.after(company.close);
  await permit(...[owner, member].flatMap(({ id }) => [[app, "leer"], [app, "escribir"], ["mcp", "editar"]].map(([what, action]) => [id, what, action])));
  await register();
  const done = await connect(member, account);
  if (done.status !== 200) throw Error(done.text);
  await accept();
  return { ...company, mine: await agentOf(member) };
}

/** One read-only card. The owner accepts its actions. A member reads as themselves. */
export async function reading(t, start) {
  const company = await start();
  t.after(company.close);
  const { owner, member, app, permit, register, connect, agentOf, accept } = company;
  await permit([owner.id, app, "leer"], [member.id, app, "leer"]);
  if ((await register()).status !== 200 || !(await connect(member, "marta")).body?.read_only) throw Error("registration_failed");
  await accept();
  const mine = await agentOf(member);
  return { ...company, mine };
}
