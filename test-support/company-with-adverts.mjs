// A company just installed that also has «Panel de anuncios» (deploy/adverts): the real portal, the real server of «Panel de anuncios» and, between
// them, what the gateway of the standalone server does with an application (deploy/server/Caddyfile and Gatewayfile). To look
// at it: `PORT=4399 node test-support/company-with-adverts.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { adverts } from "../deploy/adverts/server/application.mjs";
import { advertiser, localDay, source } from "../deploy/adverts/server/source.mjs";
import { justInstalled } from "./just-installed.mjs";

const APP = "adverts", MINE = /^\/(?:api\/)?panel-de-anuncios(?:\/|$)/;

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export const companyWithAdverts = async (t, options = {}) => withAdverts(await justInstalled(t, { ...options, own: { name: "Agencia Tejado", ...options.own }, applications: [APP], outside: { [APP]: "https://graph.example.test" } }));

/** What starts a company, as `start` does, with «Panel de anuncios» beside it. Its installation already has the application. `day`: today, for its server. */
async function withAdverts(start) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  return async ({ day = localDay, ...more } = {}) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"] } });
    const token = randomBytes(32).toString("base64url");
    let answers = null;
    const server = createServer((req, res) => answers(req, res));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const own = "http://127.0.0.1:" + server.address().port;
    async function serve(req, res, { url, base, cookie }) {
      if (!MINE.test(url.pathname)) return false;
      // The portal answers the application at its own address, which is not known before.
      answers ??= adverts({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, figures: source(day), base: base + "/internal/" });
      const same = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
      const writes = !["GET", "HEAD"].includes(req.method);
      const health = req.method === "GET" && req.url === "/api/panel-de-anuncios/salud";
      const pass = health ? null : await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...same(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const answer = pass && pass.status !== 204 ? pass : await fetch(own + req.url, { method: req.method, redirect: "manual",
        headers: pass ? { "x-oiksys-identity": pass.headers.get("x-oiksys-identity") } : {} });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options", "cross-origin-resource-policy"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ [APP]: { token_sha256: tokenHash(token), apps: [APP] } }));
    const company = await start({ ...more, serve, config: { identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    return { ...company, close: async () => { await company.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } };
  };
}

/** Give the three invented advertisers random registry IDs of their kind, without creating surplus clients.
 * As in the workshop directory, set the initial roles before anyone opens the company. */
export async function prepareAgency({ db }) {
  const { ClientRegistry, newClientId } = await import("../src/clients.mjs"), { OWNER, ANA } = await import("./tools.mjs");
  const registry = new ClientRegistry(db), clients = {};
  while (Object.keys(clients).length < 3) {
    const client = newClientId(), { id, name } = advertiser(client);
    if (clients[id]) continue;
    await registry.create(OWNER, { name }, async () => true, () => client);
    clients[id] = client;
  }
  for (const [person, name] of [[OWNER, "Marta Roble"], [ANA, "Luis Lino"]])
    await db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [person, name]);
  for (const [role, scope] of [["admin", "*"], ["member", [clients.brizal, clients.timon]]]) {
    for (const app of ["clientes", APP])
      await db.run("INSERT INTO permisos_rol VALUES ($1,$2,'leer',$3,$4,0)", [role, app, JSON.stringify(scope), OWNER]);
  }
  return clients;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithAdverts({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4399), host: process.env.HOST });
  await prepareAgency(company);
  for (const [name, role] of [["Marta", "admin"], ["Luis", "member"]])
    console.log(`${name}  ${company.address}/panel-de-anuncios/?rol=${role}`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
