// One author's working copy and their last successful build. Neither ever enters the tool registry.
import { randomUUID } from "node:crypto";
import { request } from "node:http";
import timers from "node:timers/promises";
import { AgentLook, hidden } from "./agent-look.mjs";
import { PAGES } from "./agent-programs.mjs";
import { agentDoor, connected, fail } from "./context.mjs";
import { UUID } from "./roles.mjs";
import { changeSource, fields, refuse } from "./private-source.mjs";
import { declaredReads } from "./private-reads.mjs";
import T from "./es.mjs";

const HOUR = 3600000, MOST = 6, ATTEMPTS = 15;
const valid = id => typeof id === "string" && UUID.test(id);
export const draftPath = id => "/m/~draft-" + id + "/";
const busy = { state: "busy", diagnostic: "The builder is busy or unavailable. Your source is saved. Retry later with write_page using only id and base=revision." };
const invalid = diagnostic => ({ state: "invalid", diagnostic });

export async function compile(files, socketPath = "/run/rebuild/build.sock") {
  const again = Symbol();
  const submit = () => new Promise(resolve => {
    const req = request({ socketPath, path: "/draft", method: "POST", agent: false, timeout: 245000 }, async res => {
      try {
        if (res.statusCode === 503) return resolve(again);
        if (res.statusCode === 422) return resolve(invalid("Compilation used over 60 CPU seconds. Simplify the page or its types."));
        let text = "";
        for await (const part of res.setEncoding("utf8")) {
          text += part;
          if (text.length > 2000000) throw new Error();
        }
        if (text === "failed") return resolve(invalid("The fixed template could not build this source. Check exports, imports and size."));
        const { error, script, style } = JSON.parse(text);
        if (typeof error === "string") return resolve(invalid(error.slice(0, 1500)));
        if (res.statusCode !== 200 || typeof script !== "string" || typeof style !== "string" || !script || !style ||
          /<\/(script|style)|<!--|\r|\0/i.test(script + style) || Buffer.byteLength(script + style) > 1000000) throw new Error();
        resolve({ state: "ready", script, style });
      } catch { resolve(busy); }
      finally { res.destroy(); }
    });
    req.on("timeout", () => req.destroy()).on("error", error => resolve(["ECONNREFUSED", "ENOENT"].includes(error.code) ? again : busy)).end(JSON.stringify(files));
  });
  // Only retry a connection that was refused or a job explicitly declined before it began.
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = await submit();
    if (result !== again) return result;
    await timers.setTimeout(250);
  }
  return busy;
}

// The database derives expiry from the last opening and whether the author has ever
// used their clients. Listing, polling, reading source and editing never extend it.
export async function pruneDrafts(db, now) {
  await db.run("DELETE FROM oiksys_private_pages WHERE expires <= $1", [now]);
  await db.run("DELETE FROM oiksys_private_builds WHERE at <= $1", [now - HOUR]);
}

// The service has finished (or refused) the call and released every transaction
// and turn. Use elapsed time, independent of the installation's calendar clock.
export const createDraftService = ({ store, pace = 500, ...door }) => agentDoor({ ...door, scope: "apps:read", most: 160000,
  beforeReply: async (start, body) => {
    if (!pace || body?.action === "write") return;
    const ticks = Math.max(1, Math.ceil((performance.now() - start) / pace));
    const due = start + ticks * pace;
    while (true) {
      const left = due - performance.now();
      if (left <= 0) return;
      await timers.setTimeout(Math.ceil(left));
    }
  },
  routes: path => path === "/internal/app-reads/v1/pages" && (body => store ? store.ask(connected(body, "action", "input")) : hidden()) });

export class PrivatePages extends AgentLook {
  jobs = new Map();
  tail = Promise.resolve();

  constructor(reads, { origin, page, build = compile, patience = 12000 }) {
    super(reads, { id: PAGES + ".draft@1", dueno: PAGES, purpose: T.privatePages.purpose });
    Object.assign(this, { origin, page, build, patience, db: reads.context.db, now: reads.context.now });
  }

  async scope(tx, given) {
    const { who, grants } = await this.allowed(tx, given), person = given.person_id;
    const grant = grants.find(one => one.operation === this.op.id && one.stamp === this.op.stamp).id;
    const identity = { id: person, is_guest: false, ...await this.reads.context.permissions.roles.effective({ id: person, is_guest: false }, tx) };
    return { person, grant, identity, mark: JSON.stringify([grant, identity, who.permisos]) };
  }

  describe(row, source = false) {
    const { id, revision, state, displayed, diagnostic } = row, { files, ...about } = JSON.parse(row.source);
    if (state === "building" && !this.jobs.has(revision)) return this.describe({ ...row, ...busy }, source);
    const waiting = state === "building" && this.jobs.keys().next().value !== revision;
    // The box never contributes a field to an agent reply. Ignore legacy reports even on a restored row.
    const browser = row.first_opened == null ? { status: "unopened" } : { status: "opened", at: new Date(row.first_opened).toISOString() };
    const feedback = state === "ready" ? { browser } : ["invalid", "busy"].includes(state) && { diagnostic };
    return { id, revision, state: waiting ? "waiting" : state, ...about, ...feedback,
      ...(displayed && { url: this.origin + draftPath(id), displayed }),
      ...(state === "building" ? { message: (waiting ? "Queued. Tell the person: " + T.privatePages.waiting : "Compiling.") +
        " Call read_page with this id for progress. Do not resend." } : source && { files }) };
  }

  async list(given) {
    fields(given.input, []);
    const before = await this.held(given, (_, scope) => scope);
    const { data } = await this.page(before.identity) ?? hidden();
    return this.held(given, async (tx, { person, mark }) => {
      if (before.mark !== mark) hidden();
      const available = data.catalogue.flatMap(group => group.items.map(({ label, href, about }) =>
        ({ kind: group.id, title: label, purpose: about, url: new URL(href, this.origin).href })));
      const drafts = await tx.query(`SELECT id, revision, state, displayed, source, diagnostic, first_opened FROM oiksys_private_pages
        WHERE person_id=$1 AND expires>$2 ORDER BY first_opened DESC NULLS FIRST, id`, [person, this.now()]);
      if (data.partial?.some(part => ["tools", "links"].includes(part))) fail(503, "unavailable");
      await this.record(tx, given, [], []);
      return { available, drafts: drafts.map(row => this.describe(row)) };
    });
  }

  async copy(tx, person, id) {
    if (!valid(id)) refuse("Use a draft id from list_pages.");
    const [row] = await tx.query(`SELECT id, revision, state, displayed, source, diagnostic, first_opened, source_revision, source_grant FROM oiksys_private_pages
      WHERE person_id=$1 AND id=$2 AND expires>$3`, [person, id, this.now()]);
    return row ?? refuse("Unknown or expired private draft. Call list_pages.");
  }

  async reserve(tx, { person, grant }, given) {
    const { input, action } = given, writing = action === "write", now = this.now();
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["private-pages:" + person]);
    const old = writing && input.id === undefined ? null : await this.copy(tx, person, input.id);
    if (!writing) return old;
    if ((input.base ?? null) !== (old?.revision ?? null))
      refuse("Version mismatch. Read the draft again and pass its revision as base. For a new page omit id and base.");
    const source = changeSource(input, old ? JSON.parse(old.source) : {});
    const drafts = await tx.query("SELECT id, revision FROM oiksys_private_pages WHERE person_id=$1 AND expires>$2", [person, now]);
    if (!old && drafts.length >= MOST) refuse("Six drafts already. Edit an existing draft. The author can remove one in Aplicaciones.");
    if (drafts.some(row => this.jobs.has(row.revision))) refuse("One build at a time. Check your drafts with list_pages.");
    const [{ n }] = await tx.query("SELECT count(*)::int AS n FROM oiksys_private_builds WHERE person_id=$1 AND at>$2", [person, now - HOUR]);
    if (n >= ATTEMPTS) refuse("Fifteen builds in the last hour. Wait before trying again.");
    await tx.run("INSERT INTO oiksys_private_builds (person_id, at) VALUES ($1, $2)", [person, now]);
    const id = old?.id ?? randomUUID(), revision = randomUUID(), text = JSON.stringify(source);
    // A retry or partial edit from another connection cannot give its client access to inherited code.
    const whole = Object.keys(source.files).every(name => Object.hasOwn(input.files ?? {}, name));
    const same = old && old.source_revision === old.revision && old.source_grant === grant;
    if (old) await tx.run(`UPDATE oiksys_private_pages SET revision=$3, source=$4, state='building', diagnostic=NULL,
      source_revision=$3, source_grant=$5 WHERE id=$1 AND person_id=$2`, [id, person, revision, text, whole || same ? grant : null]);
    else await tx.run(`INSERT INTO oiksys_private_pages (id, person_id, revision, source, opened, state, source_revision, source_grant)
      VALUES ($1, $2, $3, $4, $5, 'building', $3, $6)`, [id, person, revision, text, now, grant]);
    return { id, revision, grant, source: text, start: true };
  }

  // No transaction, session, or connection to the portal during compilation. A later change of
  // consent, removal, expiry or newer working copy makes the result unusable.
  async finish(given, { id, revision, grant, source }) {
    const { files, title } = JSON.parse(source);
    try {
      // A person who left or withdrew permission while waiting consumes no compiler time.
      await this.held(given, async (tx, current) => {
        if (current.grant !== grant || (await this.copy(tx, current.person, id)).revision !== revision) hidden();
      });
      const result = await this.build(files);
      await this.held(given, async (tx, current) => {
        if (current.grant !== grant) hidden();
        this.reads.check({ given });
        const key = [id, current.person, revision, this.now()];
        const where = " WHERE id=$1 AND person_id=$2 AND revision=$3 AND expires>$4 AND state='building'";
        if (result.state === "ready") await tx.run(`UPDATE oiksys_private_pages SET state='ready', displayed=revision, first_opened=NULL,
          title=$5, script=$6, style=$7, writer_revision=revision, writer_grant=source_grant,
          reads_revision=revision, page_reads=$8` + where, [...key, title, result.script, result.style, declaredReads(files)]);
        else await tx.run("UPDATE oiksys_private_pages SET state=$5, diagnostic=$6" + where, [...key, result.state, result.diagnostic]);
      });
    } catch {
      await this.db.run(`UPDATE oiksys_private_pages SET state='busy', diagnostic=$4
        WHERE id=$1 AND person_id=$2 AND revision=$3 AND state='building'`, [id, given.person_id, revision, busy.diagnostic]).catch(() => {});
    }
  }

  async ask(given) {
    const { action, input } = given;
    if (action === "list") return this.list(given);
    if (action === "read") fields(input, ["id"]);
    else if (action !== "write") hidden();
    else fields(input, ["id", "base", "title", "purpose", "files", "edits"]);
    const row = await this.held(given, async (tx, scope) => {
      const result = await this.reserve(tx, scope, given);
      await this.record(tx, given, [], []);
      return result;
    });
    const { revision, id } = row;
    // One portal, one compiler. A second author waits in order instead of racing for
    // the socket. The source survives a restart even if the in-memory line does not.
    const queued = row.start && this.jobs.size > 0;
    if (row.start) {
      this.tail = this.tail.then(() => this.finish(given, row)).finally(() => this.jobs.delete(revision));
      this.jobs.set(revision, this.tail);
    }
    const job = this.jobs.get(revision);
    if (job && !queued) await Promise.race([job, timers.setTimeout(this.patience, null, { ref: false })]);
    return this.held(given, async (tx, { person }) => {
      const current = await this.copy(tx, person, id);
      if (current.revision !== revision) refuse("A newer change arrived. Read this draft again.");
      this.reads.check({ given });
      return this.describe(current, action === "read");
    });
  }
}
