// Tareas in a company just installed: the real portal, the real way out and the real application, with an invented Plane. What
// the portal gives to the way out (docs/contracts/oiksys-way-out-v1.md, section 9), and that a key only passes where it has to.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { after, test } from "node:test";
import { bookshop, cafe, companyWithTasks, firstTasks, ownerThere, memberThere, someTasks } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after }), APP = "plane-tasks", KEY = "clave:plane-tasks";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_marked" }];
const grant = (user_id, clients, action = "leer") => ({ kind: "persona", user_id, app: APP, action, clients });

async function opened(t) {
  const company = await start({ projects: someTasks(), people });
  t.after(company.close);
  const as = async (who) => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    const api = async (url, method = "GET", body, headers = {}) => {
      const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
      return { status: answer.status, location: answer.headers.get("location"), text, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
    };
    const internal = async (path, headers = {}) => (await fetch(`${company.address}/__internal?${new URLSearchParams({ path, headers: JSON.stringify(headers) })}`, { headers: { cookie } })).json();
    // What its page asks, from its frame: the address with the door of this person, and what the browser says of itself.
    let door = null;
    const behind = async (path) => (door = /data-ok-door="([^"]+)"/.exec((await api("/tareas/")).text)?.[1] ?? door) + path, fromFrame = { origin: "null", "sec-fetch-dest": "empty", "sec-fetch-site": "cross-site" };
    const inside = async (path) => api(await behind(path), "GET", undefined, fromFrame);
    return { api, internal, inside, behind, id: session.id ?? session.user?.id, verify: (module, uri, more = {}) => internal("/internal/auth/v1/verify", { "x-oiksys-module": module, "x-forwarded-uri": uri, "x-forwarded-method": "GET", ...more }) };
  };
  const [owner, member] = [await as("dueno"), await as("empleado")], users = (await owner.api("/api/admin/people")).body.users;
  [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
  return { company, as, owner, member, set: async (changes) => { const { version } = (await owner.api("/api/admin/permisos")).body; assert.equal((await owner.api("/api/admin/permisos", "PUT", { version, changes })).status, 200); } };
}
const named = (who, person, account) => who.api(`/api/tareas/_key/people/${person.id}`, "PUT", { account });

test("each pass is good at its own addresses and at no other, and whoever has no permission has neither", { timeout: 60_000 }, async (t) => {
  const { owner, member, as, set } = await opened(t);
  const frame = { "sec-fetch-dest": "empty", "sec-fetch-site": "cross-site" }, within = async (module, uri) => (await member.verify(module, await member.behind(uri), frame)).status;
  const own = ["/tareas/", "/tareas/page.js", "/api/tareas/v1/lista", "/tareas/key/", "/tareas/_keys/"], key = ["/tareas/_key/", "/tareas/_key/page.js", "/api/tareas/_key/me", "/api/tareas/_key/people/x"];
  for (const uri of [...own, ...key]) for (const module of [APP, KEY]) assert.ok([403, 404].includes((await member.verify(module, uri)).status), "without any permission: " + module + uri);
  assert.equal((await member.api("/api/tareas/_key/me")).status, 403);
  assert.equal((await member.verify(KEY, "/tareas/_key/", { accept: "text/html" })).location, "/_shell/sin-acceso/plane-tasks/");
  await firstTasks(owner.api, (a) => [grant(owner.id, "*"), grant(member.id, [a])]);
  // The application is only behind its door, and the key is never there.
  for (const uri of own) assert.deepEqual([(await member.verify(APP, uri)).status, await within(APP, uri), (await member.verify(KEY, uri)).status, await within(KEY, uri)], [404, 204, 403, 403], uri);
  for (const uri of key) assert.deepEqual([(await member.verify(APP, uri)).status, await within(APP, uri), (await member.verify(KEY, uri)).status, await within(KEY, uri)], [403, 403, 204, 403], uri);
  // No other spelling goes to either.
  for (const uri of ["/tareas/_key", "/api/tareas/_key", "/tareas/_KEY/", "/api/tareas/_Key/me", "/tareas/%5Fkey/", "/tareas/_%6bey/", "/tareas//_key/", "//tareas/_key/", "/tareas/./_key/", "/tareas/x/../_key/", "/api/tareas/v1/../_key/me", "/tareas/_key/../"])
    for (const module of [APP, KEY]) for (const at of [uri, await member.behind(uri)]) { const { status, pass } = await member.verify(module, at, frame); assert.ok([400, 403].includes(status) && !pass, module + at); }
  assert.equal((await member.verify(KEY, "/tareas/x/_key/")).status, 403);
  // Each one says which it is, and the application goes on being the one that the portal looks at.
  const [a, b] = [(await owner.verify(APP, await owner.behind("/tareas/"), frame)).pass, (await owner.verify(KEY, "/tareas/_key/")).pass], claims = (pass) => JSON.parse(Buffer.from(pass.split(".")[1], "base64url"));
  assert.deepEqual([claims(a).aud, claims(b).aud], [APP, KEY]);
  const { status, body: me } = await owner.internal("/internal/identity/v1/me", { "x-oiksys-identity": b });
  assert.deepEqual([status, me.user.id, me.capabilities.manage_people, me.clients, me.clientes.length], [200, owner.id, true, [], 2]);
  const { body: told } = await owner.internal("/internal/identity/v1/me", { "x-oiksys-identity": a });
  assert.deepEqual([told.user.id, told.capabilities.manage_people], [owner.id, false], "the application is not told who administers");
  const pass = (await member.verify(KEY, "/tareas/_key/")).pass, asked = () => member.internal("/internal/identity/v1/me", { "x-oiksys-identity": pass });
  assert.deepEqual([(await asked()).body.capabilities.manage_people, (await asked()).body.clientes.length], [false, 1]);
  // Taken away while the pass still lasts.
  await set([grant(member.id, null)]);
  assert.equal((await asked()).status, 403);
  assert.equal((await member.verify(KEY, "/tareas/_key/")).status, 403);
  // A change needs the proof of the session, as any other.
  assert.equal((await owner.api("/api/tareas/_key/me", "PUT", { key: "x" }, { "x-csrf-token": "bad" })).status, 403);
  for (const who of ["invitado", "pendiente"]) assert.equal((await (await as(who)).verify(KEY, "/api/tareas/_key/me")).status, 403, who);
  assert.equal((await fetch((await opened(t)).company.address + "/api/tareas/_key/me")).status, 401);
});

test("the portal says the project of each client and until when a key is good, and only to an application that goes out", { timeout: 60_000 }, async (t) => {
  const { owner, member, company } = await opened(t), [a, b] = await firstTasks(owner.api, (first) => [grant(owner.id, "*"), grant(member.id, [first])]);
  const ask = (query, authorization = company.authorization) => member.internal("/internal/permisos/v1/clientes?" + new URLSearchParams({ app: APP, accion: "leer", ...query }), { authorization });
  assert.deepEqual((await ask({ persona: owner.id, con: "proyectos" })).body.proyectos, { [a]: bookshop, [b]: cafe });
  assert.deepEqual((await ask({ persona: member.id, con: "proyectos" })).body.proyectos, { [a]: bookshop });
  assert.deepEqual((await ask({ persona: member.id, con: "proyectos", accion: "terminar" })).body.proyectos, {});
  assert.equal("proyectos" in (await ask({ persona: member.id })).body, false);
  const one = async () => (await member.internal("/internal/permisos/v1/personas/" + member.id, { authorization: company.authorization })).body;
  const before = await one();
  assert.match(before.agents_generation, /^[0-9a-f-]{36}$/);
  await company.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  const removed = await one();
  assert.deepEqual([removed.member_type, removed.permisos, removed.agents_generation !== before.agents_generation], [null, {}, true]);
  assert.equal((await member.internal("/internal/permisos/v1/personas/" + randomUUID(), { authorization: company.authorization })).body.agents_generation, null);
});

test("a person connects, sees what is theirs, and the application never sees the key", { timeout: 60_000 }, async (t) => {
  const { owner, member, company, as } = await opened(t), [a] = await firstTasks(owner.api, (first) => [grant(owner.id, "*"), grant(member.id, [first])]);
  const list = async (who) => (await who.inside("/api/tareas/v1/lista")).body, titles = ({ items }) => items.map(({ title }) => title);
  assert.equal((await list(member)).state, "not_named");
  assert.equal((await named(member, member, "mateo@example.test")).status, 403);
  assert.equal((await named(owner, member, "mateo@example.test")).status, 200);
  assert.equal((await list(member)).state, "named");
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_lucia" })).body.error.code, "another_account");
  assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_marked" })).status, 200);
  const seen = await list(member);
  assert.deepEqual([titles(seen), seen.items[0].client], [["Llamar al transportista"], a], "of the café he sees nothing: OikSys says no");
  await named(owner, owner, "lucia@example.test"); await owner.api("/api/tareas/_key/me", "PUT", { key: "plane_api_lucia" });
  assert.equal(titles(await list(owner)).length, 5);
  assert.ok((await member.api("/api/tareas/v1/inicio")).body.items.length === 1);
  assert.ok(company.received.length > 0 && !company.received.some((line) => line.includes("_key")), "nothing of the page of the key reaches the application");
  // Removed and invited again before anybody looked: neither the key nor the name is good.
  await company.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [member.id]);
  assert.notEqual((await member.inside("/api/tareas/v1/lista")).status, 200);
  await company.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [member.id]);
  assert.equal((await list(await as("empleado"))).state, "ended");
  assert.deepEqual([company.keys(), company.keep.left().map(({ reason }) => reason)], [[owner.id], ["access_ended"]]);
});

test("the portal signs the pass of the key only for an application that goes out, through the peer it already has", async (t) => {
  const { loadIdentityConfig } = await import("../src/identity/config.mjs"), dir = mkdtempSync(join(tmpdir(), "identity-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "signing");
  writeFileSync(file, generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  const env = { OIKSYS_IDENTITY_KEY_FILE: file, OIKSYS_IDENTITY_KID: "installation", OIKSYS_IDENTITY_PEERS: JSON.stringify({ proxy: ["10.0.0.1"], [APP]: ["10.0.0.2"] }) };
  const { signer, isInternalRequest } = await loadIdentityConfig(env, () => {});
  assert.deepEqual([...signer.modules].sort(), [KEY, APP]);
  assert.ok(signer.allowsMember(KEY, "team") && !signer.allowsMember(KEY, "client"));
  const from = (ip) => ({ socket: { remoteAddress: ip }, headers: {} });
  assert.deepEqual([await isInternalRequest(from("10.0.0.2"), APP), await isInternalRequest(from("10.0.0.3"), APP), await isInternalRequest(from("10.0.0.2"), KEY)], [true, false, false]);
  const { ROUTES } = await import("../src/modules.mjs");
  assert.equal(ROUTES.find(({ id }) => id === APP).outside, "https://plane.example.test/demo");
});
