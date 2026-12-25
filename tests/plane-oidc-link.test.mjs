// Link of the login with Plane (oidc-link.v1): the BFF's client against a double of Plane with real TLS (test CA
// made here with openssl, SAN IP, TLS 1.3), its configuration and the filling kit. The double follows the contract of
// Plane, which is kept with Plane and not here: principal, token, route and answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:https";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { chmod, readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { PlaneOidcLink, PlaneLinkError, wanted, diff, PRINCIPAL } from "../src/plane-oidc-link.mjs";
import { loadPlaneLinkConfig } from "../src/config.mjs";
import { run as kit } from "../src/auth-oidc/plane-links.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const PLANE_ISSUER = "https://id.oiksys.test/application/o/oiksys-plane/";
const APP_ISSUER = "https://id.oiksys.test/application/o/oiksys-app/";
const U1 = "00000000-0000-4000-8000-000000000001", U2 = "00000000-0000-4000-8000-000000000002";
const ADMIN = "00000000-0000-4000-8000-0000000000aa";
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

// A test CA and leaf certificates signed by it (or by another), with the SAN asked for. Only for the test.
async function pki(dir) {
  // The digest and the named curve are written out: the openssl of a Mac (LibreSSL) has defaults that Node refuses.
  const ossl = (...args) => execFileSync("openssl", args[0] === "req" || args[0] === "x509" ? [...args, "-sha256"] : args, { cwd: dir, stdio: "pipe" });
  const ca = name => ossl("req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-pkeyopt", "ec_param_enc:named_curve", "-nodes", "-keyout", `${name}.key`,
    "-out", `${name}.crt`, "-days", "2", "-subj", `/CN=${name}`, "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign");
  const leaf = async (name, issuer, san) => {
    ossl("req", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-pkeyopt", "ec_param_enc:named_curve", "-nodes", "-keyout", `${name}.key`, "-out", `${name}.csr`, "-subj", "/CN=127.0.0.1");
    await writeFile(join(dir, `${name}.ext`), san ? `subjectAltName=${san}\n` : "basicConstraints=CA:FALSE\n");
    ossl("x509", "-req", "-in", `${name}.csr`, "-CA", `${issuer}.crt`, "-CAkey", `${issuer}.key`, "-CAcreateserial", "-out", `${name}.crt`, "-days", "2", "-extfile", `${name}.ext`);
    return { key: await readFile(join(dir, `${name}.key`)), cert: await readFile(join(dir, `${name}.crt`)) };
  };
  ca("ca"); ca("otra-ca");
  return { ca: await readFile(join(dir, "ca.crt"), "utf8"), good: await leaf("plane", "ca", "IP:127.0.0.1"),
    otherCa: await leaf("ajeno", "otra-ca", "IP:127.0.0.1"), otherIp: await leaf("otra-ip", "ca", "IP:192.0.2.56"), cnOnly: await leaf("solo-cn", "ca", null) };
}

// Double of Plane: the contract of oidc-link.v1 over a Map of subject → plane_user_id.
async function plane(t, cert, { token = "token-bueno", tls = {}, raw = null } = {}) {
  const links = new Map(), seen = [], state = { token };
  const server = createServer({ ...cert, minVersion: "TLSv1.3", ...tls }, async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    seen.push({ method: req.method, url: req.url, headers: req.headers });
    const reply = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" })
      .end(JSON.stringify(raw ?? { schema: "oidc-link.v1", ...body }));
    if (req.headers["x-service-principal"] !== PRINCIPAL || req.headers["x-service-token"] !== state.token) return reply(401, { error: "unauthorized" });
    if (req.url !== "/api/v1/workspaces/demo/oidc-links/") return reply(403, { error: "forbidden" });
    if (req.method === "GET") return reply(200, { issuer: PLANE_ISSUER, links: [...links].map(([subject, plane_user_id]) => ({ subject, plane_user_id, created_at: "2026-11-04T00:00:00Z", eligible: true })) });
    const { issuer, subject, plane_user_id } = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    if (issuer !== PLANE_ISSUER) return reply(422, { error: "issuer_mismatch" });
    if (req.method === "POST") {
      if (links.get(subject) === plane_user_id) return reply(200, { status: "exists", link: { issuer, subject, plane_user_id } });
      if (links.has(subject)) return reply(409, { error: "subject_bound" });
      if ([...links.values()].includes(plane_user_id)) return reply(409, { error: "user_bound" });
      links.set(subject, plane_user_id); return reply(201, { status: "created", link: { issuer, subject, plane_user_id } });
    }
    if (req.method === "DELETE") {
      if (!links.has(subject)) return reply(200, { status: "absent" });
      if (links.get(subject) !== plane_user_id) return reply(409, { error: "link_mismatch" });
      links.delete(subject); return reply(200, { status: "deleted" });
    }
    reply(405, { error: "method_not_allowed" });
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => close(server));
  return { url: `https://127.0.0.1:${server.address().port}`, links, seen, state };
}

const client = (url, ca, token = async () => "token-bueno") => new PlaneOidcLink({ url, workspace: "demo", issuer: PLANE_ISSUER, ca, token, timeoutMs: 3000 });
const journal = text => text.trim().split("\n").map(l => JSON.parse(l));
const code = async promise => { try { await promise; return "ok"; } catch (error) { assert.ok(error instanceof PlaneLinkError, String(error)); return error.code; } };

test("oidc-link.v1: create, repeat, clashes, list and withdraw, with the principal and token of the channel", async t => {
  const certs = await pki(await tempDir(t, "plane-pki-"));
  const fake = await plane(t, certs.good), c = client(fake.url, certs.ca);
  assert.equal(await c.create({ subject: "sub-1", plane_user_id: U1 }), "created");
  assert.equal(await c.create({ subject: "sub-1", plane_user_id: U1 }), "exists", "repeating is safe");
  assert.equal(await code(c.create({ subject: "sub-1", plane_user_id: U2 })), "subject_bound");
  assert.equal(await code(c.create({ subject: "sub-2", plane_user_id: U1 })), "user_bound");
  assert.deepEqual((await c.list()).map(({ subject, plane_user_id }) => ({ subject, plane_user_id })), [{ subject: "sub-1", plane_user_id: U1 }]);
  assert.equal(await code(c.remove({ subject: "sub-1", plane_user_id: U2 })), "link_mismatch", "it does not withdraw another person's");
  assert.equal(await c.remove({ subject: "sub-1", plane_user_id: U1 }), "deleted");
  assert.equal(await c.remove({ subject: "sub-1", plane_user_id: U1 }), "absent", "withdrawing is idempotent");
  const post = fake.seen.find(r => r.method === "POST");
  assert.equal(post.headers["x-service-principal"], "oiksys-bff-oidc-link");
  assert.equal(post.headers["content-type"], "application/json");
  assert.equal(await code(c.create({ subject: "", plane_user_id: U1 })), "invalid_link", "nothing invalid goes out to Plane");
  assert.equal(await code(c.create({ subject: "s", plane_user_id: "no-uuid" })), "invalid_link");
  assert.equal(await code(new PlaneOidcLink({ url: fake.url, workspace: "demo", issuer: "https://id.oiksys.test/otro/", ca: certs.ca,
    token: async () => "token-bueno" }).create({ subject: "s", plane_user_id: U1 })), "issuer_mismatch");
});

test("oidc-link.v1: the token is read again on each request (rotation without a restart) and a wrong one gives 401", async t => {
  const dir = await tempDir(t, "plane-token-"), certs = await pki(dir), fake = await plane(t, certs.good);
  const path = join(dir, "token"); await writeFile(path, "token-bueno\n", { mode: 0o600 });
  const c = client(fake.url, certs.ca, async () => readFile(path, "utf8"));
  assert.equal(await c.create({ subject: "a", plane_user_id: U1 }), "created");
  fake.state.token = "token-rotado"; await writeFile(path, "token-rotado\n");
  assert.equal(await c.create({ subject: "a", plane_user_id: U1 }), "exists");
  fake.state.token = "otro";
  assert.equal(await code(c.create({ subject: "a", plane_user_id: U1 })), "unauthorized");
  assert.equal(await code(client(fake.url, certs.ca, async () => "  ").list()), "token_unavailable");
});

test("oidc-link.v1: only the CA of the channel, the SAN IP and TLS 1.3; an answer without the schema is not accepted", async t => {
  const certs = await pki(await tempDir(t, "plane-tls-"));
  for (const [name, cert, tls] of [["another CA", certs.otherCa], ["another IP in the SAN", certs.otherIp], ["only a CN, no SAN", certs.cnOnly],
                                    ["TLS 1.2", certs.good, { minVersion: "TLSv1.2", maxVersion: "TLSv1.2" }]]) {
    const fake = await plane(t, cert, { tls });
    assert.equal(await code(client(fake.url, certs.ca).list()), "unreachable", name);
    assert.equal(fake.seen.length, 0, `${name}: the token never goes out`);
  }
  const odd = await plane(t, certs.good, { raw: { status: "created" } });
  assert.equal(await code(client(odd.url, certs.ca).create({ subject: "a", plane_user_id: U1 })), "invalid_response");
  assert.throws(() => new PlaneOidcLink({ url: "http://127.0.0.1:1", workspace: "demo", ca: certs.ca, token: async () => "t" }), /URL/);
  assert.throws(() => new PlaneOidcLink({ url: "https://127.0.0.1:1", workspace: "demo", issuer: "https://id.test/sin-barra", ca: certs.ca, token: async () => "t" }), /ending in a slash/);
});

test("wanted and diff: only active people with Plane and a login of OikSys; first the withdrawals, then the creations", () => {
  const rows = [
    { id: U1, plane_user_id: U1, status: "active", issuer: APP_ISSUER, subject: "s1" },
    { id: U2, plane_user_id: U2, status: "disabled", issuer: APP_ISSUER, subject: "s2" },
    { id: "x", plane_user_id: null, status: "active", issuer: APP_ISSUER, subject: "s3" },
    { id: "y", plane_user_id: U2, status: "active", issuer: "https://otro/", subject: "s4" }
  ];
  assert.deepEqual([...wanted(rows, APP_ISSUER)], [[U1, { subject: "s1", plane_user_id: U1 }]]);
  const before = new Map([[U1, { subject: "viejo", plane_user_id: U1 }]]), after = new Map([[U1, { subject: "nuevo", plane_user_id: U1 }]]);
  assert.deepEqual(diff(before, after).map(o => o.op + ":" + o.link.subject), ["remove:viejo", "create:nuevo"]);
  assert.deepEqual(diff(after, after), []);
});

test("configuration: off without a token; half set, without the installation's own login, with a token others can read or an odd CA, it does not start", async t => {
  const dir = await tempDir(t, "plane-config-"), certs = await pki(dir);
  const token = join(dir, "token"), ca = join(dir, "ca.crt");
  await writeFile(token, "token-bueno\n", { mode: 0o600 });
  const oidc = { client: { issuer: APP_ISSUER } }, base = { OIKSYS_BFF_PLANE_LINK_TOKEN_FILE: token, OIKSYS_BFF_PLANE_LINK_CA_FILE: ca, OIKSYS_BFF_PLANE_LINK_URL: "https://192.0.2.56:8443" };
  assert.equal(await loadPlaneLinkConfig({}, { oidc, workspace: "demo" }), null);
  await assert.rejects(loadPlaneLinkConfig({ OIKSYS_BFF_PLANE_LINK_CA_FILE: ca }, { oidc, workspace: "demo" }), /Incomplete link with Plane/);
  await assert.rejects(loadPlaneLinkConfig(base, { oidc: null, workspace: "demo" }), /needs the own login/);
  await assert.rejects(loadPlaneLinkConfig({ OIKSYS_BFF_PLANE_LINK_TOKEN_FILE: token }, { oidc, workspace: "demo" }), /CA_FILE/);
  // The address of the channel is the installation's: there is no default.
  await assert.rejects(loadPlaneLinkConfig({ ...base, OIKSYS_BFF_PLANE_LINK_URL: undefined }, { oidc, workspace: "demo" }), /PLANE_LINK_URL/);
  await assert.rejects(loadPlaneLinkConfig({ ...base, OIKSYS_BFF_PLANE_LINK_ISSUER: "https://id.test/sin-barra" }, { oidc, workspace: "demo" }), /ending in a slash/);
  const loaded = await loadPlaneLinkConfig(base, { oidc, workspace: "demo" });
  assert.equal(loaded.appIssuer, APP_ISSUER);
  assert.equal(loaded.client.issuer, "https://id.oiksys.example/application/o/oiksys-plane/", "default issuer, with its final slash");
  assert.equal(loaded.client.base.href, "https://192.0.2.56:8443/");
  await chmod(token, 0o644);
  await assert.rejects(loadPlaneLinkConfig(base, { oidc, workspace: "demo" }), /only its owner/);
  await chmod(token, 0o600); await writeFile(ca, "not a CA");
  await assert.rejects(loadPlaneLinkConfig(base, { oidc, workspace: "demo" }), /CA of Plane/);
  assert.ok(certs.ca);
});

test("filling kit: compare, copy first, fill only what is missing with a map of the way back, and undo", async t => {
  const dir = await tempDir(t, "plane-kit-"), certs = await pki(dir), fake = await plane(t, certs.good);
  const db = await testDb(t), map = new IdentityMap({ db });
  await map.linkPlaneUser(APP_ISSUER, "s1", U1, ADMIN);
  await map.linkPlaneUser(APP_ISSUER, "s2", U2, ADMIN);
  fake.links.set("s2", U2);              // already linked in Plane
  fake.links.set("huerfano", "00000000-0000-4000-8000-000000000009");   // in Plane and not in the BFF: it is reported, not touched
  const planeLink = { client: client(fake.url, certs.ca), appIssuer: APP_ISSUER };
  const run = argv => kit(argv, { db, planeLink });

  assert.equal((await run(["borrar"])).code, 2);
  assert.match((await kit(["comparar"], { db, planeLink: null })).out, /is off/);
  const before = JSON.parse((await run(["comparar"])).out);
  assert.deepEqual(before.cuenta, { faltan: 1, sobran: 1, iguales: 1 });
  assert.deepEqual(before.faltan, [{ subject: "s1", plane_user_id: U1 }]);

  const copy = join(dir, "copia.json"), undoFile = join(dir, "mapa.json");
  assert.equal((await run(["copia", copy])).code, 0);
  assert.equal((await stat(copy)).mode & 0o777, 0o600);
  await assert.rejects(run(["copia", copy]), /EEXIST/, "it does not step on an earlier copy");

  // If Plane changes between the copy and the filling, it writes nothing.
  fake.links.set("intruso", "00000000-0000-4000-8000-000000000008");
  const stale = await run(["rellenar", copy, undoFile]);
  assert.equal(stale.code, 1); assert.match(stale.out, /has changed/);
  assert.equal(fake.links.has("s1"), false);
  fake.links.delete("intruso");

  const done = await run(["rellenar", copy, undoFile]);
  assert.equal(done.code, 0, done.out);
  assert.deepEqual(JSON.parse(done.out), { creados: 1, ya_estaban: 0, fallos: [], inciertos: [], sobran: 1, despues: { faltan: 0, sobran: 1, iguales: 2 } });
  assert.equal(fake.links.get("s1"), U1);
  assert.equal(fake.links.get("huerfano"), "00000000-0000-4000-8000-000000000009", "what is left over is not touched");
  assert.equal((await stat(undoFile)).mode & 0o777, 0o600);
  assert.deepEqual(journal(await readFile(undoFile, "utf8")).map(n => n.paso), [undefined, "intento", "creado"], "the attempt is on record before the result");

  const undone = await run(["deshacer", undoFile]);
  assert.deepEqual(JSON.parse(undone.out), { retirados: 1, ya_no_estaban: 0, fallos: [], decidir: [] });
  assert.equal(fake.links.has("s1"), false);
  assert.equal(fake.links.get("s2"), U2, "undoing only withdraws what that filling created");
  assert.deepEqual(JSON.parse((await run(["comparar"])).out).cuenta, before.cuenta, "it is as it was again");
});

test("filling does not bring back a deactivated person, a withdrawn link or a new generation between the snapshot and the POST", async t => {
  const dir = await tempDir(t, "plane-kit-cas-"), db = await testDb(t), map = new IdentityMap({ db });
  const links = new Map(); let creates = 0;
  const client = { issuer: "https://id.test/plane/", workspace: "demo",
    list: async () => [...links.values()],
    create: async link => { creates++; links.set(link.subject, link); return "created"; } };
  const run = args => kit(args, { db, planeLink: { client, appIssuer: APP_ISSUER } });
  for (const [i, action] of ["baja", "retirar", "recrear"].entries()) {
    const subject = `cas-${i}`;
    await map.linkPlaneUser(APP_ISSUER, subject, U1, ADMIN);
    const copy = join(dir, `c${i}`), journal = join(dir, `m${i}`);
    await run(["copia", copy]);
    let calls = 0;
    const list = client.list;
    client.list = async () => {
      if (++calls === 2) {
        if (action === "baja") await map.setStatus(U1, "disabled", ADMIN);
        else {
          await map.unlink(APP_ISSUER, subject, ADMIN);
          if (action === "recrear") await map.linkPlaneUser(APP_ISSUER, subject, U1, ADMIN);
        }
      }
      return list();
    };
    const result = await run(["rellenar", copy, journal]);
    client.list = list;
    assert.equal(result.code, 1, action);
    assert.equal(JSON.parse(result.out).fallos[0].error, "identidad_cambiada");
    assert.equal(creates, 0, action);
    assert.equal(links.size, 0, action);
    if (action === "baja") await map.setStatus(U1, "active", ADMIN);
    await map.unlink(APP_ISSUER, subject, ADMIN);
  }
});

// The map is opened before writing in Plane, each attempt is noted before the POST, only a real 201 is «created» and
// undoing never withdraws what is uncertain.
test("filling kit: a map that exists already or is impossible, races with another writer, a lost answer and a cut halfway", async t => {
  const dir = await tempDir(t, "plane-kit-diario-"), certs = await pki(dir), fake = await plane(t, certs.good);
  const db = await testDb(t), map = new IdentityMap({ db });
  await map.linkPlaneUser(APP_ISSUER, "s1", U1, ADMIN);
  const person = (await map.list()).find(r => r.subject === "s1").id;
  const real = client(fake.url, certs.ca);
  // A client that delegates to the real one and lets each case put in another writer or lose the answer of the POST.
  const scenario = {};
  const wrapped = { issuer: real.issuer, workspace: real.workspace, remove: link => real.remove(link), list: () => real.list(),
    create: async link => {
      if (scenario.otroAntes) fake.links.set(link.subject, link.plane_user_id);    // another writer, between the GET and the POST
      if (!scenario.pierde) return real.create(link);
      await real.create(link).catch(() => {});                                 // Plane processes it, but not the answer
      throw new PlaneLinkError("timeout");                                     // it does not arrive
    } };
  const run = argv => kit(argv, { db, planeLink: { client: wrapped, appIssuer: APP_ISSUER } });
  let n = 0;
  const begin = async values => {
    fake.links.clear(); for (const k of Object.keys(scenario)) delete scenario[k]; Object.assign(scenario, values);
    const copy = join(dir, `c${++n}.json`); assert.equal((await run(["copia", copy])).code, 0);
    return { copia: copy, mapa: join(dir, `m${n}.json`) };
  };
  const steps = async undoFile => journal(await readFile(undoFile, "utf8")).map(x => x.paso);
  const undecided = [{ persona: person, subject: "s1", plane_user_id: U1, motivo: "incierto" }];

  // The map already exists. It stops before writing in Plane and does not touch the map.
  let { copia: copy } = await begin({});
  const existing = join(dir, "previo.json");
  await writeFile(existing, "de otro relleno\n");
  let r = await run(["rellenar", copy, existing]);
  assert.equal(r.code, 1); assert.match(r.out, /EEXIST/); assert.match(r.out, /nothing was written in Plane/);
  assert.equal(fake.links.size, 0, "Plane untouched");
  assert.equal(await readFile(existing, "utf8"), "de otro relleno\n");
  // Nor if it cannot be created (a directory that does not exist: the same as a disk that does not allow it).
  r = await run(["rellenar", copy, join(dir, "no-existe", "mapa.json")]);
  assert.equal(r.code, 1); assert.equal(fake.links.size, 0);

  // The two races: another writer creates the same three between the GET and the POST, and the POST gives «exists» with
  // the answer received or lost. It is uncertain; undoing does not withdraw it, it lists it with the person and exits
  // with an error.
  for (const loses of [false, true]) {
    const { copia: c, mapa: undoFile } = await begin({ otroAntes: true, pierde: loses });
    r = await run(["rellenar", c, undoFile]);
    assert.equal(r.code, 1, r.out); assert.equal(JSON.parse(r.out).creados, 0);
    assert.deepEqual(JSON.parse(r.out).inciertos, [{ ...undecided[0], motivo: loses ? "timeout" : "exists" }]);
    assert.deepEqual(await steps(undoFile), [undefined, "intento", "incierto"]);
    r = await run(["deshacer", undoFile]);
    assert.equal(r.code, 1);
    assert.deepEqual(JSON.parse(r.out), { retirados: 0, ya_no_estaban: 0, fallos: [], decidir: undecided });
    assert.equal(fake.links.get("s1"), U1, `the link of the other writer stays (answer ${loses ? "lost" : "received"})`);
  }

  // A lost answer even if Plane wrote it: it is not attributed through a GET either. Uncertain, and it is not
  // withdrawn.
  ({ copia: copy } = await begin({ pierde: true }));
  let undoFile = join(dir, `m${n}.json`);
  r = await run(["rellenar", copy, undoFile]);
  assert.equal(r.code, 1); assert.equal(fake.links.get("s1"), U1);
  assert.deepEqual(JSON.parse((await run(["deshacer", undoFile])).out).decidir, [{ ...undecided[0] }]);
  assert.equal(fake.links.get("s1"), U1);

  // A cut after noting the attempt (with no result), with the last line half written: undoing lists it as with no
  // result.
  ({ copia: copy, mapa: undoFile } = await begin({}));
  await writeFile(undoFile, [JSON.stringify({ schema: "oiksys.plane-links.v1", issuer: real.issuer, workspace: real.workspace, tipo: "mapa" }),
    JSON.stringify({ paso: "intento", subject: "s1", plane_user_id: U1, persona: person }), '{"paso":"cre'].join("\n"), { mode: 0o600 });
  fake.links.set("s1", U1);
  r = await run(["deshacer", undoFile]);
  assert.equal(r.code, 1);
  assert.deepEqual(JSON.parse(r.out).decidir, [{ ...undecided[0], motivo: "sin_resultado" }]);
  assert.equal(fake.links.get("s1"), U1, "an intention with no result is not withdrawn");

  // Somebody else's link: s1 is already in Plane with another person. The POST gives 409 (safe): a failure, and undoing
  // does not touch it.
  const OTHER_USER = "00000000-0000-4000-8000-000000000007";
  await begin({}); fake.links.set("s1", OTHER_USER);
  copy = join(dir, `c${++n}.json`); assert.equal((await run(["copia", copy])).code, 0); undoFile = join(dir, `m${n}.json`);
  r = await run(["rellenar", copy, undoFile]);
  assert.equal(r.code, 1); assert.deepEqual(JSON.parse(r.out).fallos, [{ plane_user_id: U1, error: "subject_bound" }]);
  assert.equal(JSON.parse((await run(["deshacer", undoFile])).out).retirados, 0);
  assert.equal(fake.links.get("s1"), OTHER_USER, "the other person's link stays");

  // If another created it between the copy and the earlier GET, it is noted as «existia» and undoing does not withdraw
  // it.
  ({ copia: copy, mapa: undoFile } = await begin({}));
  const realList = wrapped.list; let first = true;
  wrapped.list = async () => { const l = await realList(); if (first) { first = false; fake.links.set("s1", U1); } return l; };
  r = await run(["rellenar", copy, undoFile]);
  wrapped.list = realList;
  assert.equal(JSON.parse(r.out).ya_estaban, 1);
  assert.deepEqual(await steps(undoFile), [undefined, "existia"]);
  assert.deepEqual(JSON.parse((await run(["deshacer", undoFile])).out), { retirados: 0, ya_no_estaban: 0, fallos: [], decidir: [] });
  assert.equal(fake.links.get("s1"), U1);
});
