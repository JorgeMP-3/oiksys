// A company just installed that also has Telegram (deploy/telegram): the real portal and the real way out of the bot, with an invented Telegram, and between
// them what the gateway of the standalone server does.
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "../deploy/server/mcp-out/keep.mjs";
import { telegramOut } from "../deploy/server/telegram-out/telegram-out.mjs";
import { AGENTS, connector } from "./connected-agents.mjs";
import { inventedTelegram } from "./invented-telegram.mjs";
import { justInstalled } from "./just-installed.mjs";

export const APP = "telegram", SAY = "telegram.say@1", LIST = "/api/bff/v1/proposals", ME = "/api/telegram/_key/me", BOT = "/api/telegram/_key/registration";
export const manifest = JSON.parse(readFileSync(new URL("../deploy/telegram/oiksys-modulo.json", import.meta.url), "utf8"));
const API = "https://api.telegram.example.test", PAGE = "https://t.example.test", KEY = /^\/(?:api\/)?telegram\/_key\//;

export async function companyWithTelegram(t, options = {}) {
  const start = await justInstalled(t, { ...options, applications: [APP], outside: { [APP]: API }, signIn: { [APP]: [PAGE, API] } });
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs"), { applicationOf } = await import("../src/modules.mjs");
  /** `hold`: how long is waited after a yes. */
  return async ({ times, hold = 0, now = Date.now, ...more } = {}) => {
    const phone = await inventedTelegram({ now }), wire = connector(), { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"], ["clave:" + APP]: ["team"] } });
    const [credential, secret] = [1, 2].map(() => randomBytes(40).toString("hex")), folder = mkdtempSync(join(tmpdir(), "company-telegram-")), db = new DatabaseSync(":memory:");
    const keep = openKeep({ folder, db, credential, addresses: [API, PAGE], now }), went = [], between = {};
    // Its name is of nobody. Whatever else is called is written down, and goes nowhere.
    const fetchImpl = (url, given) => { if (url.startsWith(API + "/")) return fetch(phone.address + url.slice(API.length), given); went.push(url); return Promise.reject(Error("nobody accepted " + url)); };
    let way = null, portal;
    const out = createServer((req, res) => way(req, res));
    out.listen(0, "127.0.0.1");
    await once(out, "listening");
    const own = "http://127.0.0.1:" + out.address().port;
    async function serve(req, res, { url, base, cookie }) {
      portal = base;
      if (!way) { way = telegramOut({ manifest, issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential, outside: API, page: PAGE, keep, base: base + "/internal/", times: { listen: 20, told: 0, in_use: 0, rest: 30, ...times }, fetchImpl }); way.listen(); }
      if (!/^\/(?:api\/)?telegram(?:\/|$)/.test(url.pathname)) return false;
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
    // `between.do`: what happens just before the portal asks the way out for something.
    const inside = async (url, given) => { if (!url.startsWith("http://gateway-telegram:8080/")) return wire.fetch(url, given); await between.do?.(url, given); return fetch(own + url.slice("http://gateway-telegram:8080".length), given); };
    const company = await start({ ...more, now, serve, fetchImpl: inside, config: { agents: AGENTS, proposalHold: hold, accountsGateway: { notices: true, send: async (order) => (order === "invitar" ? { subject: randomUUID() } : { ok: true }) }, ...more.config, identity: { signer, isInternalRequest: async (req, purpose) => purpose === applicationOf(purpose) }, permissions: { services } } });
    /** What the connector asks for an agent. */
    const post = async (address, one, input) => {
      const response = await fetch(portal + address, { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" }, body: JSON.stringify({ person_id: one.person_id, agents_generation: one.agents_generation, connection_id: one.id, program: one.program, ...input }) });
      return { status: response.status, body: await response.json() };
    };
    const as = async (who) => {
      const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
      const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
      return { session, api: async (url, method = "GET", body) => {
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
    const register = (key) => owner.api(BOT, "PUT", { key: key ?? phone.newBot() });
    /** A code, and the person who opens it in their phone and presses «Iniciar». Gives what the bot said. */
    const link = async (who, chat, name) => {
      const { status, body, text } = await who.api(ME, "POST", {});
      if (status !== 200) throw Error(text);
      const before = phone.to(chat).length;
      phone.write(chat, "/start " + new URL(body.open).searchParams.get("start"), name);
      return phone.said(chat, before);
    };
    const agentOf = async (who) => {
      const one = await wire.connect(company.db, who.id);
      one.areas.mcp = "write";
      const { proposals } = (await who.api("/api/bff/v1/agents")).body.agents.find(({ id }) => id === one.id), { id, stamp } = proposals.find(({ id: name }) => name === SAY);
      one.consent = `/api/bff/v1/agents/${one.id}/proposals/${stamp}`;
      if ((await who.api(one.consent, "PUT")).status !== 200) throw Error(id);
      return one;
    };
    const list = async (who = owner) => (await who.api(LIST)).body.proposals;
    return { ...company, phone, wire, keep, went, between, owner, member, permit, register, link, agentOf, list, signer, keys: () => readdirSync(folder).filter((name) => name !== "own"), folder, round: () => way.round(), restart: () => { way.stop(); way = null; }, credential, own, post,
      prepare: (one, to, text) => post("/internal/proposals/v1/prepare", one, { operation: SAY, input: { to, text } }),
      approve: (one, given = {}, who = owner) => who.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen, text: one.parts[0].text, ...given }),
      ended: async (id, who = owner) => { for (let n = 0; n < 160; n++) { const row = (await list(who)).find((one) => one.id === id); if (row?.state === "ended") return row.parts[0]; await new Promise((resolve) => setTimeout(resolve, 100)); } throw Error("It did not end"); },
      close: async () => { way?.stop(); await company.close(); out.closeAllConnections(); await new Promise((resolve) => out.close(resolve)); await phone.stop(); rmSync(folder, { recursive: true, force: true }); } };
  };
}
/** Everything ready: the bot put, and Lucía and Mateo with their Telegram linked. */
export async function linked(t, start, options) {
  const company = await start(options), { owner, member, permit, register, link } = company;
  t.after(company.close);
  await permit(...[owner, member].flatMap(({ id }) => [["telegram", "leer"], ["telegram", "escribir"], ["mcp", "editar"]].map(([app, action]) => [id, app, action])));
  await register();
  await link(owner, 1, "Lucía");
  await link(member, 2, "Mateo");
  return company;
}
