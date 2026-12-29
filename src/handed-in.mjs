// The tools the team has handed in (oiksys-handed-in.v1): what whoever administers sees, opens and publishes. The portal
// does not reach the Git host and never has its key: the collector, a program apart, leaves here one copy of each version
// (deploy/herramientas/collector.mjs), and this only reads it. A version is named by the SHA-256 of its copy, from the
// page to the publication: what is published is what was opened, whatever arrives meanwhile.
import { lstat, readFile, realpath } from "node:fs/promises";
import { extname, join } from "node:path";
import { bundleDigest } from "./tool-registry.mjs";
import { MIME_TYPES, SEGMENT, validateManifest } from "./tools.mjs";

export const HANDED_IN = "oiksys-handed-in.v1", FOLDER = ".handed-in";
export const TRIAL = /^\/~([0-9a-f]{64})(\/.*)?$/;
const ROUTE = /^\/api\/admin\/handed-in(?:\/(look|publish|[0-9a-f]{64}))?$/, METHODS = { list: "GET", look: "POST", publish: "POST", trial: "GET" };
/** Where the page of a version that is being tried asks, before each read, whether it can still be opened. */
export const accessOf = (digest) => `/api/admin/handed-in/${digest}`;
export const handedInRoute = (path) => ROUTE.test(path);
const DIGEST = /^[0-9a-f]{64}$/;
const later = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const fail = (status, error) => ({ status, body: { error } });
// What the publisher refuses, and is of the tool. Anything else is a fault of the portal.
const REFUSALS = new Set(["name_in_use", "tool_identity_mismatch", "area_title_conflict", "tool_bundle_collision", "review_digest_mismatch"]);
class Stop extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }

export class HandedIn {
  /**
   * @param {object} o
   *   collector: { look(): Promise<{ state }>, publish(operation, hooks) }: what is beside the portal, and writes
   *   permissions: PermissionsStore · published: PublishedTools · catalogue: () => the reads of the box
   */
  constructor({ dir, db, collector, permissions, published, now = Date.now }) { Object.assign(this, { dir: join(dir, FOLDER), db, collector, permissions, published, now }); }

  async #index() {
    try {
      const value = JSON.parse(await readFile(join(this.dir, "index.json"), "utf8"));
      if (!Array.isArray(value?.repositories)) throw new Error("invalid_index");
      return value;
    } catch (error) { if (error.code === "ENOENT") return { looked: null, state: "never", repositories: [] }; throw error; }
  }

  // The kept copy with that SHA-256, checked against it each time, or null.
  async bundle(digest) {
    if (typeof digest !== "string" || !DIGEST.test(digest)) return null;
    try {
      const dir = join(await realpath(this.dir), digest);
      if (!(await lstat(dir)).isDirectory() || await bundleDigest(dir) !== digest) return null;
      const manifest = validateManifest(JSON.parse(await readFile(join(dir, "oiksys-modulo.json"), "utf8")), { b2: false });
      if (!manifest || manifest.publicacion.nivel === "personal") return null;
      return { dir, manifest, owner: JSON.parse(await readFile(join(dir, "oiksys-modulo.json"), "utf8")).dueno.nombre };
    } catch (error) {
      if (["ENOENT", "ENOTDIR"].includes(error.code) || error instanceof SyntaxError || error.message === "invalid_bundle_entry") return null;
      throw error;
    }
  }
  // Only a version that can still be opened: in a private repository that is there.
  async trial(digest) {
    const known = (await this.#index()).repositories.some((one) => !one.public && !one.gone && Object.values(one.versions).some((v) => v.digest === digest));
    return known ? this.bundle(digest) : null;
  }
  /**
   * A file of the copy, to be opened from its own address. The build writes the address the tool will have, so where a
   * file says it, it says the one of the trial. Nothing else changes: the copy itself is never written.
   */
  async file({ dir, manifest }, digest, relative) {
    const parts = relative.split("/"), type = MIME_TYPES[extname(relative).toLowerCase()];
    if (!parts.every((part) => SEGMENT.test(part)) || !type || relative === "oiksys-modulo.json") return null;
    const asked = join(dir, ...parts);
    try { if (await realpath(asked) !== asked || !(await lstat(asked)).isFile()) return null; } catch { return null; }
    const data = await readFile(asked);
    return { type, data: /\.(?:html|js|css)$/i.test(relative) ? Buffer.from(data.toString("utf8").replaceAll(manifest.ruta, () => `${manifest.ruta}~${digest}/`)) : data };
  }

  #roles(manifest) {
    const all = this.permissions.editable, { nivel, roles } = manifest.publicacion;
    return nivel === "general" ? all : all.filter((role) => roles.includes(role.id));
  }
  async #inUse() {
    const active = new Map((await this.published.published()).map((tool) => [tool.id, tool]));
    const rows = await this.db.query("SELECT id, name, repository::text AS repository FROM tool_registry WHERE state='active'");
    return rows.map((row) => ({ ...row, live: active.get(row.id) ?? null }));
  }

  async read() {
    const index = await this.#index(), tools = await this.#inUse(), list = [];
    for (const repository of index.repositories) {
      if (repository.gone) continue;
      const versions = Object.keys(repository.versions).sort((a, b) => (later(a, b) ? -1 : 1)), version = versions[0] ?? null, last = repository.versions[version] ?? {};
      const row = { repository: repository.id, name: repository.name, version, moved: last.moved === true };
      const mine = tools.find((tool) => tool.repository === String(repository.id)), live = mine?.live ? { version: mine.live.version, path: mine.live.ruta } : null;
      const reason = repository.public ? "public" : last.refused ?? null, bundle = reason ? null : await this.bundle(last.digest);
      if (!bundle) { list.push({ ...row, state: "refused", reason: reason ?? "damaged", published: live }); continue; }
      const { manifest } = bundle, other = tools.some((tool) => tool.name === manifest.nombre && tool !== mine);
      const about = { title: manifest.titulo, text: manifest.descripcion, owner: bundle.owner, digest: last.digest, open: `${manifest.ruta}~${last.digest}/`,
        reads: manifest.capacidades.map((one) => one.id), everybody: manifest.publicacion.nivel === "general", roles: this.#roles(manifest).map(({ id, label }) => ({ id, label })), published: live };
      const clash = other ? "name_in_use" : live && mine.name !== manifest.nombre ? "renamed" : null;
      list.push({ ...row, ...about, ...(clash ? { state: "refused", reason: clash } : { state: !live ? "new" : later(version, live.version) ? "update" : "published" }) });
    }
    return { schema_version: HANDED_IN, looked: index.looked, state: index.state, tools: list.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  async look() {
    const { state } = await this.collector.look();
    return { ...await this.read(), state };
  }

  /**
   * Publishes the copy with that SHA-256, for the people its manifest says. The first time it gives them the permission;
   * afterwards the permission is not touched. `authorized(tx)`: whoever asks, read again inside the transaction, or null.
   */
  async publish(actor, body, authorized) {
    if (!actor.can_manage_roles) return fail(403, "forbidden");
    const { repository: id, digest } = body ?? {};
    if (!Number.isSafeInteger(id) || typeof digest !== "string" || !DIGEST.test(digest) || Object.keys(body).length !== 2) return fail(400, "invalid_publication");
    const from = (await this.#index()).repositories.find((one) => one.id === id && !one.gone), found = Object.entries(from?.versions ?? {}).find(([, one]) => one.digest === digest);
    if (!found) return fail(404, "not_found");
    if (from.public) return fail(409, "public");
    const [version, { commit }] = found, bundle = await this.bundle(digest);
    if (!bundle) return fail(409, "damaged");
    const mine = (await this.#inUse()).find((tool) => tool.repository === String(id));
    if (mine?.live) {
      if (mine.live.version === version) return { status: 200, body: { id: mine.id, name: mine.name, version, again: true } };
      if (!later(version, mine.live.version)) return fail(409, "older_version");
    }
    const roles = this.#roles(bundle.manifest).map((role) => role.id);
    if (!roles.length) return fail(409, "nobody");
    const operation = { command: mine?.live ? "update" : "publish", ...(mine?.live ? { id: mine.id } : {}), digest };
    try {
      const done = await this.collector.publish(operation, {
        // The order of every write of permissions: who administers does not change in the middle of this one.
        before: async (tx) => {
          await this.permissions.lock(tx);
          if (!await authorized(tx)) throw new Stop(403, "forbidden");
        },
        within: async (tx, tool) => {
          if (tool.first) {
            if (!await this.permissions.roles.mayManage(tx, actor.id, { roles })) throw new Stop(403, "own_permissions");
            await tx.run("UPDATE tool_registry SET repository=$2 WHERE id=$1", [tool.id, id]);
            await this.permissions.writeTools(tx, actor.id, roles.map((role) => ({ kind: "rol", subject: role, herramienta: tool.id, permitido: true })));
          }
          // Also when it goes on with one that was left half way: it is the tool of this repository, or it is not touched.
          const [row] = await tx.query("SELECT repository::text AS repository FROM tool_registry WHERE id=$1", [tool.id]);
          if (row?.repository !== String(id)) throw new Stop(409, "name_in_use");
          // Somebody else may have published a later one since this was asked.
          const live = tool.first ? null : await this.published.active(tool.name, tx);
          if (live && later(live.manifest.version, version)) throw new Stop(409, "older_version");
          await tx.run("UPDATE tool_bundles SET source_commit=$4, published_by=$5, published_at=$6 WHERE tool_id=$1 AND name=$2 AND version=$3",
            [tool.id, tool.name, tool.version, commit, actor.id, this.now()]);
        },
      });
      return { status: 200, body: { id: done.id, name: done.name, version: done.version, again: false } };
    } catch (error) {
      if (error instanceof Stop) return fail(error.status, error.code);
      if (REFUSALS.has(error.message)) return fail(409, error.message);
      throw error;
    }
  }
}

/** The four addresses of the contract, once the session and, in a write, Origin and CSRF have been checked. */
export async function handleHandedIn(handedIn, person, { path, method, body, authorized }) {
  const [, part = "list"] = ROUTE.exec(path), operation = Object.hasOwn(METHODS, part) ? part : "trial";
  if (!handedIn) return fail(404, "not_found");
  if (person.is_guest !== false || !person.can_manage_roles) return fail(403, "forbidden");
  if (method !== METHODS[operation]) return fail(405, "method_not_allowed");
  if (operation === "list") return { status: 200, body: await handedIn.read() };
  if (operation === "look") return { status: 200, body: await handedIn.look() };
  if (operation === "publish") return handedIn.publish(person, await body(), authorized);
  const tried = await handedIn.trial(part);
  return tried ? { status: 200, body: { schema_version: "oiksys-herramientas.acceso.v1", id: part, nombre: tried.manifest.nombre, version: tried.manifest.version } } : fail(404, "not_found");
}
