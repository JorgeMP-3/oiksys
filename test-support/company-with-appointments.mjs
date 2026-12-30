// A company just installed that also has Citas (deploy/appointments): the real portal, the real server of Citas and, between
// them, what the gateway of the standalone server does with an application (deploy/server/Caddyfile and Gatewayfile). To look
// at it: `PORT=4396 node test-support/company-with-appointments.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { appointments } from "../deploy/appointments/server/application.mjs";
import { book, localDay } from "../deploy/appointments/server/book.mjs";
import { AGENTS } from "./connected-agents.mjs";
import { justInstalled } from "./just-installed.mjs";

const APP = "appointments", MINE = /^\/(?:api\/)?citas(?:\/|$)/;

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export const companyWithAppointments = async (t, options = {}) => withAppointments(await justInstalled(t, { ...options, applications: [APP] }));

/** What starts a company, as `start` does, with Citas beside it. Its installation already has the application. `day`: today, for its server. */
export async function withAppointments(start) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  return async ({ day = localDay, now, wire, ...more } = {}) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"] } });
    const token = randomBytes(32).toString("base64url"), visits = book(new DatabaseSync(":memory:"), { retention: 30, day, now });
    let answers = null, portal;
    const server = createServer((req, res) => answers(req, res));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const own = "http://127.0.0.1:" + server.address().port;
    async function serve(req, res, { url, base, cookie }) {
      portal = base;
      // The portal answers the application at its own address, which is not known before.
      answers ??= appointments({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, visits, base: base + "/internal/" });
      if (!MINE.test(url.pathname)) return false;
      const kept = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
      const writes = !["GET", "HEAD"].includes(req.method), pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...kept(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch(own + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}), headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...kept(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const secret = randomBytes(40).toString("hex");
    const services = parseServices(JSON.stringify({ [APP]: { token_sha256: tokenHash(token), apps: [APP] },
      ...(wire ? { mcp: { token_sha256: tokenHash(secret), apps: ["*"], scopes: ["apps:read", "apps:propose"] } } : {}) }));
    if (wire) wire.ask = async (agent, path, extra = {}) => {
      const answer = await fetch(portal + "/internal/" + path, { method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({ person_id: agent.person_id, agents_generation: agent.agents_generation, connection_id: agent.id, program: agent.program, ...extra }) });
      return { status: answer.status, body: await answer.json() };
    };
    const fetchImpl = (url, options) => url.startsWith("http://gateway-appointments:8080/")
      ? (wire.gateway ?? fetch)(url.replace("http://gateway-appointments:8080", own), options) : wire.fetch(url, options);
    const company = await start({ ...more, serve, ...(wire ? { fetchImpl } : {}),
      config: { proposalHold: 0, ...(wire ? { agents: AGENTS } : {}), identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    return { ...company, visits, close: async () => { await company.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } };
  };
}

/** What the owner does the first day, with their own session (`api` of work-browser.mjs): a client, and who may do what with it. */
export async function firstDay(api) {
  const put = async (changes) => { const { version } = (await api("/api/admin/permisos")).body, { status } = await api("/api/admin/permisos", "PUT", { version, changes }); if (status !== 200) throw new Error("permisos " + status); };
  return { put,
    client: async (name) => { const { status, body } = await api("/api/admin/client-registry", "POST", { name }); if (status !== 201) throw new Error("client " + status); return body; } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithAppointments({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4396), host: process.env.HOST });
  console.log(`A company with Citas: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
