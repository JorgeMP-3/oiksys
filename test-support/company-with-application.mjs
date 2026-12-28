// The real portal with one installed application, and between them what the proxy does with it (application-door.mjs). The
// application is whatever server the test gives: an honest one or one that wants more than it was given.
import { createServer } from "node:http";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { manifest, put } from "./appointment-application.mjs";
import { tempDir } from "./tmp.mjs";

const listening = async (t, answer) => {
  const server = createServer((req, res) => answer(req, res).catch((error) => { console.error(error); res.headersSent ? res.destroy() : res.writeHead(500).end(); }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); });
  return "http://localhost:" + server.address().port;
};

/** The installation of the example company with «Citas» (appointment-application.mjs). The portal reads it once per process. */
export async function installation(t) {
  const dir = await tempDir(t, "with-application-"), roles = JSON.parse(await readFile("deploy/example/roles.json", "utf8"));
  await cp("deploy/example", dir, { recursive: true });
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { cita: { roles: ["admin", "paid"] } } }));
  await put(dir, "cita", manifest);
  process.env.OIKSYS_INSTALLATION_DIR = dir;
}

/**
 * @param {{ after: Function }} t
 * @param {(req, res) => Promise<void>} application
 * @param {{ now?: () => number, dist?: string }} [o]  `dist`: pages already built
 * @returns the portal (`bff()` of tools.mjs) and `address`, where a browser finds both
 */
export async function companyWith(t, application, { now, dist } = {}) {
  const { bff, OWNER, ANA, BEA, GUEST } = await import("./tools.mjs"), { createIdentitySigner } = await import("../src/identity/jwt.mjs");
  const { ROUTES } = await import("../src/modules.mjs"), { applicationDoor } = await import("./application-door.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, kid: "example" });
  const portal = await bff(t, { ...(dist ? { dist } : { buildPages: true }), views: true, signer, ...(now ? { now } : {}) });
  let off = false;
  const upstream = await listening(t, async (req, res) => (off ? res.destroy() : application(req, res))), [route] = ROUTES;
  const door = applicationDoor(route, { portal: portal.base, application: upstream });
  const cookies = "proof-" + randomBytes(4).toString("hex"), asked = [];
  const address = await listening(t, async (req, res) => {
    const origin = "http://" + req.headers.host, cookie = (req.headers.cookie ?? "").split("; ").find((one) => one.startsWith(cookies + "="))?.replace(cookies, "__Host-nexo") ?? "";
    asked.push({ url: req.url, method: req.method, cookie: Boolean(cookie), dest: req.headers["sec-fetch-dest"], site: req.headers["sec-fetch-site"], origin: req.headers.origin });
    if (await door(req, res, { origin, cookie })) return;
    const writes = !["GET", "HEAD"].includes(req.method), chunks = [];
    if (writes) for await (const chunk of req) chunks.push(chunk);
    const kept = Object.fromEntries(["accept", "content-type", "x-csrf-token", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest"].flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
    const answer = await fetch(portal.base + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}),
      headers: { ...kept, cookie, ...(req.headers.origin === origin ? { origin: PUBLIC_ORIGIN } : req.headers.origin ? { origin: req.headers.origin } : {}) } });
    const headers = Object.fromEntries([...answer.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding", "connection", "set-cookie", "keep-alive"].includes(name)));
    if (headers["content-security-policy"]) headers["content-security-policy"] = headers["content-security-policy"].replaceAll(PUBLIC_ORIGIN, origin);
    const gone = answer.headers.getSetCookie().some((line) => /^__Host-nexo=;/.test(line));
    res.writeHead(answer.status, { ...headers, ...(gone ? { "set-cookie": `${cookies}=; Path=/; Max-Age=0` } : {}) }).end(Buffer.from(await answer.arrayBuffer()));
  });
  /** What a browser that has signed in keeps. */
  const signedIn = async (person) => ({ name: cookies, value: await portal.signIn(person), domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" });
  // The list «Clientes» is the limit of every application by client, so whoever is given one also needs it there.
  const grant = async (user, action, clients, listed = clients) => {
    for (const [app, what, which] of [["cita", action, clients], ["clientes", "leer", listed]]) await portal.server.db.run(`INSERT INTO permisos_persona VALUES ($1,$2,$3,$4,$5,0)
      ON CONFLICT (user_id, app, action) DO UPDATE SET clients=EXCLUDED.clients`, [user, app, what, JSON.stringify(which), OWNER]);
  };
  /** The application stops answering, or answers again. */
  const down = (is) => { off = is; };
  return { ...portal, address, down, asked, signedIn, grant, signer, OWNER, ANA, BEA, GUEST, me: (pass) => portal.request("/internal/identity/v1/me", null, { headers: { "x-oiksys-identity": pass } }).then((answer) => answer.json()) };
}
