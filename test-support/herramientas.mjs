// Fixtures de las herramientas del equipo (corte 3): manifiestos, bundles publicados como lo hará el operador, la foto
// del catálogo y un BFF real con Postgres en WASM. Todo sintético.
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createBffServer } from "../src/server.mjs";
import { validarManifiesto } from "../src/herramientas.mjs";
import { ToolRegistry, bundleDigest } from "../src/tool-registry.mjs";
import { build } from "./build.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "./pg.mjs";
import { tempDir } from "./tmp.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
export const OWNER = "00000000-0000-4000-8000-000000000001", ANA = "00000000-0000-4000-8000-000000000002",
  BEA = "00000000-0000-4000-8000-000000000003", GUEST = "00000000-0000-4000-8000-000000000005";

const fixtureRegistries = new Map();
export async function registerFixture(root, manifest, dir) {
  const db = fixtureRegistries.get(root), valid = validarManifiesto(manifest);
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

export function manifiesto(nombre = "resumen", over = {}) {
  return { schema: "oiksys-modulo.v1", nombre, titulo: "Resumen de prueba", descripcion: "Una herramienta sintética.",
    tipo: "herramienta-ligera", ruta: `/m/${nombre}/`, version: "0.1.0", dueno: { nombre: "Persona de ejemplo", correo: "persona@ejemplo.invalid" },
    capacidades: [{ id: "clientes.listar", version: "1" }, { id: "anuncios.totales", version: "1" }], permisos: ["anuncios:leer"],
    datos_propios: null, publicacion: { nivel: "general" }, ...over };
}
// Publica una versión como lo hará el operador: <raíz>/<nombre>/<versión>/ y el enlace `actual`.
export async function publicar(raiz, m, ficheros = {}, { activar = true } = {}) {
  const dir = join(raiz, m.nombre, m.version);
  await mkdir(join(dir, "assets"), { recursive: true });
  await writeFile(join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  const todos = { "index.html": `<!doctype html><title>${m.version}</title>`, "assets/app-AbCd1234.js": "export {};", ...ficheros };
  for (const [ruta, contenido] of Object.entries(todos)) { await mkdir(join(dir, ruta, ".."), { recursive: true }); await writeFile(join(dir, ruta), contenido); }
  await registerFixture(raiz, m, dir);
  if (activar) await activarVersion(raiz, m.nombre, m.version);
  return dir;
}
// Cambio atómico del enlace: uno nuevo al lado y rename encima.
export async function activarVersion(raiz, nombre, version) {
  const tmp = join(raiz, nombre, `.actual-${randomUUID()}`);
  await symlink(version, tmp); await rename(tmp, join(raiz, nombre, "actual"));
}
// La foto del catálogo con dos lecturas de equipo y una acción (que la caja nunca atiende).
export function fotoCatalogo() {
  const cap = (id, extra = {}) => ({ id, version: "1", dueno: "anuncios", contrato: "x.v1", documento: "https://ejemplo.invalid/c", tipo: "lectura",
    permisos: ["anuncios:leer"], por_cliente: true, acceso: "persona", visibilidad: "equipo", estabilidad: "estable", datos_personales: false, consumidores: [], ...extra });
  return { oiksys_sha: "0".repeat(40), catalogo: { openapi: "3.1.0", info: { title: "c", version: "1", "x-oiksys-catalogo": "oiksys-capacidades.v1" }, paths: {
    "/api/anuncios/v1/clients": { get: { operationId: "clientes.listar", summary: "s", "x-oiksys-capacidad": cap("clientes.listar", { por_cliente: false }) } },
    "/api/anuncios/v1/clients/{client_id}/totals": { get: { operationId: "anuncios.totales", summary: "s",
      parameters: [{ name: "client_id", in: "path" }, { name: "since", in: "query" }, { name: "until", in: "query" }],
      "x-oiksys-capacidad": cap("anuncios.totales") } },
  } } };
}

// El BFF de verdad, con Postgres en WASM; Plane (/nexo/me), sintético.
// `raiz`: otra carpeta de herramientas ya publicadas (p. ej., por el kit); `catalogo`: otra foto del catálogo.
export async function bff(t, { herramientas = true, permiso, construir = false, dist: built = null, names = {}, raiz: otraRaiz = null, catalogo = fotoCatalogo, buscador = false, newFrame = false, frameDefault = false, views = false, marca = null, key = randomBytes(32), now = Date.now, acciones = false, signer = null, ownerFetch = null, planeFetch = null } = {}) {
  const directorio = await tempDir(t, "herr-bff-"), raiz = otraRaiz ?? join(directorio, "herramientas"), dist = built ?? join(directorio, "dist");
  if (!otraRaiz) await mkdir(raiz);
  if (construir) await build(dist, marca ? { marca } : {}); else if (!built) await mkdir(dist);
  const tokens = new Map(), roles = { [ANA]: 15, [BEA]: 15, [GUEST]: 5, [OWNER]: 20 };
  const db = await testDb(t);
  fixtureRegistries.set(raiz, db);
  t.after(() => fixtureRegistries.delete(raiz));
  for (const name of await readdir(raiz).catch(() => [])) {
    const path = join(raiz, name, "actual");
    try { const manifest = JSON.parse(await readFile(join(path, "oiksys-modulo.json"), "utf8")); await registerFixture(raiz, manifest, path); } catch {}
  }
  const server = createBffServer({ dist, websDir: join(directorio, "webs"), key, secret: "synthetic-herramientas-" + "s".repeat(40),
    ownerIds: [OWNER], matrix, workspace: "demo", buscador, newFrame, frameDefault, views,
    ...(signer ? { identity: { signer, isInternalRequest: async () => true } } : {}), herramientas: herramientas ? { dir: raiz, acciones } : null }, {
    db, now, permisoHerramienta: permiso ? async (personId, toolId, tx) => {
      // Inside a write's transaction (views), the same handle: PGlite has one connection.
      const [tool] = await (tx ?? db).query("SELECT name FROM tool_registry WHERE id=$1", [toolId]);
      return permiso(personId, tool?.name);
    } : undefined, catalogo: async () => catalogo(),
    fetchImpl: async (url, options) => {
      if (ownerFetch && String(url).startsWith('http://proxy:8081/')) return ownerFetch(url, options);
      if (planeFetch && ["/nexo/estudio?", "/nexo/resultados?"].some(path => String(url).startsWith(INTERNAL_ORIGIN + path))) return planeFetch(url, options);
      if (url !== INTERNAL_ORIGIN + "/nexo/me?workspace=demo") return new Response("{}", { status: 503 });
      const id = tokens.get(options.headers.authorization.slice(7));
      return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: names[id] ?? "Persona" }, workspace: { slug: "demo", role: roles[id] }, projects: [] });
    },
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); });
  for (const [id, is_guest] of [[OWNER, false], [ANA, false], [BEA, false], [GUEST, true]]) await server.roleStore.seen({ id, display_name: names[id] ?? "Persona", is_guest });
  for (const id of [ANA, BEA]) await server.db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function sesion(id) {
    const token = randomUUID(); tokens.set(token, id);
    return (await server.sessionStore.create({ access_token: token, refresh_token: "r", expires_at: Date.now() + 3600_000, user: { id } })).cookie;
  }
  const pedir = (ruta, cookie, opciones = {}) => fetch(base + ruta, { redirect: "manual", ...opciones, headers: { ...(cookie ? { cookie: `__Host-nexo=${cookie}` } : {}), ...opciones.headers } });
  return { server, raiz, base, sesion, pedir, dist };
}

// PoC de la revisión (G3): un iframe srcdoc dentro de una raíz de sombra declarativa del HTML estático, que el
// MutationObserver de la guarda no ve. Y las formas de escribirla que tiene que reconocer quien la rechaza.
export const SOMBRAS = [
  '<template shadowrootmode="open"><iframe srcdoc="<script src=/m/x/assets/hijo.js></script>"></iframe></template>',
  "<TEMPLATE ShadowRootMode=closed><iframe></iframe></TEMPLATE>",
  "<template\n\tshadowrootmode\n=\nopen>", "<template/shadowrootmode=open>", '<template title=">" shadowrootmode=open>',
  "<template shadowroot=open>", "<template SHADOWROOT='closed'>", "<template shadowrootclonable shadowrootmode=open>",
];
