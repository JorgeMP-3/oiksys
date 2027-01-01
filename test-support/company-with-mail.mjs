// A company just installed that also has Buzón (deploy/mail): the real portal, the real application and the real way out of the mail, with an
// invented mail server, and between them what the gateway of the standalone server does. To look at it:
// `PORT=4398 node test-support/company-with-mail.mjs`, with `GOOGLE=1` for an invented Google too, and `MICROSOFT=1` for an invented Microsoft.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { mailbox } from "../deploy/mail/server/application.mjs";
import { google } from "../deploy/server/mail-out/google.mjs";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut } from "../deploy/server/mail-out/mail-out.mjs";
import { microsoft } from "../deploy/server/mail-out/microsoft.mjs";
import { AGENTS } from "./connected-agents.mjs";
import { submission } from "./invented-submission.mjs";
import { inventedGoogle, REGISTRATION } from "./invented-google.mjs";
import { inventedMail } from "./invented-mailbox.mjs";
import { inventedMicrosoft, REGISTRATIONS, TENANT } from "./invented-microsoft.mjs";
import { providersFor } from "./invented-providers.mjs";
import { justInstalled } from "./just-installed.mjs";

export const APP = "mail", READ = "mail.written-by@1";
const GONE = "/internal/proposals/v1/mail-gone", MINE = /^\/(?:api\/)?buzon(?:\/|$)/, KEY = /^\/(?:api\/)?buzon\/_key\//;
const { servidor: { correo } } = JSON.parse(readFileSync(new URL("../deploy/mail/oiksys-modulo.json", import.meta.url), "utf8"));

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export async function companyWithMail(t, options = {}) {
  const start = await justInstalled(t, { ...options, applications: [APP], outside: { [APP]: "imaps://mail.example.test" } });
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs"), { applicationOf } = await import("../src/modules.mjs");
  /** `wire`: the connector, as connector() of connected-agents.mjs. `domain`, the one of the mailboxes. `others`, more providers of mail, as in invented-providers.mjs. `google`: with an invented Google among them. `microsoft`: with an invented Microsoft. */
  return async ({ wire, domain, others, google: withIt = false, microsoft: withOffice = false, sent, ...more } = {}) => {
    const mail = await inventedMail({ domain, sent }), smtp = await submission(mail), { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"], ["clave:" + APP]: ["team"] } });
    const [token, secret] = [1, 2].map(() => randomBytes(40).toString("hex")), folder = mkdtempSync(join(tmpdir(), "company-mail-"));
    const there = withIt ? await inventedGoogle({ domain }) : null, office = withOffice ? await inventedMicrosoft({ domain }) : null;
    const providers = providersFor(mail, { send: smtp.send, ...others, pages: [...there ? [({ sends }) => google({ sends, places: there.places })] : [], ...office ? [({ sends }) => microsoft({ sends, places: office.places })] : []] });
    const keep = openKeep({ folder, db: new DatabaseSync(":memory:"), credential: token, providers });
    let box = null, way = null, portal;
    const listen = async (answer) => { const server = createServer(answer); server.listen(0, "127.0.0.1"); await once(server, "listening"); return { server, own: "http://127.0.0.1:" + server.address().port }; };
    const app = await listen((req, res) => box(req, res)), out = await listen((req, res) => way(req, res));
    async function serve(req, res, { url, base, cookie }) {
      portal = base;
      // The portal answers both at its own address, which is not known before.
      box ??= mailbox({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, base: base + "/internal/", mail: out.own + "/letters" });
      way ??= mailOut({ application: APP, path: "buzon", issuer: IDENTITY_ISSUER, jwk: signer.jwk, credential: token, program: correo.programa, steps: correo.pasos, providers, keep, base: base + "/internal/" });
      if (!MINE.test(url.pathname)) return false;
      const kept = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : []))), key = KEY.test(url.pathname);
      const writes = !["GET", "HEAD"].includes(req.method), pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": (key ? "clave:" : "") + APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...kept(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch((key ? out : app).own + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}), headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...kept(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ ...(wire ? { mcp: { token_sha256: tokenHash(secret), apps: ["*"], scopes: ["apps:read", "apps:propose"] } } : {}), [APP]: { token_sha256: tokenHash(token), apps: [APP] } }));
    const fetchImpl = (url, options) => {
      if (!url.startsWith("http://gateway-mail:8080/")) return (wire?.fetch ?? fetch)(url, options);
      wire?.asked?.push("mail " + new URL(url).pathname);
      const path = url.slice("http://gateway-mail:8080".length);
      return fetch((KEY.test(path) ? out : app).own + path, options);
    };
    const post = async (connection, path, input) => {
      const response = await fetch(portal + "/internal/" + path, { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({ person_id: connection.person_id, agents_generation: connection.agents_generation, connection_id: connection.id, program: connection.program, ...input }) });
      return { status: response.status, body: await response.json() };
    };
    /** What the connector asks for an agent: `ask(connection)` lists, and `ask(connection, { operation, who })` reads. `home(connection)`, the Inicio of its person. */
    const ask = (connection, input) => post(connection, ["mail.reply@1", "mail.write@1"].includes(input?.operation) ? "proposals/v1/prepare" : "app-reads/v1/" + (input ? "read" : "list"), input), home = connection => post(connection, "app-reads/v1/home"),
      /** What it prepared and nobody has said yes to, taken back. */
      withdraw = (connection, change) => post(connection, "proposals/v1/withdraw", { change }),
      /** What an agent leaves in the Inicio of its person, and what it has seen answered. */
      leave = (connection, waiting, answered = []) => post(connection, "app-reads/v1/leave", { waiting, answered });
    /** What the way out says when a mailbox is not connected any more. `as`, with which credential. */
    async function tell(person_id, address, at, as = APP) {
      const response = await fetch(portal + GONE, { method: "POST", headers: { authorization: "Bearer " + ({ [APP]: token, mcp: secret }[as] ?? as), "content-type": "application/json" }, body: JSON.stringify({ person_id, address, at }) });
      return { status: response.status, body: await response.json() };
    }
    const company = await start({ ...more, serve, fetchImpl, config: { ...(wire ? { agents: AGENTS } : {}), identity: { signer, isInternalRequest: async (req, purpose) => purpose === applicationOf(purpose) }, permissions: { services } } });
    const onward = (address) => address.replace(PUBLIC_ORIGIN, company.address), back = PUBLIC_ORIGIN + "/buzon/_key/return";
    if (there) Object.assign(there, { onward }).registration.back = back;
    if (office) for (const one of Object.values(Object.assign(office, { onward }).apps)) one.back = back;
    return { ...company, mail, google: there, microsoft: office, smtp, keep, ask, home, withdraw, leave, tell,
      /** What the portal answers the gateway of somebody without a session who opens this address: the front of this company would let them in as its owner. */
      stranger: (uri, module) => fetch(portal + "/internal/auth/v1/verify", { redirect: "manual", headers: { accept: "text/html", "sec-fetch-mode": "navigate", "sec-fetch-site": "cross-site", "x-oiksys-module": module, "x-forwarded-method": "GET", "x-forwarded-uri": uri } }),
      keys: () => readdirSync(folder), round: () => way?.round(),
      close: async () => { await company.close(); for (const { server } of [app, out]) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } await there?.stop(); await office?.stop(); await smtp.stop(); await mail.stop(); rmSync(folder, { recursive: true, force: true }); } };
  };
}

/** Whoever administers turns Google on and registers the company in the invented one. */
export async function registerGoogle(api) {
  for (const [path, body] of [[""], ["/registration", { client: REGISTRATION.client, secret: REGISTRATION.secret }]]) { const { status, body: said } = await api("/api/buzon/_key/providers/google" + path, "PUT", body); if (status !== 200) throw Error("google " + status + " " + JSON.stringify(said)); }
}
/** The same with Microsoft: once to read and once to send, with the day when each secret ends. */
export async function registerMicrosoft(api, things = ["read", "send"]) {
  const until = new Date(Date.now() + 700 * 86400_000).toISOString().slice(0, 10);
  for (const [path, body] of [[""], ...things.map((what) => ["/registration", { ...REGISTRATIONS[what], what, until }])]) { const { status, body: said } = await api("/api/buzon/_key/providers/microsoft" + path, "PUT", body); if (status !== 200) throw Error("microsoft " + status + " " + JSON.stringify(said)); }
}
/** Whoever administers lets these people connect their mailbox. It is of no client. */
export async function allowMail(api, ...people) {
  const { version } = (await api("/api/admin/permisos")).body, { status, body } = await api("/api/admin/permisos", "PUT", { version, changes: people.map((user_id) => ({ kind: "persona", user_id, app: APP, action: "leer", clients: "*" })) });
  if (status !== 200) throw Error("permisos " + status + " " + JSON.stringify(body));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithMail({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4398), host: process.env.HOST, google: process.env.GOOGLE === "1", microsoft: process.env.MICROSOFT === "1" });
  console.log(`A company with Buzón: ${company.address}/buzon/  (its owner; the other person, /__entrar?quien=empleado. The mailboxes and their keys: ${Object.entries(company.mail.keys).map((one) => one.join(" ")).join(", ")}.${company.google ? ` Its registration in Google: ${REGISTRATION.client} ${REGISTRATION.secret}.` : ""}${company.microsoft ? ` Its registrations in Microsoft: of ${TENANT}, to read ${REGISTRATIONS.read.client} ${REGISTRATIONS.read.secret} and to send ${REGISTRATIONS.send.client} ${REGISTRATIONS.send.secret}.` : ""} Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
