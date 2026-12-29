// The company as its people see it, in PostgreSQL: its name, its logo, its word for a client and the menu of each role, in
// versions (docs/contracts/oiksys-company-v1.md). The site folder of the installation gives the first one. None of it is a
// permission.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { CLIENT_NOUN, installationFile, SITE } from "./installation.mjs";
import { changedParts, nameProblem, nounProblem, tidy } from "../public/_frame/v1/company-model.js";
import { companyLogo, keptLogo } from "./company-logo.mjs";

const LIMIT = 20, CURRENT = "company.current", PREVIOUS = "company.previous", LOGO = "company.logo.";
export class CompanyError extends Error {
  constructor(status, code, detail = {}) {
    super(code);
    this.status = status;
    this.error = { code, ...detail };
  }
}
function requireValue(ok, code = "invalid_request") {
  if (!ok) throw new CompanyError(422, code);
}
const record = value => value && typeof value === "object" && !Array.isArray(value);
const parsed = text => { try { return JSON.parse(text); } catch { return null; } };
const menusOf = value => record(value) && Object.values(value).every(menu => menu === null || Array.isArray(menu) && menu.every(id => typeof id === "string"));
/** A version as it was kept, or null when this release cannot read it or could not write its pages. */
function readable(row) {
  const { id, company, folder } = record(row) ? row : {};
  if (!Number.isSafeInteger(id) || id < 1 || !record(company) || !menusOf(company.menus)) return null;
  if (typeof company.name !== "string" || nameProblem(company.name) || nounProblem(company.noun)) return null;
  if (company.logo !== null && !/^[0-9a-f]{64}$/.test(company.logo?.id)) return null;
  return { ...row, folder: record(folder) && menusOf(folder.menus) ? folder : undefined };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The company of the site folder: { company, svg }. */
export function folderCompany(matrix, own = SITE.installation) {
  const file = own.logo && installationFile("public" + own.logo), svg = file && existsSync(file) ? readFileSync(file, "utf8").trim() : null;
  return { company: { name: own.name, logo: svg ? keptLogo(svg).logo : null, noun: CLIENT_NOUN,
    menus: Object.fromEntries(matrix.roles.filter(role => role.id !== "client").map(({ id, menu }) => [id, menu ?? null])) }, svg };
}

function chosenLogo(sent, before, svgAllowed) {
  if (same(sent?.id, before?.id) && !sent?.png && !sent?.svg) return { logo: before };
  // Whoever has the server already writes the site folder: their SVG is taken as the one of the folder is.
  const own = svgAllowed && typeof sent?.svg === "string" ? keptLogo(sent.svg) : typeof sent?.png === "string" ? companyLogo(sent) : null;
  requireValue(own, "logo_invalid");
  return own;
}

// Only what is seen crosses this boundary: no permission, link, markup, actor or date comes from the form.
function prepare(sent, before, entries, server) {
  requireValue(record(sent) && record(sent.menus) && Object.hasOwn(sent, "noun") && Object.hasOwn(sent, "logo"));
  const name = sent.name === before.name ? before.name : typeof sent.name === "string" ? tidy(sent.name) : "";
  // «Cliente» is what OikSys says by itself.
  const usual = sent.noun?.singular === "cliente" && sent.noun.plural === "clientes" && sent.noun.gender === "m", noun = sent.noun === null || usual ? null : { singular: tidy(sent.noun?.singular), plural: tidy(sent.noun?.plural), gender: sent.noun?.gender };
  for (const [part, problem] of [["name", name !== before.name && nameProblem(name)], ["noun", !same(noun, before.noun) && nounProblem(noun)]])
    if (problem) throw new CompanyError(422, "company_invalid", { part, problem });
  requireValue(Object.keys(sent.menus).length === Object.keys(before.menus).length);
  const menus = Object.fromEntries(Object.entries(before.menus).map(([role, was]) => {
    requireValue(Object.hasOwn(sent.menus, role));
    const menu = sent.menus[role];
    if (same(menu, was) || menu === null) return [role, menu];
    // An entry that has gone may stay where it was. A new one has to be there.
    const known = new Set([...entries, ...(was ?? [])]);
    requireValue(Array.isArray(menu) && menu.every(id => known.has(id)) && new Set(menu).size === menu.length);
    return [role, ["home", ...menu.filter(id => id !== "home")]];
  }));
  const { logo, svg } = chosenLogo(sent.logo, before.logo, server);
  return { company: { name, logo, noun, menus }, svg };
}

async function put(tx, key, value, actor, time) {
  await tx.run(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,$4)
    ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [key, JSON.stringify(value), actor, time]);
}
/** What the server itself changes: `oiksys company`, or a change in the site folder. */
export const SERVER = Object.freeze({ id: "server", display_name: null });

export class CompanyStore {
  /** @param {{ company: object, svg: string | null }} folder  what the site folder says now */
  constructor(db, folder, now = Date.now) { this.db = db; this.folder = folder; this.now = now; }

  // An update can add or retire roles: only those of now are shown, and the others are kept for a release that has them.
  #project(company) { return { ...company, menus: Object.fromEntries(Object.entries(this.folder.company.menus).map(([role, first]) => [role, Object.hasOwn(company.menus, role) ? company.menus[role] : first])) }; }
  /**
   * The versions, the one in use first, and the rows that are `lost`: missing without the other, or not readable. They
   * never close the portal: without the one in use there is the company of the site folder, after the versions that are left.
   */
  async #history(tx) {
    const rows = new Map((await tx.query("SELECT key, value, updated_at FROM settings WHERE key = ANY($1)", [[CURRENT, PREVIOUS]])).map(row => [row.key, row]));
    const now = readable(parsed(rows.get(CURRENT)?.value)), kept = parsed(rows.get(PREVIOUS)?.value), older = Array.isArray(kept) ? kept.map(readable).filter(Boolean) : [];
    const lost = !rows.size ? [] : [...now ? [] : [CURRENT], ...Array.isArray(kept) && older.length === kept.length ? [] : [PREVIOUS]];
    // Both rows are written together, so the other one knows when the version that is lost began.
    const instead = older.length ? { at: new Date(Number(rows.get(PREVIOUS).updated_at)).toISOString(), by: "", parts: changedParts(older[0].company, this.folder.company) } : {};
    return { versions: [now ?? { company: this.folder.company, id: (older[0]?.id ?? 0) + 1, ...instead }, ...older], lost };
  }
  /** Which version is in use, without reading its logo: a portal asks it every few seconds. */
  async version() {
    const [row] = await this.db.query("SELECT value FROM settings WHERE key=$1", [CURRENT]);
    return (readable(parsed(row?.value)) ?? (await this.#history(this.db)).versions[0]).id;
  }
  /** The rows that cannot be read, for the log. */
  async lost() {
    const { versions: [{ company }], lost } = await this.#history(this.db);
    return (await this.#drawn(this.db, company)).lost ? [...lost, LOGO + company.logo.id] : lost;
  }
  /** The version in use: { id, company, svg }. */
  async current(handle = this.db) {
    const { versions: [{ id, company }] } = await this.#history(handle), drawn = await this.#drawn(handle, this.#project(company));
    return { id, company: drawn.company, svg: drawn.svg };
  }
  /** A company with its logo, or with the one of the site folder when its own is not kept or not whole. */
  async #drawn(handle, company) {
    if (!company.logo) return { company, svg: null };
    const [row] = await handle.query("SELECT value FROM settings WHERE key=$1", [LOGO + company.logo.id]), svg = parsed(row?.value);
    if (typeof svg === "string" && keptLogo(svg).logo.id === company.logo.id) return { company, svg };
    const { company: { logo }, svg: own } = this.folder;
    return { company: { ...company, logo }, svg: own, lost: logo?.id !== company.logo.id };
  }
  #answer(history, options) {
    const { id, company, at, by, parts } = history[0];
    return { schema_version: "oiksys-company.v1", revision: id, company, last: at && parts.length ? { at, by, parts } : null,
      versions: history.slice(1).map((row, i) => ({ id: row.id, name: row.company.name, parts: changedParts(row.company, company), changed: history[i].parts, until: history[i].at, by: history[i].by })), ...options };
  }

  /**
   * One request under the lock of the settings, which every revocation takes too.
   * @param {"get" | "check" | "put" | "back"} action  check: what a write would leave, without writing it
   * @param {{ actor: object, authorized: (tx: object) => Promise<unknown>, catalogue: (tx: object) => Promise<{ roles: { entries: { id: string }[] }[] }> }} o
   */
  perform(action, sent, { actor, authorized, catalogue }) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (!await authorized(tx)) throw new CompanyError(403, "forbidden");
      const { versions: raw } = await this.#history(tx), history = raw.map(row => ({ ...row, company: this.#project(row.company) })), [head] = history;
      head.company = (await this.#drawn(tx, head.company)).company;
      const options = await catalogue(tx);
      if (action === "get") return this.#answer(history, options);
      const back = Object.hasOwn(sent ?? {}, "version"), server = actor === SERVER;
      requireValue(Number.isSafeInteger(sent?.revision) && typeof sent.request_id === "string" && /^[a-zA-Z0-9._-]{1,128}$/.test(sent.request_id));
      const hash = createHash("sha256").update(JSON.stringify(sent)).digest("hex");
      const prior = history.findIndex(row => row.actor === actor.id && row.request === sent.request_id);
      // The same press again: it is answered with what it saved.
      if (prior >= 0 && history[prior].hash === hash) return { ...this.#answer(history.slice(prior), options), again: true };
      if (prior >= 0 || sent.revision !== head.id) throw new CompanyError(409, "version_conflict", { by: head.by ?? "" });
      let company, svg;
      if (back) {
        company = history.slice(1).find(row => row.id === sent.version)?.company;
        if (!company) throw new CompanyError(404, "not_found");
        ({ company, svg } = await this.#drawn(tx, company));
      } else ({ company, svg } = prepare(sent.company, head.company, options.roles.flatMap(role => role.entries.map(entry => entry.id)), server));
      if (action === "check") return { next: { company, svg: svg ?? (await this.#drawn(tx, company)).svg }, parts: changedParts(head.company, company) };
      const kept = await this.#write(tx, raw, head, { company, svg }, { actor, request: sent.request_id, hash });
      return this.#answer(kept.map(row => ({ ...row, company: this.#project(row.company) })), options);
    });
  }
  async #write(tx, raw, head, { company, svg }, { actor, request = null, hash = null }) {
    const time = this.now(), write = (key, value) => put(tx, key, value, actor.id, time);
    // The one of the folder is copied too: the folder can change, and going back to this version must not.
    for (const [logo, own] of [[raw[0].company.logo, this.folder.svg], [company.logo, svg]])
      if (own && logo && keptLogo(own).logo.id === logo.id) await write(LOGO + logo.id, own);
    const next = { id: head.id + 1, company: { ...company, menus: { ...raw[0].company.menus, ...company.menus } }, actor: actor.id, by: actor.display_name,
      at: new Date(time).toISOString(), parts: changedParts(head.company, company), request, hash, folder: this.folder.company };
    const kept = [next, ...raw].slice(0, LIMIT);
    await write(CURRENT, next);
    await write(PREVIOUS, kept.slice(1));
    await tx.run("DELETE FROM settings WHERE key LIKE $1 AND NOT (key = ANY($2))", [LOGO + "%", kept.map(row => LOGO + row.company.logo?.id)]);
    return kept;
  }
  /**
   * Somebody may have changed the site folder after the last version: with the release before, that is how it is done. What
   * is different there goes in as one version more, so it neither gets lost nor takes the rest with it.
   */
  async takeFolder() {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      const { versions: raw } = await this.#history(tx), [last] = raw, own = this.folder.company;
      if (!last.folder) return false;
      const menus = Object.fromEntries(Object.entries(own.menus).filter(([role, menu]) => Object.hasOwn(last.folder.menus, role) && !same(menu, last.folder.menus[role])));
      const moved = Object.fromEntries(["name", "logo", "noun"].filter(part => !same(own[part], last.folder[part])).map(part => [part, own[part]]));
      if (!Object.keys(moved).length && !Object.keys(menus).length) return false;
      const head = { ...last, company: this.#project(last.company) }, company = { ...head.company, ...moved, menus: { ...head.company.menus, ...menus } };
      // The folder says now what the page had already said.
      if (!changedParts(head.company, company).length) await put(tx, CURRENT, { ...last, folder: own }, SERVER.id, this.now());
      else await this.#write(tx, raw, head, { company, svg: this.folder.svg }, { actor: SERVER });
      return true;
    });
  }
}
