// The tools the team has handed in (oiksys-handed-in.v1): what whoever administers sees, opens and publishes. The portal
// does not reach the Git host and never has its key: the collector, a program apart, leaves here one copy of each version
// (deploy/herramientas/collector.mjs), and this only reads it. A version is named by the SHA-256 of its copy, from the
// page to the publication: what is published is what was opened, whatever arrives meanwhile.
import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { extname, join } from "node:path";
import { claimed, holdsAddress } from "./characters.mjs";
import { sameLook } from "./same-look.mjs";
import { verifiedDigest, ToolRegistry } from "./tool-registry.mjs";
import { ToolReturns, currentVersion, later, named, reasonOf } from "./tool-returns.mjs";
import { UUID } from "./roles.mjs";
import { MIME_TYPES, SEGMENT, validateManifest } from "./tools.mjs";

export const HANDED_IN = "oiksys-handed-in.v1", FOLDER = ".handed-in";
// Where a version is tried: beside the tools and never below the address of one, because the policy of a published page lets
// it load whatever is there. No tool can have a name with «~».
export const trialAddress = (digest) => `/m/~${digest}/`;
const ROUTE = /^\/api\/admin\/handed-in(?:\/(look|publish|return|withdraw|[0-9a-f]{64}))?$/, METHODS = { list: "GET", look: "POST", publish: "POST", return: "POST", withdraw: "POST", trial: "GET" };
/** What waits in Inicio of whoever asks: for who administers, what has arrived; for each person, what was returned to them. */
export const TURN = "/api/bff/v1/handed-in";
/** Where the page of a version that is being tried asks, before each read, whether it can still be opened. */
export const accessOf = (digest) => `/api/admin/handed-in/${digest}`;
export const handedInRoute = (path) => ROUTE.test(path);
const DIGEST = /^[0-9a-f]{64}$/;
const sha256 = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fail = (status, error) => ({ status, body: { error } });
// What a version is, beside the one that it says it brings back: the collector looked at the source of both.
const beside = (one, other) => (!one.source || !other.source ? null : one.source.own !== other.source.own ? "changed" : one.source.kit !== other.source.kit ? "kit" : "same");
// What the publisher refuses, and is of the tool. Anything else is a fault of the portal.
const REFUSALS = new Set(["name_in_use", "tool_identity_mismatch", "area_title_conflict", "tool_bundle_collision", "review_digest_mismatch"]);
// `published_at` is when somebody approved a version, below zero until it is in use: one that is cut there never was, and nobody published it.
// The one in use always was, also if the answer of the publisher was lost.
const used = (row, live) => row.published_at > 0 || row.version === live;
class Stop extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }

export class HandedIn {
  /**
   * @param {object} o
   *   collector: { look(): Promise<{ state }>, publish(operation) }: what is beside the portal, and writes
   *   permissions: PermissionsStore · published: PublishedTools · catalogue: () => the reads of the box
   */
  constructor({ dir, db, collector, permissions, published, now = Date.now }) { Object.assign(this, { dir: join(dir, FOLDER), db, collector, permissions, published, now, returns: new ToolReturns({ db, permissions, now }) }); }

  /** What the collector left, for whoever has to say when it was read. */
  index() { return this.#index(); }
  async #index() {
    try {
      const value = JSON.parse(await readFile(join(this.dir, "index.json"), "utf8"));
      if (!Array.isArray(value?.repositories)) throw new Error("invalid_index");
      // On an upgrade the portal may start before the first successful look. A legacy digest must
      // not open a trial or authorize a publication, even through a bookmarked URL.
      if (this.collector.requireRebuild) for (const repo of value.repositories) {
        for (const trial of Object.values(repo.versions)) if (trial.digest && trial.rebuilt !== true) {
          delete trial.digest;
          trial.refused = "build_pending";
        }
      }
      return value;
    } catch (error) { if (error.code === "ENOENT") return { looked: null, state: "never", repositories: [] }; throw error; }
  }

  // The kept copy with that SHA-256, checked against it each time, or null.
  async bundle(digest) {
    if (typeof digest !== "string" || !DIGEST.test(digest)) return null;
    try {
      const dir = join(await realpath(this.dir), digest);
      if (!(await lstat(dir)).isDirectory() || await verifiedDigest(dir) !== digest) return null;
      const manifest = validateManifest(JSON.parse(await readFile(join(dir, "oiksys-modulo.json"), "utf8")), { b2: false });
      if (!manifest || manifest.publicacion.nivel === "personal") return null;
      const { nombre: owner, correo: address = null } = JSON.parse(await readFile(join(dir, "oiksys-modulo.json"), "utf8")).dueno;
      return { dir, manifest, owner, address };
    } catch (error) {
      if (["ENOENT", "ENOTDIR"].includes(error.code) || error instanceof SyntaxError || error.message === "invalid_bundle_entry") return null;
      throw error;
    }
  }
  // Only a version that can still be opened: in a private repository that is there and not archived.
  async trial(digest) {
    const known = (await this.#index()).repositories.some((one) => !one.public && !one.gone && !one.archived && Object.values(one.versions).some((v) => v.digest === digest));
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
    return { type, data: /\.(?:html|js|css)$/i.test(relative) ? Buffer.from(data.toString("utf8").replaceAll(manifest.ruta, () => trialAddress(digest))) : data };
  }

  #roles(manifest) {
    const all = this.permissions.editable, { nivel, roles } = manifest.publicacion;
    return nivel === "general" ? all : all.filter((role) => roles.includes(role.id));
  }
  /**
   * Who stops having a tool in use with that manifest, and who begins. Its roles say who it is for, and the permission of
   * the panel who of them has it: whoever begins gets the permission, except a role or a person to whom somebody said no.
   * `who` names exactly this change. It is null if nobody stops nor begins. A withdrawn one (`away`), or one whose first
   * publication was cut (`cut`), is nobody's now: whoever will have it begins. And `has` is who has it with its manifest of now.
   * `asSaid`: one that was cut would go exactly to whoever its own file says, which is what its page says without more.
   */
  async #change({ cut = false, ...tool }, manifest, tx = this.db) {
    const nobodys = tool.away || cut;
    const [before, after] = [tool.live, manifest].map((one) => ({ all: one.publicacion.nivel === "general", roles: this.#roles(one).map((role) => role.id) }));
    const said = new Map((await tx.query("SELECT role, permitido FROM permisos_herramientas_rol WHERE herramienta=$1", [tool.id])).map((row) => [row.role, row.permitido]));
    const grant = after.roles.filter((role) => !before.roles.includes(role) && !said.has(role));
    const had = (role) => before.roles.includes(role) && said.get(role) === true, will = (role) => after.roles.includes(role) && (said.get(role) === true || grant.includes(role));
    // Those with a permission of their own go by it, inside the roles of the tool.
    const people = [];
    for (const { id, name } of await tx.query("SELECT p.user_id AS id, i.name FROM permisos_herramientas_persona p LEFT JOIN identities i ON i.user_id=p.user_id WHERE p.herramienta=$1 AND p.permitido ORDER BY i.name, p.user_id", [tool.id])) {
      const person = await this.permissions.person(id, tx);
      // A name with @ is an address, and does not come out.
      if (person?.member_type === "team") people.push({ id, role: person.role, label: name && !holdsAddress(name) ? name : null });
    }
    const enters = (one, { role }) => one.all || one.roles.includes(role);
    const pick = (roles, persons) => ({ roles: this.permissions.editable.filter(({ id }) => roles(id)).map(({ id, label }) => ({ id, label })),
      people: people.filter((one) => persons(one) && !roles(one.role)).map(({ id, label }) => ({ id, label })) });
    const stops = nobodys ? { roles: [], people: [] } : pick((role) => had(role) && !will(role), (one) => enters(before, one) && !enters(after, one));
    const begins = pick((role) => will(role) && (nobodys || !had(role)), (one) => (nobodys || !enters(before, one)) && enters(after, one));
    const lists = [stops, begins].map(({ roles, people: some }) => [roles, some].map((all) => all.map((one) => one.id)));
    return { stops, begins, grant, has: pick(had, (one) => enters(before, one)), who: cut || lists.flat(2).length ? sha256([tool.id, manifest.version, lists]) : null,
      asSaid: cut && tool.live.version === manifest.version && !begins.people.length && begins.roles.length === after.roles.length };
  }
  // A cut between registration and switching the first link leaves a complete, private folder, and this only says what is in
  // it: a committed publication of this repository, with the exact bytes that were registered. Whoever puts it in use is an
  // accepted request of that same version (publish), never one that asks for something else.
  async #pending(tool, tx) {
    if (!tool.repository || tool.live) return null;
    const rows = await tx.query("SELECT version, digest FROM tool_bundles WHERE tool_id=$1 AND name=$2 AND source_commit IS NOT NULL", [tool.id, tool.name]);
    const [row] = rows.sort((a, b) => later(a.version, b.version) ? -1 : 1);
    if (!row) return null;
    const dir = join(this.published.dir, ".pending-" + tool.id, row.version);
    try {
      if (await verifiedDigest(dir) !== row.digest) return null;
      const manifest = validateManifest(JSON.parse(await readFile(join(dir, "oiksys-modulo.json"), "utf8")));
      if (manifest?.nombre === tool.name && manifest.version === row.version) return { ...row, manifest };
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    return null;
  }

  // What a withdrawn tool was when it was withdrawn: only the bytes that were registered as its own.
  async #kept(tool, tx) {
    const found = await this.published.kept(tool.name);
    const mine = found && (await tx.query("SELECT 1 FROM tool_bundles WHERE tool_id=$1 AND name=$2 AND version=$3 AND digest=$4", [tool.id, tool.name, found.manifest.version, found.digest])).length;
    return mine ? { ...found.manifest, digest: found.digest } : null;
  }

  async #inUse() {
    const active = new Map((await this.published.published()).map((tool) => [tool.id, tool]));
    return Promise.all((await this.published.registry.standing(this.db)).map(async row => {
      const away = row.withdrawn_at !== null, tool = { ...row, away, live: active.get(row.id) ?? (away ? await this.#kept(row, this.db) : null) };
      if (!tool.live && !away) tool.pending = await this.#pending(tool, this.db);
      return tool;
    }));
  }

  // Who made the version in use, by its own file, when it is not who the new one says: the name of before, and whether it looks the same
  // (then it is the address that changed). It proves nothing of either.
  async #otherMaker(mine, before, { owner, address }) {
    if (!before) return null;
    const dir = mine.live ? (await this.published.kept(mine.name))?.dir : join(this.published.dir, ".pending-" + mine.id, before.version);
    const maker = dir ? await readFile(join(dir, "oiksys-modulo.json"), "utf8").then((text) => JSON.parse(text).dueno).catch(() => null) : null, plain = (text) => String(text ?? "").trim().toLowerCase();
    if (!maker) return null;
    const same = sameLook(maker.nombre) === sameLook(owner);
    return same && plain(maker.correo) === plain(address) ? null : { name: claimed(maker.nombre), same_name: same };
  }

  // A file for the person's agent. No session, repository address, unpublished source or trial digest
  // goes with it. Only a holder of the Git history can match the last reviewed commit.
  async edit(name, person, restore, mayUse) {
    if (person.is_guest !== false || (restore && !person.can_manage_roles)) return null;
    const [mine] = await this.published.registry.standing(this.db, { name });
    if (!mine?.repository || mine.name !== name) return null;
    const away = mine.withdrawn_at !== null;
    const live = away ? await this.#kept(mine, this.db) : (await this.published.active(name))?.manifest;
    if (!live || (!away && live.id !== mine.id) || (!person.can_manage_roles && (away || !await mayUse(live)))) return null;
    const repo = (await this.#index()).repositories.find(one => String(one.id) === mine.repository);
    if (!repo || repo.gone || repo.archived || repo.public || repo.name !== name) return null;
    const rows = (await this.db.query("SELECT version, source_commit AS commit, published_at FROM tool_bundles WHERE tool_id=$1 AND name=$2 AND source_commit IS NOT NULL", [mine.id, name]))
      .filter(row => used(row, live.version)).map(({ version, commit }) => ({ version, commit }));
    const pinned = version => rows.find(one => one.version === version && repo.versions[version]?.commit === one.commit && !repo.versions[version].moved);
    const published = pinned(live.version), old = restore && pinned(restore);
    if (!published || (restore && (!old || later(restore, live.version)))) return null;
    const last = repo.versions[currentVersion(repo)];
    const returned = last?.digest && (await this.db.query("SELECT 1 FROM oiksys_tool_returns WHERE repository=$1 AND digest=$2", [repo.id, last.digest])).length;
    return { schema_version: "oiksys-edit.v1", name, repository: repo.id, published, requested: named(person.display_name),
      reviewed: sha256(returned ? last.commit : published.commit), restore: old || null };
  }

  async #publications() {
    const rows = await this.db.query(`SELECT b.tool_id, b.version, b.source_commit, b.published_at, n.name
      FROM tool_bundles b LEFT JOIN identities n ON n.user_id=b.published_by WHERE b.source_commit IS NOT NULL`);
    return new Map(rows.map(row => [row.tool_id + "/" + row.source_commit, row]));
  }

  async read() {
    const index = await this.#index(), tools = await this.#inUse(), returned = await this.returns.all(), list = [], called = new Map();
    const publications = await this.#publications();
    const names = new Map((await this.db.query("SELECT user_id, name FROM identities WHERE user_id = ANY($1)", [tools.filter((one) => one.away).map((one) => one.withdrawn_by)])).map((row) => [row.user_id, named(row.name)]));
    for (const repository of index.repositories) {
      const version = currentVersion(repository), last = repository.versions[version] ?? {};
      const row = { repository: repository.id, name: repository.name, version, moved: last.moved === true, notices: repository.notices ?? [] };
      const mine = tools.find((tool) => tool.repository === String(repository.id)), live = mine?.live && !mine.away ? { version: mine.live.version } : null;
      // In use with its repository deleted, it is still here to be withdrawn.
      if (repository.gone && !live) continue;
      if (!repository.public && !repository.gone && !repository.archived) {
        // Who published each one that has been in use, with the commit that they approved.
        const published = (number) => { const one = mine?.live && !later(number, mine.live.version) && publications.get(mine.id + "/" + repository.versions[number]?.commit); return one && one.version === number && used(one, mine.live.version) ? one : null; };
        row.history = Object.entries(repository.versions).filter(([, entry]) => !entry.refused || entry.refused === "copy_evicted")
          .sort(([a], [b]) => later(a, b) ? -1 : 1).map(([number, entry]) => {
            const recorded = published(number), restore = entry.restore && later(number, entry.restore) && published(entry.restore) ? entry.restore : null;
            return { version: number, requested: claimed(entry.requested), submitted: claimed(entry.submitted),
              owner: claimed(entry.owner), restore, restored: restore && beside(entry, repository.versions[restore]),
              published: recorded ? { by: named(recorded.name), at: Math.abs(recorded.published_at) } : null,
              recoverable: Boolean(recorded && !entry.moved && repository.name === mine.name) };
          });
      }
      if (mine?.away) row.withdrawn = { version: mine.live?.version ?? null, at: Number(mine.withdrawn_at), by: names.get(mine.withdrawn_by) ?? null };
      if (live) { const { has, who } = await this.#change({ ...mine, away: true }, mine.live); Object.assign(row, { has, holds: who }); }
      const reason = repository.gone ? "gone" : repository.public ? "public" : repository.archived ? "archived" : version ? last.refused ?? null : "no_version", bundle = reason ? null : await this.bundle(last.digest);
      if (!bundle) { list.push({ ...row, state: "refused", reason: reason ?? "damaged", published: live }); continue; }
      const { manifest } = bundle, other = tools.some((tool) => tool.name === manifest.nombre && tool !== mine);
      const about = { title: manifest.titulo, text: manifest.descripcion, owner: claimed(bundle.owner), arrived: last.at ?? null, digest: last.digest, open: trialAddress(last.digest),
        reads: manifest.capacidades.map((one) => one.id), everybody: manifest.publicacion.nivel === "general", roles: this.#roles(manifest).map(({ id, label }) => ({ id, label })), published: live };
      const before = mine?.live ?? mine?.pending?.manifest;
      const different = before?.version === version && (mine.away ? mine.live.digest !== last.digest : mine.live ? await this.published.registry.resolve(mine.name, version, last.digest) !== mine.id : mine.pending.digest !== last.digest);
      const clash = other ? "name_in_use" : mine?.away && !mine.live ? "damaged" : mine && mine.name !== manifest.nombre ? "renamed" : different ? "other_version" : !about.roles.length ? "nobody" : null;
      const state = clash ? "refused" : before && later(version, before.version) ? "update" : mine?.away ? "withdrawn" : live ? "published" : "new";
      const cut = Boolean(mine?.pending);
      if (cut) about.unfinished = before.version;
      if ((cut && state === "new") || ["update", "withdrawn"].includes(state)) { const { stops, begins, who, asSaid } = await this.#change({ id: mine.id, away: mine.away, cut, live: before }, manifest); Object.assign(about, { stops, begins, who: asSaid ? null : who }); }
      if (state === "update") about.owner_before = await this.#otherMaker(mine, before, bundle);
      // Who would read why it is returned, or what was said when it was.
      if (["new", "update"].includes(state)) Object.assign(about, { reader: await this.returns.reader(bundle.address), returned: returned.get(`${repository.id} ${last.digest}`) ?? null });
      list.push({ ...row, ...about, state, ...(clash ? { reason: clash } : {}) });
      called.set(repository.id, manifest.nombre);
    }
    // Two that cannot be told apart by what they say of themselves: each one names the repository of the other.
    const said = (one) => [called.get(one.repository), sameLook(one.title)], open = list.filter((one) => one.state !== "refused");
    for (const one of open) one.twins = open.filter((other) => other !== one && said(other).some((text, i) => text === said(one)[i])).map((other) => other.name).sort((a, b) => a.localeCompare(b));
    return { schema_version: HANDED_IN, looked: index.looked, state: index.state, more: index.more === true, tools: list.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  async look() {
    const { state } = await this.collector.look();
    return { ...await this.read(), state };
  }

  /** What waits in Inicio of this person. What has arrived is only for whoever administers. */
  async turn(person) {
    const { repositories } = await this.#index();
    return { schema_version: HANDED_IN, returned: await this.returns.of(person.id, repositories),
      arrived: person.can_manage_roles ? (await this.read()).tools.filter((one) => ["new", "update"].includes(one.state) && !one.returned) : [] };
  }

  /**
   * Returns the last version of a tool to whoever made it, with the reason. `reader` is who the page said that would read it, or
   * null: if it is another by now, nothing is sent. It can still be published.
   */
  async giveBack(actor, body, authorized) {
    const { repository: id, digest, reader = null, reason: said, ...rest } = body ?? {}, reason = reasonOf(said);
    if (!Number.isSafeInteger(id) || typeof digest !== "string" || !DIGEST.test(digest) || !(reader === null || UUID.test(reader)) || Object.keys(rest).length) return fail(400, "invalid_return");
    if (!reason) return fail(400, "invalid_reason");
    const tool = (await this.read()).tools.find((one) => one.repository === id), bundle = tool?.digest === digest ? await this.bundle(digest) : null;
    if (!bundle) return fail(tool ? 409 : 404, tool ? "another_version" : "not_found");
    return this.db.tx(async (tx) => {
      // The same lock as a publication: one of the two is first, and the other one sees it.
      await this.permissions.lock(tx);
      if (!await authorized(tx)) return fail(403, "forbidden");
      if (!["new", "update"].includes(tool.state) || (await tx.query("SELECT 1 FROM tool_bundles b JOIN tool_registry r ON r.id=b.tool_id WHERE r.repository=$1 AND b.digest=$2", [id, digest])).length) return fail(409, "already_published");
      const found = await this.returns.reader(bundle.address, tx);
      if ((found.id ?? null) !== reader) return fail(409, "reader_changed");
      if (!await this.returns.save(tx, actor, tool, reason, reader)) return fail(409, "already_returned");
      return { status: 200, body: { version: tool.version, reader: found.name ?? null } };
    });
  }

  /**
   * Takes a tool in use away from everybody: it is not in a menu, its address does not open and an open page reads nothing more.
   * Its folder, its registration and its permissions stay as they are, and publishing it again brings them back. `holds`: who the
   * page said that has it, for the question that was read.
   */
  async withdraw(actor, body, authorized) {
    const { repository: id, version, holds = null, ...rest } = body ?? {};
    if (!Number.isSafeInteger(id) || typeof version !== "string" || !(holds === null || (typeof holds === "string" && DIGEST.test(holds))) || Object.keys(rest).length) return fail(400, "invalid_withdrawal");
    return this.db.tx(async (tx) => {
      await this.permissions.lock(tx);
      if (!await authorized(tx)) return fail(403, "forbidden");
      const { registry } = this.published;
      await registry.lock(tx);
      const mine = (await registry.standing(tx)).find((one) => one.repository === String(id) && one.withdrawn_at === null);
      const live = mine && (await this.published.active(mine.name, tx))?.manifest;
      if (!live) return fail(404, "not_published");
      if (live.version !== version) return fail(409, "another_version");
      const { has, who } = await this.#change({ id: mine.id, live, away: true }, live, tx);
      if (who !== holds) return fail(409, "who_changed");
      if (!await this.permissions.roles.mayManage(tx, actor.id, { roles: has.roles.map((one) => one.id), people: has.people.map((one) => one.id) })) return fail(403, "own_permissions");
      await registry.withdraw(tx, mine.id, actor.id, this.now());
      return { status: 200, body: { id: mine.id, name: mine.name, version } };
    });
  }

  /**
   * Publishes the copy with that SHA-256, for the people its manifest says. The first time it gives them the permission;
   * afterwards only to whoever begins to have it, and `who` says that whoever asks has read that: without it, or if it is
   * another by now, nothing is published. `authorized(tx)`: whoever asks, read again inside the transaction, or null.
   */
  async publish(actor, body, authorized) {
    if (!actor.can_manage_roles) return fail(403, "forbidden");
    const { repository: id, digest, who = null, ...rest } = body ?? {};
    if (!Number.isSafeInteger(id) || ![digest, who ?? digest].every((one) => typeof one === "string" && DIGEST.test(one)) || Object.keys(rest).length) return fail(400, "invalid_publication");
    const from = (await this.#index()).repositories.find((one) => one.id === id && !one.gone), found = Object.entries(from?.versions ?? {}).find(([, one]) => one.digest === digest);
    if (!found) return fail(404, "not_found");
    if (from.public) return fail(409, "public");
    if (from.archived) return fail(409, "archived");
    const [version, { commit, base }] = found, bundle = await this.bundle(digest);
    if (!bundle) return fail(409, "damaged");
    const { manifest } = bundle, name = manifest.nombre, roles = this.#roles(manifest).map(role => role.id);
    if (!roles.length) return fail(409, "nobody");
    const writer = async operation => {
      const reply = await this.collector.publish(operation);
      if (reply?.ok !== true) throw new Error("publisher_failed");
    };
    try {
      const done = await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        if (!await authorized(tx)) throw new Stop(403, "forbidden");
        const registry = new ToolRegistry(tx);
        await registry.lock(tx);
        const rows = await registry.standing(tx, { name, repository: id });
        const [mine] = rows;
        if (rows.length > 1 || (mine && (mine.repository !== String(id) || mine.name !== name))) throw new Stop(409, "name_in_use");
        // One that was withdrawn stays so until the last step: a cut on the way leaves it withdrawn.
        const away = Boolean(mine?.withdrawn_at);
        let live = away ? await this.#kept(mine, tx) : (await this.published.active(name, tx))?.manifest;
        const previous = live?.version ?? null;
        // One that was cut before it was in use is only compared with: this request can still be refused, and then nothing of
        // it has moved. If it is accepted, what it asked for is what is put in use, and the one before never is.
        const cut = mine && !away && !live ? await this.#pending(mine, tx) : null;
        live ??= cut?.manifest;
        if (mine && !live) throw new Stop(409, "damaged");
        let grant = roles, all = roles, people = [];
        if (live) {
          if (away && live.version === version && live.digest !== digest) throw new Stop(409, "other_version");
          if (!away && live.version === version) {
            if (await registry.resolve(name, version, digest, tx) !== mine.id) throw new Stop(409, "other_version");
            if (!cut) return { id: mine.id, again: true };
          }
          if (live.version !== version && !later(version, live.version)) throw new Stop(409, "older_version");
          // A returned delivery can still be published while a new copy based on the earlier release
          // waits for a decision. A new review must combine those changes too.
          if (base && live.version !== version && from.versions[live.version]?.commit !== base) throw new Stop(409, "base_changed");
          const change = await this.#change({ id: mine.id, away, cut: Boolean(cut), live }, manifest, tx);
          if (change.who !== who && !(change.asSaid && who === null)) throw new Stop(409, "who_changed");
          grant = change.grant;
          [all, people] = ["roles", "people"].map(kind => [change.stops, change.begins].flatMap(one => one[kind].map(each => each.id)));
          all.push(...grant);
        }
        if (!await this.permissions.roles.mayManage(tx, actor.id, { roles: all, people })) throw new Stop(403, "own_permissions");
        // The same version as before: it comes back as it was, and nothing else is written.
        if (away && live.version === version) { await registry.bringBack(tx, mine.id); return { id: mine.id, back: true }; }
        const uuid = await registry.register({ id: mine?.id, name, title: manifest.titulo, version, digest });
        if (!mine) await tx.run("UPDATE tool_registry SET repository=$2 WHERE id=$1", [uuid, id]);
        await this.permissions.writeTools(tx, actor.id, grant.map(role => ({ kind: "rol", subject: role, herramienta: uuid, permitido: true })));
        await tx.run("UPDATE tool_bundles SET source_commit=$4, published_by=$5, published_at=$6 WHERE tool_id=$1 AND name=$2 AND version=$3",
          [uuid, name, version, commit, actor.id, -this.now()]);
        const operation = { id: uuid, name, version, digest, previous };
        await writer({ command: "prepare", ...operation });
        return { ...operation, away, cut: cut?.version ?? null };
      });
      // Only a committed registration can become visible. Another publisher can have finished it meanwhile.
      const { away, cut, ...operation } = done, again = done.again || !done.back && await this.db.tx(async tx => {
        const registry = new ToolRegistry(tx);
        await registry.lock(tx);
        if (away) await registry.bringBack(tx, done.id);
        if (await registry.resolve(name, version, digest, tx) !== done.id) throw new Stop(409, "tool_identity_mismatch");
        const live = (await this.published.active(name, tx))?.manifest.version ?? null;
        if (live === version) return true;
        // The one that was cut can have been finished meanwhile by its own request: it is what this one was compared with.
        if (live !== done.previous && live !== cut) throw new Stop(409, "older_version");
        // This one is in use from here, and the one of now was until here. Nothing is written of any other: one that was cut stays as
        // never used, and a later one that somebody has just approved keeps who did it. Only an earlier program noted as used what was cut.
        if (live === null) await tx.run("UPDATE tool_bundles SET published_at=-abs(published_at) WHERE tool_id=$1", [done.id]);
        await tx.run("UPDATE tool_bundles SET published_at=abs(published_at) WHERE tool_id=$1 AND version = ANY($2)", [done.id, [version, live ?? version]]);
        await writer({ command: "activate", ...operation, previous: live });
        return false;
      });
      return { status: 200, body: { id: done.id, name, version, again } };
    } catch (error) {
      if (error instanceof Stop) return fail(error.status, error.code);
      if (REFUSALS.has(error.message)) return fail(409, error.message);
      throw error;
    }
  }
}

/** The addresses of the contract that are for whoever administers, once the session and, in a write, Origin and CSRF have been checked. */
export async function handleHandedIn(handedIn, person, { path, method, body, authorized }) {
  const [, part = "list"] = ROUTE.exec(path), operation = Object.hasOwn(METHODS, part) ? part : "trial";
  if (!handedIn) return fail(404, "not_found");
  if (person.is_guest !== false || !person.can_manage_roles) return fail(403, "forbidden");
  if (method !== METHODS[operation]) return fail(405, "method_not_allowed");
  if (operation === "list") return { status: 200, body: await handedIn.read() };
  if (operation === "look") return { status: 200, body: await handedIn.look() };
  if (operation === "publish") return handedIn.publish(person, await body(), authorized);
  if (operation === "return") return handedIn.giveBack(person, await body(), authorized);
  if (operation === "withdraw") return handedIn.withdraw(person, await body(), authorized);
  const tried = await handedIn.trial(part);
  return tried ? { status: 200, body: { schema_version: "oiksys-herramientas.acceso.v1", id: part, nombre: tried.manifest.nombre, version: tried.manifest.version } } : fail(404, "not_found");
}
