// OIDC client, flow and identity map against a synthetic identity provider in the same process: real RS256
// signature.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { testDb } from "../test-support/pg.mjs";
import { OidcClient, OidcError, challenge } from "../src/auth-oidc/client.mjs";
import { startLogin, finishLogin } from "../src/auth-oidc/flow.mjs";
import { IdentityMap, IdentityError } from "../src/auth-oidc/identity-map.mjs";

const ISSUER = "https://id.oiksys.test/application/o/oiksys-app/";
// resolve() also gives the generation of the link; here only the person is compared.
const link = found => found && (assert.match(found.generation, /^[0-9a-f-]{36}$/), { id: found.id, plane_user_id: found.plane_user_id });
const CALLBACK = "https://app.oiksys.test/auth/oidc/callback";
const SECRET = "synthetic-" + "s".repeat(48);
const SUB = "4c9a6b1e-1d2f-4a3b-9c8d-0e1f2a3b4c5d";
const strong = generateKeyPairSync("rsa", { modulusLength: 2048 });
const rotated = generateKeyPairSync("rsa", { modulusLength: 2048 });
const weak = generateKeyPairSync("rsa", { modulusLength: 1024 });
const enc = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwk = (pair, kid) => ({ ...pair.publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" });
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

function idToken(claims, { kid = "k1", key = strong.privateKey, alg = "RS256" } = {}) {
  const input = enc({ alg, kid, typ: "JWT" }) + "." + enc(claims);
  return input + "." + (alg === "RS256" ? sign("RSA-SHA256", Buffer.from(input), key).toString("base64url") : "");
}

async function idp(t) {
  const state = { codes: new Map(), jwks: [jwk(strong, "k1"), jwk(weak, "weak")], jwksHits: 0, claims: {}, token: {}, status: 200, header: {} };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://idp");
    if (req.method === "GET" && url.pathname === "/application/o/oiksys-app/jwks/") {
      state.jwksHits++;
      return res.end(JSON.stringify({ keys: state.jwks }));
    }
    if (req.method !== "POST" || url.pathname !== "/application/o/token/") return res.writeHead(404).end("{}");
    if (state.status !== 200) return res.writeHead(state.status, state.header).end(state.body ?? '{"error":"server_error"}');
    assert.equal(req.headers.authorization, "Basic " + Buffer.from("oiksys-app:" + SECRET).toString("base64"));
    assert.equal(req.headers.cookie, undefined);
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    const record = state.codes.get(form.get("code")); state.codes.delete(form.get("code"));
    if (!record || form.get("grant_type") !== "authorization_code" || form.get("redirect_uri") !== CALLBACK
        || challenge(form.get("code_verifier")) !== record.challenge) return res.writeHead(400).end('{"error":"invalid_grant"}');
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: ISSUER, aud: "oiksys-app", sub: SUB, iat: now, exp: now + 300, nonce: record.nonce,
      email: "Persona@Ejemplo.Test", email_verified: true, name: "Persona Sintética", ...state.claims };
    res.end(JSON.stringify({ access_token: "a", token_type: "Bearer", expires_in: 300,
      id_token: idToken(claims, state.token), ...state.extra }));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => close(server));
  const client = new OidcClient({ secret: SECRET, issuer: ISSUER, redirectUri: CALLBACK,
    internalOrigin: `http://127.0.0.1:${server.address().port}` });
  // What Authentik would do after signing in: a code bound to the challenge and the nonce of the request.
  const authorize = location => {
    const params = new URL(location).searchParams, code = "code-" + state.codes.size + "-" + Math.random().toString(36).slice(2);
    state.codes.set(code, { challenge: params.get("code_challenge"), nonce: params.get("nonce") });
    return new URLSearchParams({ code, state: params.get("state") });
  };
  return { state, client, authorize };
}

const rejects = (promise, code) => assert.rejects(promise, error => error instanceof OidcError && error.code === code);

test("there and back: PKCE S256, Basic and verified claims", async t => {
  const { client, authorize } = await idp(t);
  const { flow, location } = startLogin(client);
  const url = new URL(location);
  assert.equal(url.origin + url.pathname, "https://id.oiksys.test/application/o/authorize/");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(flow.verifier).digest("base64url"));
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("redirect_uri"), CALLBACK);
  assert.ok(!location.includes(flow.verifier), "the verifier does not go out to the browser");
  const result = await finishLogin(client, flow, authorize(location));
  assert.deepEqual(result, { issuer: ISSUER, subject: SUB, email: "persona@ejemplo.test", email_verified: true, mfa: false, name: "Persona Sintética",
    usedPasskey: false, authenticated_at: null, reauthenticated_at: null });
});

test("the device hint changes only the choice of page and is not proof of a passkey", async t => {
  const { client, authorize, state } = await idp(t);
  assert.equal(new URL(startLogin(client).location).searchParams.has("oiksys_face"), false);
  for (const [amr, usedPasskey] of [[["user", "mfa"], true], [["mfa", "user"], true],
    [["pwd", "mfa"], false], [["user", "pwd", "mfa"], false], [["user"], false], ["user", false], [null, false]]) {
    state.claims = { amr };
    const { flow, location } = startLogin(client, Date.now(), true, true);
    const asked = new URL(location);
    assert.equal(asked.pathname, "/application/o/authorize/");
    assert.equal(asked.searchParams.get("oiksys_face"), "1");
    assert.equal(asked.searchParams.get("prompt"), "login");
    assert.equal(asked.searchParams.get("max_age"), "30");
    assert.equal((await finishLogin(client, flow, authorize(location))).usedPasskey, usedPasskey);
  }
});

test("signing in again counts only with the signed time of a sign-in made for that request", async t => {
  const { client, authorize, state } = await idp(t), second = () => Math.floor(Date.now() / 1000);
  assert.equal(new URL(startLogin(client).location).searchParams.has("max_age"), false, "an ordinary sign-in asks for nothing");
  const asked = new URL(startLogin(client, Date.now(), true).location).searchParams;
  assert.deepEqual([asked.get("prompt"), asked.get("max_age")], ["login", "30"]);
  async function again(auth_time, reauthenticate = true) {
    state.claims = { auth_time };
    const { flow, location } = startLogin(client, Date.now(), reauthenticate);
    return (await finishLogin(client, flow, authorize(location))).reauthenticated_at;
  }
  const typed = second();
  assert.equal(await again(typed), typed * 1000, "it counts from when the password was typed");
  assert.equal(await again(typed, false), null, "an ordinary sign-in does not count");
  // The session of the identity provider was already open: nobody typed anything for this request.
  for (const old of [second() - 90, second() - 3600]) assert.equal(await again(old), null);
  for (const unknown of [undefined, null, String(second()), second() + 0.5, second() + 3600]) assert.equal(await again(unknown), null, String(unknown));
  const ahead = await again(second() + 20);
  assert.ok(ahead !== null && ahead <= Date.now(), "a clock slightly ahead never gives a time in the future");
});

test("only the verified amr with mfa proves the second factor", async t => {
  const { client, authorize, state } = await idp(t);
  for (const [amr, expected] of [[['pwd', 'mfa'], true], [['pwd'], false], ['mfa', false], [null, false]]) {
    state.claims = { amr };
    const { flow, location } = startLogin(client);
    assert.equal((await finishLogin(client, flow, authorize(location))).mfa, expected);
  }
});

test("a false, repeated or expired callback, or one of another issuer, does not reach the exchange", async t => {
  const { client, authorize, state } = await idp(t);
  const { flow, location } = startLogin(client);
  const good = authorize(location);
  const variants = [
    new URLSearchParams({ code: good.get("code"), state: "x".repeat(43) }),
    new URLSearchParams([["code", good.get("code")], ["state", flow.state], ["state", flow.state]]),
    new URLSearchParams({ code: good.get("code"), state: flow.state, iss: "https://otro.test/" }),
  ];
  // The same number of characters as the real state, more bytes: comparing them must not throw a RangeError.
  variants.push(new URLSearchParams({ code: good.get("code"), state: "é".repeat(flow.state.length) }));
  for (const params of variants) await rejects(finishLogin(client, flow, params), "invalid_callback");
  await rejects(finishLogin(client, { ...flow, expires: Date.now() - 1 }, good), "invalid_callback");
  await rejects(finishLogin(client, null, good), "invalid_callback");
  await rejects(finishLogin(client, flow, new URLSearchParams({ error: "access_denied", state: flow.state })), "login_cancelled");
  assert.equal(state.codes.size, 1, "no exchange with an invalid callback");
});

test("ID token: signature, alg, issuer, audience, nonce and times fail closed", async t => {
  const { client, authorize, state } = await idp(t);
  const now = Math.floor(Date.now() / 1000);
  const cases = [
    [{ claims: { iss: "https://id.oiksys.test/application/o/otro/" } }, "issuer"],
    [{ claims: { aud: "otro" } }, "audience"],
    [{ claims: { aud: ["oiksys-app", "otro"] } }, "several audiences without azp"],
    [{ claims: { azp: "otro" } }, "a foreign azp"],
    [{ claims: { nonce: "x".repeat(43) } }, "nonce"],
    [{ claims: { exp: now - 120 } }, "expired"],
    [{ claims: { iat: now + 600 } }, "future issue time"],
    [{ claims: { iat: now - 3600, exp: now + 60 } }, "too old"],
    [{ claims: { sub: "" } }, "missing sub"],
    [{ token: { key: rotated.privateKey } }, "signed with another key under the same kid"],
    [{ token: { alg: "none" } }, "alg none"],
    [{ token: { kid: "weak", key: weak.privateKey } }, "a 1024-bit RSA key in the JWKS"],
  ];
  for (const [change, why] of cases) {
    state.claims = change.claims ?? {}; state.token = change.token ?? {};
    const { flow, location } = startLogin(client);
    await rejects(finishLogin(client, flow, authorize(location)), "invalid_id_token").catch(error => { throw new Error(why + ": " + error.message); });
  }
});

test("key rotation: a new kid reloads the JWKS once, with no loops", async t => {
  const { client, authorize, state } = await idp(t);
  let { flow, location } = startLogin(client);
  await finishLogin(client, flow, authorize(location));
  assert.equal(state.jwksHits, 1);
  ({ flow, location } = startLogin(client));
  await finishLogin(client, flow, authorize(location));
  assert.equal(state.jwksHits, 1, "JWKS in the cache");
  const realNow = client.now;
  client.now = () => realNow() + 31_000;
  state.jwks = [jwk(rotated, "k2")]; state.token = { kid: "k2", key: rotated.privateKey };
  ({ flow, location } = startLogin(client));
  await finishLogin(client, flow, authorize(location));
  assert.equal(state.jwksHits, 2);
  state.token = { kid: "desconocido", key: rotated.privateKey };
  ({ flow, location } = startLogin(client));
  await rejects(finishLogin(client, flow, authorize(location)), "invalid_id_token");
  assert.equal(state.jwksHits, 2, "an unknown kid does not force another reload before 30 s");
});

test("errors of the identity provider: an invalid code is not an outage, and no redirects", async t => {
  const { client, authorize, state } = await idp(t);
  let { flow, location } = startLogin(client);
  const params = authorize(location); params.set("code", "inventado");
  await rejects(finishLogin(client, flow, params), "invalid_grant");
  for (const [status, header] of [[503, {}], [302, { location: "http://127.0.0.1:9/robado" }]]) {
    state.status = status; state.header = header;
    ({ flow, location } = startLogin(client));
    await rejects(finishLogin(client, flow, authorize(location)), "upstream_unavailable");
  }
  state.status = 200; state.extra = { id_token: undefined };
  ({ flow, location } = startLogin(client));
  await rejects(finishLogin(client, flow, authorize(location)), "invalid_token_response");
  const down = new OidcClient({ secret: SECRET, issuer: ISSUER, redirectUri: CALLBACK, internalOrigin: "http://127.0.0.1:9" });
  ({ flow, location } = startLogin(down));
  await rejects(finishLogin(down, flow, new URLSearchParams({ code: "c", state: flow.state })), "upstream_unavailable");
});

test("email address: verified only if the identity provider says so, and never the key", async t => {
  const { client, authorize, state } = await idp(t);
  for (const value of [undefined, "true", 1, false]) {
    state.claims = { email_verified: value };
    const { flow, location } = startLogin(client);
    assert.equal((await finishLogin(client, flow, authorize(location))).email_verified, false);
  }
});

test("the configuration does not admit ambiguous destinations", () => {
  const base = { secret: SECRET, issuer: ISSUER, redirectUri: CALLBACK };
  assert.throws(() => new OidcClient({ ...base, secret: "corto" }));
  assert.throws(() => new OidcClient({ ...base, issuer: "http://id.oiksys.test/application/o/oiksys-app/" }));
  assert.throws(() => new OidcClient({ ...base, issuer: "https://id.oiksys.test/application/o/oiksys-app" }));
  assert.throws(() => new OidcClient({ ...base, redirectUri: "https://app.oiksys.test/cb?x=1" }));
  assert.throws(() => new OidcClient({ ...base, internalOrigin: "http://192.0.2.59/ruta" }));
  assert.throws(() => new OidcClient(base).authorizationUrl({ state: "a", nonce: "b", verifier: "c" }));
});

const ADMIN = "00000000-0000-4000-8000-0000000000aa";
const PLANE = "00000000-0000-4000-8000-000000000001";
const map = async t => new IdentityMap({ db: await testDb(t) });
const fails = (fn, code) => assert.rejects(fn, error => error instanceof IdentityError && error.code === code);

test("map: one first entry and at most one update a minute, even across instances", async t => {
  const db = await testDb(t);
  let at = 100_000;
  const next = () => new IdentityMap({ db, now: () => at }).resolve(ISSUER, SUB);
  const many = () => Promise.all(Array.from({ length: 26 }, next));
  const m = new IdentityMap({ db, now: () => at });
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const [{ generation }] = await m.list(PLANE);
  const person = { id: PLANE, plane_user_id: PLANE, generation };
  // Count actual row versions, including an update that writes the same timestamp.
  await db.run("CREATE TABLE visits (first_seen bigint, last_seen bigint)");
  await db.run(`CREATE FUNCTION visit() RETURNS trigger AS $$ BEGIN
    INSERT INTO visits VALUES (NEW.first_seen, NEW.last_seen); RETURN NEW; END $$ LANGUAGE plpgsql`);
  await db.run("CREATE TRIGGER visit AFTER UPDATE ON oiksys_identities FOR EACH ROW EXECUTE FUNCTION visit()");
  const visits = () => db.query("SELECT first_seen, last_seen FROM visits ORDER BY last_seen");
  await assert.rejects(db.tx(async tx => {
    assert.deepEqual(await new IdentityMap({ db: tx, now: () => at - 1 }).resolve(ISSUER, SUB), person);
    throw new Error("interrupted");
  }), /interrupted/);
  assert.equal((await m.list(PLANE))[0].last_seen, null);
  assert.deepEqual(await many(), Array(26).fill(person));
  at += 59_999;
  assert.deepEqual(await next(), person);
  assert.deepEqual(await visits(), [{ first_seen: 100_000, last_seen: 100_000 }]);
  at += 2;
  assert.deepEqual(await many(), Array(26).fill(person));
  assert.deepEqual(await visits(), [{ first_seen: 100_000, last_seen: 100_000 }, { first_seen: 100_000, last_seen: at }]);
  assert.equal((await m.list(PLANE))[0].last_seen, at);
  // The first entry of a link already used before first_seen existed remains unknown.
  await db.run("UPDATE oiksys_identities SET first_seen=NULL");
  at += 60_001;
  assert.deepEqual(await next(), person);
  assert.deepEqual((await visits()).at(-1), { first_seen: null, last_seen: at });
});

test("map: a page can finish while another request still holds the minute's update", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "needs independent PostgreSQL connections",
}, async t => {
  const db = await testDb(t);
  const m = new IdentityMap({ db, now: () => 10 });
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const person = await m.resolve(ISSUER, SUB);
  await db.tx(async tx => {
    assert.deepEqual(await new IdentityMap({ db: tx, now: () => 60_011 }).resolve(ISSUER, SUB), person);
    // The other connections still see 10. A conditional UPDATE alone would wait for this transaction.
    const another = () => db.tx(async reader => {
      await reader.run("SET LOCAL lock_timeout='300ms'");
      return new IdentityMap({ db: reader, now: () => 60_012 }).resolve(ISSUER, SUB);
    });
    const answers = await Promise.allSettled(Array.from({ length: 25 }, another));
    for (const answer of answers) {
      if (answer.status === "rejected") throw answer.reason;
      assert.deepEqual(answer.value, person);
    }
  });
  assert.equal((await m.list(PLANE))[0].last_seen, 60_011);
});

test("map: a withdrawal between the read and the update leaves the new link unused", async t => {
  const m = await map(t);
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await m.resolve(ISSUER, SUB);
  const [{ last_seen, generation }] = await m.list(PLANE);
  let changed = false;
  const db = { ...m.db, query: async (sql, params) => {
    if (!changed && sql.includes("SET last_seen")) {
      changed = true;
      await m.unlink(ISSUER, SUB, ADMIN);
      await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
    }
    return m.db.query(sql, params);
  } };
  assert.equal(await new IdentityMap({ db, now: () => last_seen + 60_001 }).resolve(ISSUER, SUB), null);
  const [replacement] = await m.list(PLANE);
  assert.notEqual(replacement.generation, generation);
  assert.equal(replacement.last_seen, null);
});

test("map: with no link there is no person, and signing in creates nothing", async t => {
  const m = await map(t);
  assert.equal(await m.resolve(ISSUER, SUB), null);
  assert.equal((await m.db.query("SELECT COUNT(*)::int AS n FROM oiksys_users"))[0].n, 0);
  await fails(() => m.resolve("http://id.oiksys.test/", SUB), "invalid_identity");
  await fails(() => m.resolve(ISSUER, ""), "invalid_identity");
});

test("map: whoever exists in Plane keeps their UUID; the link is idempotent and is not reassigned", async t => {
  const m = await map(t);
  assert.deepEqual(await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN), { id: PLANE, created: true });
  assert.deepEqual(await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN), { id: PLANE, created: false });
  assert.deepEqual(link(await m.resolve(ISSUER, SUB)), { id: PLANE, plane_user_id: PLANE });
  const other = "00000000-0000-4000-8000-000000000002";
  await fails(() => m.linkPlaneUser(ISSUER, SUB, other, ADMIN), "identity_taken");
  await fails(() => m.linkPlaneUser(ISSUER, "otro-sub", PLANE, ADMIN), "user_has_identity");
  assert.equal((await m.db.query("SELECT COUNT(*)::int AS n FROM oiksys_users"))[0].n, 1, "the failure does not leave a person half made");
  // Another identity provider (another issuer) can link the same person.
  assert.equal((await m.linkPlaneUser("https://otro.oiksys.test/", "x", PLANE, ADMIN)).created, true);
  await fails(() => m.linkPlaneUser(ISSUER, SUB, PLANE, "no-uuid"), "invalid_actor");
});

test("map: a new person without Plane, later link, deactivation and withdrawal audited", async t => {
  const m = await map(t);
  const { id } = await m.createUser(ISSUER, SUB, ADMIN);
  assert.notEqual(id, SUB, "the user.id is not the sub of the identity provider");
  assert.deepEqual(link(await m.resolve(ISSUER, SUB)), { id, plane_user_id: null });
  await fails(() => m.createUser(ISSUER, SUB, ADMIN), "identity_taken");
  assert.equal(await m.linkPlane(id, PLANE, ADMIN), true);
  assert.equal(await m.linkPlane(id, PLANE, ADMIN), false);
  await fails(() => m.linkPlane(id, "00000000-0000-4000-8000-000000000003", ADMIN), "user_conflict");
  await fails(() => m.linkPlaneUser("https://otro.oiksys.test/", "y", PLANE, ADMIN), "plane_user_taken");
  // Who somebody else is here is not a free user of Plane, whether that person has one or not. Their own is.
  const other = await m.createUser(ISSUER, "otra-persona", ADMIN), third = await m.createUser(ISSUER, "tercera-persona", ADMIN);
  for (const taken of [id, third.id]) await fails(() => m.linkPlane(other.id, taken, ADMIN), "plane_user_taken");
  assert.equal(await m.linkPlane(other.id, other.id, ADMIN), true);
  assert.equal(await m.setStatus(id, "disabled", ADMIN), true);
  assert.equal(await m.resolve(ISSUER, SUB), null, "a deactivated person does not come in");
  assert.equal(await m.setStatus(id, "active", ADMIN), true);
  assert.equal(await m.unlink(ISSUER, SUB, ADMIN), true);
  assert.equal(await m.resolve(ISSUER, SUB), null);
  const actions = (await m.db.query("SELECT action FROM oiksys_identity_audit ORDER BY id")).map(r => r.action);
  assert.deepEqual(actions, ["user_created", "identity_linked", "plane_linked", ...Array(2).fill(["user_created", "identity_linked"]).flat(), "plane_linked", "user_disabled", "user_active", "identity_unlinked"]);
  await assert.rejects(m.db.query("DELETE FROM oiksys_identity_audit"), "the audit is only added to");
});

test("map: adopting records the run; repeating in the same one is idempotent and what came before is rejected", async t => {
  const m = await map(t), other = "00000000-0000-4000-8000-000000000002", RUN = "20261030T120000Z";
  assert.deepEqual(await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN), { id: PLANE, adopted: true });
  assert.deepEqual(await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN), { id: PLANE, adopted: false }, "a retry after a lost answer");
  await fails(() => m.adopt(ISSUER, SUB, PLANE, "otra-ejecucion", ADMIN), "preexisting");
  // Linked before by another way (another administrator, between the preflight and the POST): the adoption does not
  // make it its own.
  await m.linkPlaneUser(ISSUER, "previo", other, ADMIN);
  await fails(() => m.adopt(ISSUER, "previo", other, RUN, ADMIN), "preexisting");
  await fails(() => m.adopt(ISSUER, "nuevo-sub", other, RUN, ADMIN), "preexisting");
  await fails(() => m.adopt(ISSUER, SUB, PLANE, "with spaces", ADMIN), "invalid_request");
});

test("map: undoing the adoption only touches what that run created, all or nothing", async t => {
  const m = await map(t), other = "00000000-0000-4000-8000-000000000002", RUN = "20261030T120000Z";
  await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN);
  // An earlier link, «linked» again, is not withdrawn or deactivated.
  await m.linkPlaneUser(ISSUER, "previo", other, ADMIN);
  assert.equal((await m.linkPlaneUser(ISSUER, "previo", other, ADMIN)).created, false);
  await fails(() => m.undoAdoption(ISSUER, "previo", other, RUN, ADMIN), "not_adopted");
  assert.deepEqual(link(await m.resolve(ISSUER, "previo")), { id: other, plane_user_id: other }, "the earlier link stays");
  // Nor with another run, another sub or a person with another login.
  await fails(() => m.undoAdoption(ISSUER, SUB, PLANE, "otra-ejecucion", ADMIN), "not_adopted");
  await fails(() => m.undoAdoption(ISSUER, "otro", PLANE, RUN, ADMIN), "not_adopted");
  await m.linkPlaneUser("https://otro.oiksys.test/", "x", PLANE, ADMIN);
  await fails(() => m.undoAdoption(ISSUER, SUB, PLANE, RUN, ADMIN), "not_adopted");
  await m.unlink("https://otro.oiksys.test/", "x", ADMIN);
  const order = { issuer: ISSUER, subject: SUB, plane_user_id: PLANE, ejecucion: RUN };
  assert.equal(await m.administer("deshacer-adopcion", order, ADMIN, async () => true), true);
  assert.equal(await m.resolve(ISSUER, SUB), null);
  assert.equal((await m.db.query("SELECT status FROM oiksys_users WHERE id = $1", [PLANE]))[0].status, "disabled");
  await fails(() => m.undoAdoption(ISSUER, SUB, PLANE, RUN, ADMIN), "not_adopted", "repeating does nothing");
  const actions = (await m.db.query("SELECT action FROM oiksys_identity_audit WHERE user_id = $1 ORDER BY id", [PLANE])).map(r => r.action);
  assert.deepEqual(actions, ["user_adopted", "identity_linked", "identity_linked", "identity_unlinked", "identity_unlinked", "user_disabled"]);
});

test("map: withdrawing with the person and generation that were read does not take the login from another person", async t => {
  const m = await map(t), OWNER = "00000000-0000-4000-8000-000000000007", ok = async () => true;
  const read = async () => (await m.list()).find(r => r.issuer === ISSUER && r.subject === SUB);
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  const seen = await read();
  assert.match(seen.generation, /^[0-9a-f-]{36}$/, "the list gives the generation of the link");
  const order = { issuer: ISSUER, subject: SUB, user_id: seen.id, generation: seen.generation };
  // Interleaving: another administrator withdraws that login and links it to an owner before the order arrives.
  await m.unlink(ISSUER, SUB, ADMIN);
  await m.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
  assert.equal(await m.administer("retirar", order, ADMIN, ok), false, "the old order changes nothing");
  assert.deepEqual(link(await m.resolve(ISSUER, SUB)), { id: OWNER, plane_user_id: OWNER }, "the owner keeps their login");
  // Created again for the same person: another generation, so no either.
  await m.unlink(ISSUER, SUB, ADMIN);
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  assert.equal(await m.administer("retirar", order, ADMIN, ok), false);
  assert.equal((await m.resolve(ISSUER, SUB)).id, PLANE);
  // With what there is now, yes; and only that is left in the audit as withdrawn.
  const now = await read();
  assert.equal(await m.administer("retirar", { ...order, generation: now.generation }, ADMIN, ok), true);
  assert.equal(await m.resolve(ISSUER, SUB), null);
  const unlinked = (await m.db.query("SELECT user_id FROM oiksys_identity_audit WHERE action = 'identity_unlinked' ORDER BY id")).map(r => r.user_id);
  assert.deepEqual(unlinked, [PLANE, OWNER, PLANE], "the two withdrawn by hand and the one of the good order; none of the old ones");
  for (const bad of [{ user_id: "x" }, { generation: 7 }]) await fails(() => m.administer("retirar", { ...order, ...bad }, ADMIN, ok), "invalid_request");
});

test("map: withdrawing the login invalidates the adoption; undoing does not touch a link created again later", async t => {
  const m = await map(t), RUN = "20261030T120000Z";
  await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN);
  // Withdrawing and linking the same pair again by hand is another generation of the link.
  await m.unlink(ISSUER, SUB, ADMIN);
  await m.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN);
  await fails(() => m.undoAdoption(ISSUER, SUB, PLANE, RUN, ADMIN), "not_adopted");
  assert.deepEqual(link(await m.resolve(ISSUER, SUB)), { id: PLANE, plane_user_id: PLANE }, "the new link stays and the person is active");
  await fails(() => m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN), "preexisting", "the adoption does not come back to life");
});

test("map: an earlier BFF that withdraws and creates the link again (slot rollback) does not let the new one be undone", async t => {
  const m = await map(t), RUN = "20261030T120000Z";
  await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN);
  // An older BFF does not know oiksys_adoptions; it withdraws and links with its usual statements.
  await m.db.query("DELETE FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [ISSUER, SUB]);
  await m.db.query("INSERT INTO oiksys_identities VALUES ($1, $2, $3, $4, NULL)", [ISSUER, SUB, PLANE, Date.now()]);
  await fails(() => m.undoAdoption(ISSUER, SUB, PLANE, RUN, ADMIN), "not_adopted");
  await fails(() => m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN), "preexisting");
  assert.deepEqual(link(await m.resolve(ISSUER, SUB)), { id: PLANE, plane_user_id: PLANE }, "the link created again stays");
});

test("map: the origin belongs to one issuer and one active person; another issuer or a deactivation does not inherit it", async t => {
  const m = await map(t), RUN = "20261030T120000Z", OTHER = "https://otro.oiksys.test/";
  await m.adopt(ISSUER, SUB, PLANE, RUN, ADMIN);
  // Withdrawing the login of issuer A and linking the same sub with issuer B.
  await m.unlink(ISSUER, SUB, ADMIN);
  await m.linkPlaneUser(OTHER, SUB, PLANE, ADMIN);
  await fails(() => m.undoAdoption(OTHER, SUB, PLANE, RUN, ADMIN), "not_adopted");
  await fails(() => m.adopt(OTHER, SUB, PLANE, RUN, ADMIN), "preexisting");
  // A retry with the person deactivated: it is not taken as done.
  const n = await map(t), p2 = "00000000-0000-4000-8000-000000000005";
  await n.adopt(ISSUER, "s5", p2, RUN, ADMIN);
  await n.setStatus(p2, "disabled", ADMIN);
  await fails(() => n.adopt(ISSUER, "s5", p2, RUN, ADMIN), "preexisting");
  await fails(() => n.undoAdoption(ISSUER, "s5", p2, RUN, ADMIN), "not_adopted");
});

test("map: two instances linking the same identity at once: one links and the other finds it done", async t => {
  const db = await testDb(t), a = new IdentityMap({ db }), b = new IdentityMap({ db });
  const results = await Promise.all([a.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN), b.linkPlaneUser(ISSUER, SUB, PLANE, ADMIN)]);
  assert.deepEqual(results.map(r => r.created).sort(), [false, true]);
  assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM oiksys_identity_audit WHERE action='identity_linked'"))[0].n, 1);
});
