// A company just installed that also has Campañas (deploy/campaigns): the real portal, the real server of Campañas and, between
// them, what the gateway of the standalone server does with an application (deploy/server/Caddyfile and Gatewayfile). To look
// at it: `PORT=4398 node test-support/company-with-campaigns.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { campaigns } from "../deploy/campaigns/server/application.mjs";
import { localDay, pieces } from "../deploy/campaigns/server/pieces.mjs";
import { justInstalled } from "./just-installed.mjs";

const APP = "campaigns", MINE = /^\/(?:api\/)?campanas(?:\/|$)/;

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export const companyWithCampaigns = async (t, options = {}) => withCampaigns(await justInstalled(t, { ...options, applications: [APP] }));

/** What starts a company, as `start` does, with Campañas beside it. Its installation already has the application. `day`: today, for its server. */
async function withCampaigns(start) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  return async ({ day = localDay, free, ...more } = {}) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"] } });
    const token = randomBytes(32).toString("base64url"), kept = pieces(new DatabaseSync(":memory:"), { retention: 730, day });
    let answers = null;
    const server = createServer((req, res) => answers(req, res));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const own = "http://127.0.0.1:" + server.address().port;
    async function serve(req, res, { url, base, cookie }) {
      if (!MINE.test(url.pathname)) return false;
      // The portal answers the application at its own address, which is not known before.
      answers ??= campaigns({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, pieces: kept, base: base + "/internal/", ...(free && { free }) });
      const same = (names) => Object.fromEntries(names.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
      const writes = !["GET", "HEAD"].includes(req.method), pass = await fetch(base + "/internal/auth/v1/verify", { redirect: "manual", headers: { cookie, "x-oiksys-module": APP, "x-forwarded-method": req.method, "x-forwarded-uri": req.url,
        ...same(["accept", "x-csrf-token", "sec-fetch-mode", "sec-fetch-site"]), ...(writes ? { origin: PUBLIC_ORIGIN } : {}) } });
      const chunks = [];
      if (writes) for await (const chunk of req) chunks.push(chunk);
      const answer = pass.status !== 204 ? pass : await fetch(own + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}), headers: { "x-oiksys-identity": pass.headers.get("x-oiksys-identity"), ...same(["accept", "content-type"]) } });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => ["content-type", "content-security-policy", "location", "x-content-type-options"].includes(name)));
      res.writeHead(answer.status, { ...headers, "cache-control": "private, no-store" }).end(Buffer.from(await answer.arrayBuffer()));
      return true;
    }
    const services = parseServices(JSON.stringify({ [APP]: { token_sha256: tokenHash(token), apps: [APP] } }));
    const company = await start({ ...more, serve, config: { identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
    return { ...company, pieces: kept, close: async () => { await company.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } };
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await companyWithCampaigns({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4398), host: process.env.HOST });
  console.log(`A company with Campañas: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
