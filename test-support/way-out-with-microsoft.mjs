// The real way out of the mail against an invented Microsoft, an invented server of mail and an invented portal, for the tests of a company with Microsoft 365 (docs/contracts/oiksys-mail-v1.md).
// Marta is `owner`, and Ada administers.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { openKeep } from "../deploy/server/mail-out/keep.mjs";
import { mailOut, READS, WRITE } from "../deploy/server/mail-out/mail-out.mjs";
import { microsoft } from "../deploy/server/mail-out/microsoft.mjs";
import { stampOf } from "../deploy/server/mail-out/providers.mjs";
import { inventedMail } from "./invented-mailbox.mjs";
import { inventedMicrosoft, REGISTRATIONS, TENANT } from "./invented-microsoft.mjs";
import { listening, uuid } from "./invented-plane.mjs";
import { providersFor } from "./invented-providers.mjs";
import { submission } from "./invented-submission.mjs";
import { tempDir } from "./tmp.mjs";

export const [owner, luis, ada] = [1, 2, 3].map((n) => uuid(1, n)), HERS = "marta@tejado.test", HIS = "luis@tejado.test", INFO = "info@tejado.test", OTHER = "44444444-dddd-4ddd-8ddd-444444444444", HOUR = 3600_000, DAY = 24 * HOUR;
const ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80), API = "/api/buzon/_key/", BACK = ORIGIN + "/buzon/_key/return";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const sha = (text) => createHash("sha256").update(text).digest("base64url");
export const dayOf = (at) => new Date(at).toISOString().slice(0, 10);

function passFor(person, at, more) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), email: null, email_verified: false, ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** The company, with Microsoft on. `registered`: for which things; `times`, the limits. `go`: leaves for the page and gives what the browser brings back. `input`, what an agent asks, if it is not only `who`. `asked`: what happens when the portal is asked about somebody. */
export async function installed(t, { registered = ["read", "send"], times = {} } = {}) {
  const world = { clock: Date.now(), said: [], who: "Luis", approvals: new Map(), input: null, asked: null, administers: new Set([ada]), db: new DatabaseSync(":memory:"), folder: await tempDir(t, "mail-") }, there = world.there = await inventedMicrosoft({ now: () => world.clock }), mail = world.mail = await inventedMail(), out = await submission(mail);
  t.after(() => Promise.all([there.stop(), mail.stop(), out.stop()]));
  for (const app of Object.values(there.apps)) app.back = BACK;
  world.team = new Map([owner, luis, ada].map((id, n) => [id, { member_type: "team", permisos: { mail: { leer: "*", responder: "*", escribir: "*" } }, agents_generation: uuid(8, n + 1) }]));
  const inputs = new Map(), portal = await listening(t, createServer(async (req, res) => {
    const say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    const id = req.url.split("/").at(-1);
    if (req.url !== "/identity/v1/me") return say({ user_id: id, ...world.team.get(id), manage_people: world.administers.has(id) });
    const { sub, authorization_version, approval, operation } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")), yes = approval && world.approvals.get(approval);
    if (approval) await world.asked?.();
    if (approval && !world.approvals.has(approval)) return res.writeHead(404).end("{}");
    return say({ user: { id: sub, member_type: "team" }, authorization_version, agents_generation: world.team.get(sub).agents_generation, capabilities: { manage_people: world.administers.has(sub) }, input: operation === READS ? world.input ?? { who: world.who } : inputs.get(sub) ?? {}, ...(yes ? { approval: yes } : {}) });
  }));
  world.start = async () => {
    const providers = [...providersFor(mail, { send: out.send }), microsoft({ sends: true, places: there.places, now: () => world.clock })];
    world.stamp = (id) => stampOf(providers.find((each) => each.id === id));
    world.keep = openKeep({ folder: world.folder, db: world.db, credential: CREDENTIAL, providers, now: () => world.clock });
    world.way = mailOut({ application: "mail", path: "buzon", issuer: ORIGIN, jwk, credential: CREDENTIAL, program: "Correo", steps: ["Crea una clave."], providers, keep: world.keep, base: portal + "/", times: { connect: 3000, ...times } });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.ask = async (path, person, method = "GET", body = undefined, claims = path.startsWith(API) ? { aud: "clave:mail" } : { aud: "mail", canal: "agent", operation: READS, connection_id: uuid(7, 1) }) => {
    const response = await fetch(world.own + path, { method, headers: { "x-oiksys-identity": passFor(person, world.clock, claims) }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await response.text();
    world.said.push(text);
    return { status: response.status, body: JSON.parse(text) };
  };
  world.key = (path, person, method, body) => world.ask(API + path, person, method, body);
  world.register = (what, more = {}, person = ada) => world.key("providers/microsoft/registration", person, "PUT", { what, tenant: TENANT, client: REGISTRATIONS[what].client, secret: REGISTRATIONS[what].secret, until: dayOf(world.clock + 720 * DAY), ...more });
  world.shown = async () => (await world.key("providers", ada)).body.providers.find(({ id }) => id === "microsoft");
  world.go = async (person, { use = "me", address = HERS, ...how } = {}) => {
    const secret = randomBytes(32).toString("base64url"), left = await world.key("sign-in", person, "POST", { use, provider: "microsoft", stamp: world.stamp("microsoft"), address, mark: sha(secret) });
    if (left.status !== 200) return left;
    const back = new URL(there.agree(left.body.go, how)).searchParams;
    return { code: back.get("code"), state: back.get("state"), secret };
  };
  world.sign = async (person, how) => { const back = await world.go(person, how); return back.status ? back : world.key("sign-in", person, "PUT", back); };
  world.read = async (person) => { const { body } = await world.ask("/letters", person); return [body.status, body.letters.map(({ mailbox, subject }) => mailbox + " " + subject)]; };
  world.me = async (person) => (await world.key("me", person)).body;
  /** What Buzón asks for Inicio of somebody: with their pass and nothing else in it. */
  world.home = async (person) => { const { status, body } = await world.ask("/home", person, "GET", undefined, { aud: "mail" }); return status === 200 ? body.registrations : status; };
  world.both = async (person = owner, address = HERS) => { for (const use of ["me", "send"]) assert.equal((await world.sign(person, { use, address })).status, 200); };
  world.password = (person, address) => world.key("me", person, "PUT", { provider: "own", stamp: world.stamp("own"), address, key: mail.keys[address] });
  /** What its person would see of a letter that an agent prepares: the preview, that is what they say yes to. */
  world.prepare = async (person, operation, input) => {
    inputs.set(person, input);
    const { status, body } = await world.ask("/reply", person, "POST", undefined, { aud: "mail", canal: "agent", operation, connection_id: uuid(7, 1) });
    assert.equal(status, 200, JSON.stringify(body));
    return { ...body, ...(input.ref ? { ref: input.ref } : {}), operation };
  };
  /** Their yes, and what the way out says of it. */
  world.submit = async (person, { operation, ...preview }, text) => {
    const id = randomUUID(), part = randomUUID(), subject = operation === WRITE ? { subject: "Saludo" } : {};
    world.approvals.set(id, { id, part, operation, client: null, project: null, seal: [{ ...preview, text, ...subject }], name: "Marta Sol" });
    const { status, body } = await world.ask("/reply", person, "POST", undefined, { aud: "mail", canal: "approved", operation, connection_id: uuid(7, 1), approval: id, approved_part: part });
    return body.items?.[0] ?? `${status} ${body.error?.code}`;
  };
  world.kept = (does = "read", person = owner) => world.keep.keyOf(does === "send" ? world.keep.sending(person) : world.keep.own(person));
  await world.key("providers/microsoft", ada, "PUT");
  for (const what of registered) assert.equal((await world.register(what)).status, 200);
  return world;
}
