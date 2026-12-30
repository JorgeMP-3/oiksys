// Fixtures of the team's tools: manifests, bundles published as the operator will do it, the snapshot of the catalogue
// and a real BFF with Postgres in WASM. All synthetic.
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createBffServer } from "../src/server.mjs";
import { validateManifest } from "../src/tools.mjs";
import { ToolRegistry, bundleDigest } from "../src/tool-registry.mjs";
import { build } from "./build.mjs";
import { APPROVAL_SCOPE, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "./pg.mjs";
import { tempDir } from "./tmp.mjs";

import { MATRIX as matrix } from "../src/installation-roles.mjs";
export const OWNER = "00000000-0000-4000-8000-000000000001", ANA = "00000000-0000-4000-8000-000000000002",
  BEA = "00000000-0000-4000-8000-000000000003", GUEST = "00000000-0000-4000-8000-000000000005";

const fixtureRegistries = new Map();
export async function registerFixture(root, manifest, dir) {
  const db = fixtureRegistries.get(root), valid = validateManifest(manifest);
  if (!db || !valid) return;
  const registry = new ToolRegistry(db);
  const [existing] = await db.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", [manifest.nombre]);
  await registry.register({ id: existing?.id ?? null, name: manifest.nombre, title: manifest.titulo,
    version: manifest.version, digest: await bundleDigest(dir) });
}

export function attachToolFixtures(t, root, db) {
  fixtureRegistries.set(root, db);
  t.after(() => fixtureRegistries.delete(root));
}

export function toolManifest(name = "resumen", over = {}) {
  return { schema: "oiksys-modulo.v1", nombre: name, titulo: "Resumen de prueba", descripcion: "Una herramienta sintética.",
    tipo: "herramienta-ligera", ruta: `/m/${name}/`, version: "0.1.0", dueno: { nombre: "Persona de ejemplo", correo: "persona@ejemplo.invalid" },
    capacidades: [{ id: "clientes.listar", version: "1" }, { id: "anuncios.totales", version: "1" }], permisos: ["anuncios:leer"],
    datos_propios: null, publicacion: { nivel: "general" }, ...over };
}
// Publishes a version as the operator will do it: <root>/<name>/<version>/ and the link `actual`.
export async function publishTool(toolsRoot, m, files = {}, { activate = true } = {}) {
  const dir = join(toolsRoot, m.nombre, m.version);
  await mkdir(join(dir, "assets"), { recursive: true });
  await writeFile(join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  const all = { "index.html": `<!doctype html><title>${m.version}</title>`, "assets/app-AbCd1234.js": "export {};", ...files };
  for (const [file, content] of Object.entries(all)) { await mkdir(join(dir, file, ".."), { recursive: true }); await writeFile(join(dir, file), content); }
  await registerFixture(toolsRoot, m, dir);
  if (activate) await activateVersion(toolsRoot, m.nombre, m.version);
  return dir;
}
// Atomic change of the link: a new one beside it and a rename on top.
export async function activateVersion(toolsRoot, name, version) {
  const tmp = join(toolsRoot, name, `.actual-${randomUUID()}`);
  await symlink(version, tmp); await rename(tmp, join(toolsRoot, name, "actual"));
}
// The snapshot of the catalogue with two reads of the team and one action (which the box never attends).
export function catalogueSnapshot() {
  const cap = (id, extra = {}) => ({ id, version: "1", dueno: "anuncios", contrato: "x.v1", documento: "https://ejemplo.invalid/c", tipo: "lectura",
    permisos: ["anuncios:leer"], por_cliente: true, acceso: "persona", visibilidad: "equipo", estabilidad: "estable", datos_personales: false, consumidores: [], ...extra });
  return { oiksys_sha: "0".repeat(40), catalogo: { openapi: "3.1.0", info: { title: "c", version: "1", "x-oiksys-catalogo": "oiksys-capacidades.v1" }, paths: {
    "/api/anuncios/v1/clients": { get: { operationId: "clientes.listar", summary: "s", "x-oiksys-capacidad": cap("clientes.listar", { por_cliente: false }) } },
    "/api/anuncios/v1/clients/{client_id}/totals": { get: { operationId: "anuncios.totales", summary: "s",
      parameters: [{ name: "client_id", in: "path" }, { name: "since", in: "query" }, { name: "until", in: "query" }],
      "x-oiksys-capacidad": cap("anuncios.totales") } },
  } } };
}

// The real BFF, with Postgres in WASM; Plane (/nexo/me), synthetic. `toolsRoot`: another folder of tools already published
// (for example, by the kit); `catalogue`: another snapshot of the catalogue.
export async function bff(t, { rolesMatrix = matrix, tools = true, permission, buildPages = false, dist: built = null, names = {}, toolsRoot: givenRoot = null, catalogue = catalogueSnapshot, collector, search = false, views = false, key = randomBytes(32), now = Date.now, actions = false, signer = null, ownerFetch = null, planeFetch = null, wire = null, members = {}, projects = () => [], approvals = false, renderFrame, clientsPanel, services = {} } = {}) {
  const directory = await tempDir(t, "tools-bff-"), toolsRoot = givenRoot ?? join(directory, "herramientas"), dist = built ?? join(directory, "dist");
  if (!givenRoot) await mkdir(toolsRoot);
  if (buildPages) await build(dist); else if (!built) await mkdir(dist);
  const tokens = new Map(), roles = { [ANA]: 15, [BEA]: 15, [GUEST]: 5, [OWNER]: 20, ...members };
  const db = await testDb(t);
  fixtureRegistries.set(toolsRoot, db);
  t.after(() => fixtureRegistries.delete(toolsRoot));
  for (const name of await readdir(toolsRoot).catch(() => [])) {
    const path = join(toolsRoot, name, "actual");
    try { const manifest = JSON.parse(await readFile(join(path, "oiksys-modulo.json"), "utf8")); await registerFixture(toolsRoot, manifest, path); } catch {}
  }
  const server = createBffServer({ dist, websDir: join(directory, "webs"), key, secret: "synthetic-herramientas-" + "s".repeat(40),
    ownerIds: [OWNER], formatApprovalsEnabled: approvals, matrix: rolesMatrix, workspace: "demo", search, clientsPanel, ...services,
    get views() { return typeof views === "function" ? views() : views; },
    ...(signer ? { identity: { signer, isInternalRequest: async () => true } } : {}), tools: tools ? { dir: toolsRoot, actions } : null }, {
    db, now, renderFrame, collector, toolPermission: permission ? async (personId, toolId, tx) => {
      // Inside a write's transaction (views), the same handle: PGlite has one connection.
      const [tool] = await (tx ?? db).query("SELECT name FROM tool_registry WHERE id=$1", [toolId]);
      return permission(personId, tool?.name, toolId, tx);
    } : undefined, catalogue: async () => catalogue(),
    fetchImpl: async (url, options) => {
      // The connector of the agents (connected-agents.mjs), with its settings in `services`.
      if (wire && String(url).startsWith(services.agents.origin + "/")) return wire.fetch(url, options);
      if (ownerFetch && String(url).startsWith('http://proxy:8081/')) return ownerFetch(url, options);
      if (planeFetch && ["/nexo/estudio?", "/nexo/resultados?"].some(path => String(url).startsWith(INTERNAL_ORIGIN + path))) return planeFetch(url, options);
      if (url !== INTERNAL_ORIGIN + "/nexo/me?workspace=demo") return new Response("{}", { status: 503 });
      const id = tokens.get(options.headers.authorization.slice(7));
      return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: names[id] ?? "Persona" }, workspace: { slug: "demo", role: roles[id] }, projects: projects(id) });
    },
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); });
  for (const [id, is_guest] of [[OWNER, false], [ANA, false], [BEA, false], [GUEST, true]]) await server.roleStore.seen({ id, display_name: names[id] ?? "Persona", is_guest });
  for (const id of [ANA, BEA]) await server.db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function signIn(id, { ttl, anchor } = {}) {
    const token = randomUUID(); tokens.set(token, id);
    // The sample provider has no refresh endpoint. Keep its credentials valid through the last refresh window.
    const expires_at = now() + (ttl ? ttl + 60_000 : 3600_000);
    return (await server.sessionStore.create({ access_token: token, ...(approvals ? { scope: APPROVAL_SCOPE } : {}), refresh_token: "r", expires_at, user: { id }, ...anchor }, ttl)).cookie;
  }
  const request = (path, cookie, options = {}) => fetch(base + path, { redirect: "manual", ...options, headers: { ...(cookie ? { cookie: `__Host-nexo=${cookie}` } : {}), ...options.headers } });
  return { server, toolsRoot, base, signIn, request, dist };
}

// Proof of concept from the review: a srcdoc iframe inside a declarative shadow root of the static HTML, which the
// guard's MutationObserver does not see. And the ways of writing it that whoever rejects it has to recognize.
export const SHADOW_ROOTS = [
  '<template shadowrootmode="open"><iframe srcdoc="<script src=/m/x/assets/hijo.js></script>"></iframe></template>',
  "<TEMPLATE ShadowRootMode=closed><iframe></iframe></TEMPLATE>",
  "<template\n\tshadowrootmode\n=\nopen>", "<template/shadowrootmode=open>", '<template title=">" shadowrootmode=open>',
  "<template shadowroot=open>", "<template SHADOWROOT='closed'>", "<template shadowrootclonable shadowrootmode=open>",
];
