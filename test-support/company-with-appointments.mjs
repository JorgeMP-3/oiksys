// A company just installed that also has Citas (deploy/appointments): the real portal, the real server of Citas and, between
// them, what the proxy of the standalone server does with an application (application-door.mjs). To look
// at it: `PORT=4396 node test-support/company-with-appointments.mjs`.
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { appointments } from "../deploy/appointments/server/application.mjs";
import { book, localDay } from "../deploy/appointments/server/book.mjs";
import { justInstalled } from "./just-installed.mjs";

const APP = "appointments";

/** Prepares the installation and gives what starts a company in it, as justInstalled(). */
export const companyWithAppointments = async (t, options = {}) => withAppointments(await justInstalled(t, { ...options, applications: [APP] }));

/** What starts a company, as `start` does, with Citas beside it. Its installation already has the application. `day`: today, for its server. */
export async function withAppointments(start) {
  const { createIdentitySigner, IDENTITY_ISSUER } = await import("../src/identity/jwt.mjs"), { parseServices, tokenHash } = await import("../src/permissions.mjs"), { ROUTES } = await import("../src/modules.mjs");
  const { applicationDoor } = await import("./application-door.mjs"), { demoOrigin } = await import("../deploy/demo.mjs");
  return async ({ day = localDay, ...more } = {}) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), signer = createIdentitySigner({ privateKey: privateKey.export({ type: "pkcs8", format: "pem" }), kid: "test-key", modules: { [APP]: ["team"] } });
    const token = randomBytes(32).toString("base64url"), visits = book(new DatabaseSync(":memory:"), { retention: 30, day });
    let answers = null, door = null;
    const server = createServer((req, res) => answers(req, res));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    async function serve(req, res, { base, cookie }) {
      // The portal answers the application at its own address, which is not known before.
      answers ??= appointments({ app: APP, issuer: IDENTITY_ISSUER, jwk: signer.jwk, authorization: "Bearer " + token, visits, base: base + "/internal/" });
      door ??= applicationDoor(ROUTES.find(({ id }) => id === APP), { portal: base, application: "http://127.0.0.1:" + server.address().port });
      return door(req, res, { origin: demoOrigin(req), cookie });
    }
    const services = parseServices(JSON.stringify({ [APP]: { token_sha256: tokenHash(token), apps: [APP] } }));
    const company = await start({ ...more, serve, config: { identity: { signer, isInternalRequest: async () => true }, permissions: { services } } });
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
