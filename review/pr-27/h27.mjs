// The real BFF of the version in ROOT, with or without Plane (OIKSYS_INSTALLATION_DIR), six people, eight clients.
import { randomBytes, randomUUID } from "node:crypto"; import { once } from "node:events"; import { pathToFileURL } from "node:url"; import { mkdir } from "node:fs/promises"; import { join } from "node:path";
export const ROOT = process.env.ROOT; const im = p => import(pathToFileURL(ROOT + "/" + p));
export const { createBffServer } = await im("src/server.mjs"), { ClientRegistry, parseRegistryServices } = await im("src/clientes.mjs"), { testDb } = await im("test-support/pg.mjs"), { tempDir } = await im("test-support/tmp.mjs"),
  { SERVICES, INSTALLATION } = await im("src/installation.mjs"), { MATRIX } = await im("src/installation-roles.mjs"), { IdentityMap } = await im("src/auth-oidc/identity-map.mjs"), { parseServices, tokenHash } = await im("src/permisos.mjs"),
  em = await im("src/auth-oidc/emergencia.mjs"), th = await im("test-support/herramientas.mjs");
export const U = n => "00000000-0000-4000-8000-00000000000" + n, P = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
export const PEOPLE = { owner: U(1), admin: U(2), ana: U(3), bea: U(4), carla: U(5), guest: U(6), loose: U(7) };
export const PLANE = SERVICES.plane, ROLE = MATRIX.roles.map(r => r.id).find(r => !["admin", "client"].includes(r));
export async function start({ dist, membershipMode, invite, people = {} } = {}) {
  const closers = [], t = { after: f => closers.push(f) }, db = await testDb(t), tokens = new Map(), projects = new Map(), secret = randomBytes(32).toString("hex"), adsSecret = randomBytes(32).toString("hex"), dir = await tempDir(t, "p27-");
  const issuer = INSTALLATION.loginIssuer ?? "https://cuentas.example/", root = join(dir, "tools"); await mkdir(root); if (!dist) { dist = join(dir, "dist"); await mkdir(dist); }
  th.attachToolFixtures(t, root, db);
  await th.publicar(root, th.manifiesto("resumen", { capacidades: [], permisos: [] }));
  const map = new IdentityMap({ db });
  if (!PLANE) { await map.firstOwner(issuer, "owner", PEOPLE.owner); for (const [k, id] of Object.entries(PEOPLE)) { if (k !== "owner") { await db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]); await map.bind(db, issuer, k, id, PEOPLE.owner); if (k !== "loose") await db.run("INSERT INTO local_membership VALUES ($1,$2)", [id, k === "guest" ? "client" : "team"]); }
    await db.run("INSERT INTO identities VALUES ($1,$2,true) ON CONFLICT DO NOTHING", [id, k]); } }
  const internal = async (req, purpose) => purpose === "proxy";
  const server = createBffServer({ key: randomBytes(32), secret: "s".repeat(40), ownerIds: [PEOPLE.owner], matrix: MATRIX, workspace: "demo", dist, buscador: true, clientesPanel: "1", newFrame: true, frameDefault: true, herramientas: { dir: root }, websDir: join(dir, "webs"),
    identity: { signer: {}, isInternalRequest: internal }, clientRegistry: { services: parseRegistryServices(JSON.stringify({ mcp: { token_sha256: tokenHash(secret), client_registry: "read" } })) },
    permisos: { services: parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(secret), apps: ["*"], directorio: "read" }, anuncios: { token_sha256: tokenHash(adsSecret), apps: ["anuncios"] } })) },
    ...(PLANE ? (membershipMode ? { membershipMode } : {}) : { membershipMode: "1", oidc: { entrada: true, client: { issuer } }, ...(invite ? { puertaAltas: invite } : {}) }) },
  { db, fetchImpl: async (url, o) => { const id = tokens.get(o?.headers?.authorization?.slice(7)); if (!id) throw new Error("external"); if (projects.get("down")) return new Response("{}", { status: 503 });
    return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: people[Object.keys(PEOPLE).find(k => PEOPLE[k] === id)] ?? "Persona" }, workspace: { slug: "demo", role: id === PEOPLE.guest ? 5 : id === PEOPLE.owner ? 20 : 15 }, projects: (projects.get(id) ?? []).map(p => ({ id: p, name: "X", identifier: "X", role: 15 })) }); } });
  server.keepAliveTimeout = 120000; await server.membershipReady; server.listen(0, "127.0.0.1"); await once(server, "listening"); closers.push(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  if (PLANE) for (const [k, id] of Object.entries(PEOPLE)) if (k !== "loose") await server.roleStore.seen({ id, display_name: "Persona", is_guest: k === "guest" });
  await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [PEOPLE.admin, PEOPLE.owner]); for (const k of ["ana", "bea"]) await db.run("INSERT INTO role_assignments VALUES ($1,$3,$2,0)", [PEOPLE[k], PEOPLE.owner, ROLE]);
  const reg = new ClientRegistry(db), ok = async () => true, c = {};
  for (const [k, p] of [["Ads", P(1)], ["Crm", P(2)], ["Plan", P(3)], ["Tab", P(4)], ["Old", P(5)], ["Moved", P(6)], ["Bare"], ["Other"]]) c[k] = (await reg.create(PEOPLE.owner, { name: "Zz" + k, ...(p ? { plane_project_id: p } : {}) }, ok)).id;
  await reg.update(PEOPLE.owner, c.Moved, { version: 1, plane_project_id: P(7) }, ok); await reg.update(PEOPLE.owner, c.Old, { version: 1, state: "archived" }, ok);
  const base = "http://127.0.0.1:" + server.address().port, cookies = {};
  const login = async k => { const id = PEOPLE[k]; if (PLANE) { const tk = randomUUID(); tokens.set(tk, id); return (await server.sessionStore.create({ access_token: tk, refresh_token: "r", expires_at: Date.now() + 3600000, scope: "nexo", user: { id } })).cookie; } return (await server.sessionStore.create({ provider: "oidc", issuer, subject: k, user: { id }, name: k, mfa: true })).cookie; };
  for (const k in PEOPLE) cookies[k] = "__Host-nexo=" + await login(k);
  const as = async (k, path, init = {}) => { const r = await fetch(base + path, { redirect: "manual", ...init, headers: { ...(k ? { cookie: cookies[k] ?? k } : {}), ...init.headers } }), s = await r.text(); let b = s; try { b = JSON.parse(s); } catch { } return { s: r.status, b, h: r.headers }; };
  const csrf = {}; const write = async (k, m, path, body) => { csrf[k] ??= (await as(k, "/auth/session")).b.csrf_token; return as(k, path, { method: m, headers: { origin: INSTALLATION.origin, "content-type": "application/json", "x-csrf-token": csrf[k] }, body: JSON.stringify(body) }); };
  const grant = async (...changes) => { const version = (await as("owner", "/api/admin/permisos")).b.version; const r = await write("owner", "PUT", "/api/admin/permisos", { version, changes }); return r; };
  const svc = (path, s = secret) => as(null, path, { headers: { authorization: "Bearer " + s } });
  return { db, server, base, c, as, write, grant, svc, secret, adsSecret, projects, cookies, login, map, issuer, close: async () => { for (const f of closers.reverse()) await f(); } };
}
