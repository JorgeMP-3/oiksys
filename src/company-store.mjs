import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { installationFile, SITE } from "./installation.mjs";
import { changedParts, colourOf, nameProblem, nounProblem, ROLE_MAX, tidy } from "../public/_frame/v1/company-model.js";
import { companyLogo } from "./company-logo.mjs";

const LIMIT = 20;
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
const plain = value => typeof value === "string" ? tidy(value) : "";

function installationLogo(src) {
  if (typeof src !== "string" || !/^\/brand\/[\w-]+(?:\/[\w-]+)*\.svg$/.test(src)) return null;
  let svg;
  try { svg = readFileSync(installationFile("public" + src), "utf8"); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [null, 160, 40];
  return { id: "first", src, width: Number(w), height: Number(h), on: "light" };
}

export function initialCompany(matrix, own = SITE.installation) {
  const colour = own.theme === "company"
    ? /--ok-accent:\s*(#[0-9a-f]{6})\b/i.exec(readFileSync(installationFile("theme.css"), "utf8"))?.[1].toLowerCase() : null;
  const roles = matrix.roles.filter(role => role.id !== "client");
  const { singular, plural, gender } = own.clientNoun ?? {};
  return { name: own.name, logo: installationLogo(own.logo), colour: colour ?? null,
    noun: own.clientNoun ? { singular, plural, gender } : null,
    roles: Object.fromEntries(roles.map(({ id, label, menu }) => [id, { label, menu: menu ?? null }])), off: [] };
}

function selectLogo(sent, history, first) {
  if (sent === null) return { logo: null };
  requireValue(record(sent), "logo_invalid");
  if (typeof sent.png === "string") {
    const clean = companyLogo(sent);
    requireValue(clean, "logo_invalid");
    return clean;
  }
  const logo = sent.id === "first" ? first.logo : history.find(v => v.company.logo?.id === sent.id)?.company.logo;
  requireValue(logo && typeof sent.id === "string", "logo_invalid");
  return { logo };
}

function list(value, allowed) {
  requireValue(Array.isArray(value) && value.every(id => allowed.has(id)) && new Set(value).size === value.length);
  return value;
}

// A label inherited from an older installation can predate today's limits.
// Check new labels against all the others, including unchanged ones.
function problemInChange(company, before) {
  const name = company.name !== before.name && nameProblem(company.name);
  if (name) return { part: "name", problem: name };
  const colour = company.colour !== null && company.colour !== before.colour && colourOf(company.colour).problem;
  if (colour) return { part: "colour", problem: colour };
  const noun = JSON.stringify(company.noun) !== JSON.stringify(before.noun) && nounProblem(company.noun);
  if (noun) return { part: "noun", problem: noun };
  const labels = Object.entries(company.roles);
  for (const [role, { label }] of labels) {
    if (label === before.roles[role].label) continue;
    const repeated = labels.some(([id, other]) => id !== role && label.toLowerCase() === other.label.toLowerCase());
    const reason = nameProblem(label, ROLE_MAX) ?? (repeated ? "repeated" : null);
    if (reason) return { part: "roles", role, problem: reason };
  }
  return null;
}

// Only the presentation fields cross this boundary. In particular no access
// level, link, markup, actor, date or application manifest comes from the form.
function prepare(sent, history, first, entries, preview) {
  requireValue(record(sent) && record(sent.roles) && Object.hasOwn(sent, "colour") && Object.hasOwn(sent, "noun"));
  const before = history[0].company;
  const { logo, bytes } = selectLogo(sent.logo, history, first);
  const known = new Set(entries.map(entry => entry.id));
  const apps = new Set([...before.off, ...entries.filter(entry => entry.application).map(entry => entry.id)]);
  requireValue(Object.keys(sent.roles).length === Object.keys(first.roles).length);
  const roles = Object.fromEntries(Object.keys(first.roles).map(id => {
    requireValue(Object.hasOwn(sent.roles, id));
    const role = sent.roles[id];
    requireValue(record(role));
    let menu = role.menu;
    if (JSON.stringify(menu) !== JSON.stringify(before.roles[id].menu) && menu !== null) {
      list(menu, new Set([...known, ...(before.roles[id].menu ?? [])]));
      menu = ["home", ...menu.filter(entry => entry !== "home")];
    }
    return [id, { label: role.label === before.roles[id].label ? role.label : plain(role.label), menu }];
  }));
  requireValue(sent.colour === null || typeof sent.colour === "string");
  const company = { name: sent.name === before.name ? sent.name : plain(sent.name), logo, colour: sent.colour?.toLowerCase() ?? null,
    noun: sent.noun === null ? null : { singular: plain(sent.noun?.singular), plural: plain(sent.noun?.plural), gender: sent.noun?.gender },
    roles, off: list(sent.off, apps) };
  for (let problem = problemInChange(company, before); problem; problem = problemInChange(company, before)) {
    if (!preview || company[problem.part] === before[problem.part]) throw new CompanyError(422, "company_invalid", problem);
    company[problem.part] = before[problem.part];
  }
  return { company, bytes };
}

function answer(history, options) {
  const { id, company, at, by, parts } = history[0];
  const versions = history.slice(1).map((row, i) => ({
    id: row.id, name: row.company.name, parts: changedParts(row.company, company),
    changed: history[i].parts, until: history[i].at, by: history[i].by,
  }));
  return { schema_version: "oiksys-company.v1", revision: id, company, last: at ? { at, by, parts } : null, versions, ...options };
}

// Use separate settings keys so ordinary pages read one small row. The same
// PostgreSQL transaction commits the history, actor, request receipt and PNG.
async function put(tx, key, value, actor, time) {
  await tx.run(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,$4)
    ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [key, JSON.stringify(value), actor, time]);
}

export class CompanyStore {
  constructor(db, first, now = Date.now) {
    this.db = db;
    this.first = first;
    this.now = now;
  }

  // An upgrade can add or retire roles. Never bring a retired role back.
  project(company) {
    const roles = Object.fromEntries(Object.entries(this.first.roles).map(([id, seed]) => [id, company.roles[id] ?? seed]));
    return { ...company, logo: company.logo?.id === "first" ? this.first.logo : company.logo, roles };
  }

  async current() {
    const [row] = await this.db.query("SELECT value FROM settings WHERE key='company.current'");
    return row ? this.project(JSON.parse(row.value).company) : null;
  }

  async image(id) {
    const [row] = await this.db.query("SELECT value FROM settings WHERE key=$1", ["company.logo." + id]);
    return row && Buffer.from(JSON.parse(row.value), "base64");
  }

  async history(tx) {
    const rows = await tx.query("SELECT key, value FROM settings WHERE key IN ('company.current','company.previous') ORDER BY key");
    if (!rows.length) return [{ company: this.first, id: 1 }];
    const [current, previous] = rows.map(row => JSON.parse(row.value));
    return [current, ...previous];
  }

  async perform(action, sent, actor, authorized, catalogue) {
    if (actor.is_guest !== false || actor.can_manage_roles !== true) throw new CompanyError(403, "forbidden");
    const save = action === "put" || action === "back";
    if (save) requireValue(Number.isSafeInteger(sent?.revision) && typeof sent.request_id === "string"
      && /^[a-zA-Z0-9._-]{1,128}$/.test(sent.request_id));
    return this.db.tx(async tx => {
      // Serialize with role changes and revocations, including a slow upload.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (!await authorized(tx)) throw new CompanyError(403, "forbidden");
      const raw = await this.history(tx);
      const project = row => ({ ...row, company: this.project(row.company) });
      const history = raw.map(project), head = history[0];
      const options = await catalogue(tx);
      if (action === "get") return answer(history, options);
      if (action === "preview") return { ...options, ...prepare(sent?.company, history, this.first, options.entries, true) };
      requireValue(save);
      const request = sent.request_id;
      const hash = createHash("sha256").update(action + JSON.stringify(sent)).digest("hex");
      const prior = history.findIndex(row => row.actor === actor.id && row.request === request);
      if (prior >= 0 && history[prior].hash === hash) return answer(history.slice(prior), options);
      if (prior >= 0 || sent.revision !== head.id) throw new CompanyError(409, "version_conflict", { by: head.by ?? "" });
      let company, bytes;
      if (action === "back") {
        company = history.slice(1).find(row => row.id === sent.version)?.company;
        if (!company) throw new CompanyError(404, "not_found");
      } else ({ company, bytes } = prepare(sent.company, history, this.first, options.entries, false));
      const time = this.now();
      // Project only on read. Preserve dormant roles through a save made
      // between an upgrade and a rollback, even in the current revision.
      const source = action === "back" ? raw.find(row => row.id === sent.version) : raw[0];
      const saved = { ...company, roles: { ...source.company.roles, ...company.roles } };
      if (source.company.logo?.id === "first" && !this.first.logo && !company.logo) saved.logo = source.company.logo;
      const next = { id: head.id + 1, company: saved, actor: actor.id, by: actor.display_name, at: new Date(time).toISOString(),
        parts: changedParts(head.company, company), request, hash };
      const kept = [next, ...raw].slice(0, LIMIT);
      await put(tx, "company.current", next, actor.id, time);
      await put(tx, "company.previous", kept.slice(1), actor.id, time);
      if (bytes) await put(tx, "company.logo." + company.logo.id, bytes.toString("base64"), actor.id, time);
      const oldest = history.at(-1).company.logo?.id;
      if (oldest && !kept.some(row => row.company.logo?.id === oldest))
        await tx.run("DELETE FROM settings WHERE key=$1", ["company.logo." + oldest]);
      return answer(kept.map(project), options);
    });
  }
}
