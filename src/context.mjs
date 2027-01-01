// What the company knows of a client (oiksys.context.v1). The page and the agent of a person read through the same
// function, so they cannot give two answers. The permission is asked here, on every read and every write, in the same
// transaction as the texts.
import { AgentCuts } from "./agent-cuts.mjs";
import { UNSEEN, bare, holdsAddress, legible } from "./characters.mjs";
import { CLIENT_ID } from "./clients.mjs";
import { LOOK } from "./my-clients.mjs";
import { TIME_ZONE } from "./installation.mjs";
import { authenticatedService } from "./permissions.mjs";
import { UUID } from "./roles.mjs";

export const CONTEXT_SCHEMA = "oiksys.context.v1", MAX_TITLE = 80, MAX_TEXT = 2000, SHOWN_DELETIONS = 20;
// For how long whoever wrote a text is told that somebody else changed it, longer than a holiday, and how many texts at most.
export const TOLD_FOR = 30 * 86_400_000, TOLD_MOST = 50;
// How many of the texts without confirming go in one answer. How many there are in all goes with them.
export const UNCONFIRMED_MOST = 50;

export class ContextError extends Error {
  constructor(status, code, extra = {}) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
export const fail = (status, code, extra) => { throw new ContextError(status, code, extra); };
export const invalid = () => fail(400, "invalid_request");

// Whether somebody may confirm what they wrote themselves is a decision of the owner, and this is its only place. With
// `false`, a request needs two people to be answered (`can_be_answered`): `answers` in requests.mjs asks here too.
const CONFIRMS_OWN = true;
export const mayConfirm = (access, person, writtenBy) => access.confirm && (CONFIRMS_OWN || writtenBy !== person);

export const exactly = (body, keys) => {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).sort().join() !== [...keys].sort().join()) invalid();
};
// What a text admits besides its letters: a title is one line, and a text keeps its lines and its tabs.
export const LINES = /[\n\t\p{Zl}\p{Zp}]/gu;
const seen = value => Number.isInteger(value) && value >= 0 && value < 2 ** 31 ? value : invalid();
/** A text that can be read as it is. It keeps its lines and its tabs, and a title has neither. */
export function plain(value, max, allowed) {
  if (typeof value !== "string") invalid();
  const text = value.replaceAll("\r\n", "\n").trim();
  if (text.length > max || !legible(text, allowed)) invalid();
  return text;
}
/** Every text that somebody writes or says yes to goes through here, by hand and by an agent: what draws nothing goes out before it is counted. What
 * is written already is read as it is, also with characters that are refused or go out now. The words that an application has to find in a
 * piece of its own do not come here (proposals.mjs): there they are the ones of the piece. */
export const written = (value, max, allowed) => plain(typeof value === "string" ? bare(value) : value, max, allowed);
export const iso = at => new Date(Number(at)).toISOString();
/** Who said it and which day, only when somebody knows one of them. */
const saidOf = (by, on) => by || on ? { said: { by, on } } : {};

// The page and search see the same two versions, even after an edit or another confirmation.
const VERSIONS = `FROM oiksys_context c
  JOIN LATERAL (SELECT * FROM oiksys_context_versions WHERE context_id = c.id ORDER BY version DESC LIMIT 1) v ON true
  LEFT JOIN LATERAL (SELECT w.*, y.person, y.at AS confirmed_at FROM oiksys_context_confirmations y
    JOIN oiksys_context_versions w ON w.context_id = y.context_id AND w.version = y.version
    WHERE y.context_id = c.id ORDER BY y.version DESC, y.id DESC LIMIT 1) k ON true`;

export class ContextStore {
  constructor(db, permissions, now = Date.now, timeZone = TIME_ZONE) {
    this.db = db; this.permissions = permissions; this.now = now;
    this.cuts = new AgentCuts();
    this.day = at => new Intl.DateTimeFormat("en-CA", { timeZone }).format(Number(at));
  }

  /** The client, for whoever sees it. One that is hidden, archived or unknown is the same refusal. */
  async client(tx, person, clientId) {
    const [client] = typeof clientId === "string" && CLIENT_ID.test(clientId)
      ? await tx.query("SELECT id, name FROM oiksys_clients WHERE id=$1 AND state='active'", [clientId]) : [];
    return client && (await this.permissions.check(person, "clientes", "leer", clientId, tx)).permitido === true ? client : fail(404, "not_found");
  }
  /** That client and what this person may do with its texts. */
  async access(tx, person, clientId) {
    const client = await this.client(tx, person, clientId), may = async action => (await this.permissions.check(person, "context", action, clientId, tx)).permitido === true;
    if (!await may("leer")) fail(403, "forbidden");
    return { client, edit: await may("editar"), confirm: await may("confirmar") };
  }

  /** Read candidates in small batches in one snapshot. Stop as soon as the box knows it has more.
   * A cursor closes with the transaction, even if a read fails or the time runs out. `only`: of the clients whose texts this person
   * reads now, no more than these.
   * @param {{ all: string[], some: string[], first: string[] }} patterns  every one of `all` in a text or in the name of its client, and one of `some` in the text itself. Those with more of `first` go first */
  async searchable(person, { all, some, first }, deadline, enough, only = null) {
    return this.permissions.snapshot(async tx => {
      // Include time queued for a connection. PostgreSQL treats a timeout of zero as unlimited.
      async function limit() {
        const left = Math.ceil(deadline - performance.now());
        if (left <= 0) throw new Error("timeout");
        await tx.query("SELECT set_config('statement_timeout', $1, true)", [String(left)]);
      }
      await limit();
      // The client page starts with the directory. If one of the two cannot be read, nobody knows whether there is an answer.
      await this.permissions.checkCatalogue(person, tx, ["context"]);
      const clients = (await this.readable(tx, person)).filter(({ id }) => !only || only.has(id));
      if (!clients.length) return;
      await limit();
      await tx.query(`DECLARE answers NO SCROLL CURSOR FOR SELECT c.id, c.client_id, o.name, v.version, v.title, v.body,
          k.version AS k_version, k.title AS k_title, CASE WHEN k.version <> v.version THEN k.body END AS k_body, ${LOOK.replace(/\w+/g, "l.$&")}
        ${VERSIONS} JOIN oiksys_clients o ON o.id = c.client_id LEFT JOIN oiksys_client_cards l ON l.client_id = c.client_id
        WHERE c.client_id = ANY($1) AND (
          (o.name || ' ' || v.title || ' ' || v.body) COLLATE "C" ~* ALL($2::text[]) AND (v.title || ' ' || v.body) COLLATE "C" ~* ANY($3::text[]) OR
          k.version <> v.version AND (o.name || ' ' || k.title || ' ' || k.body) COLLATE "C" ~* ALL($2::text[]) AND (k.title || ' ' || k.body) COLLATE "C" ~* ANY($3::text[]))
        ORDER BY (SELECT count(*) FROM unnest($4::text[]) AS word WHERE (o.name || ' ' || v.title || ' ' || v.body) COLLATE "C" ~* word) DESC, lower(o.name), c.client_id, c.created_at, c.id`, [clients.map(one => one.id), all, some, first]);
      const batch = 32;
      while (true) {
        await limit();
        const rows = await tx.query(`FETCH FORWARD ${batch} FROM answers`);
        if (performance.now() >= deadline) throw new Error("timeout");
        if (rows.some(enough) || rows.length < batch) return;
      }
    });
  }

  /** One line per version the page can still open. A confirmation keeps the writer if both acts are in the window. */
  async activity(tx, person, clients, { start, end }, limit, replies = []) {
    const allowed = await this.reads(tx, person);
    return tx.query(`SELECT *, count(*) OVER ()::int AS total FROM (
      SELECT DISTINCT ON (c.id, event.version) c.id, c.client_id, event.*,
        CASE WHEN event.confirmed AND k.at >= $2 AND k.at < $3 THEN k.author END AS writer ${VERSIONS}
      CROSS JOIN LATERAL (VALUES (v.version, v.title, v.author, v.at, false),
        (k.version, k.title, k.person, k.confirmed_at, true)) event(version, title, author, at, confirmed)
      WHERE c.client_id = ANY($1) AND event.at >= $2 AND event.at < $3
        AND NOT EXISTS (SELECT 1 FROM unnest($5::text[], $6::uuid[], $7::int[]) r(client, id, version)
          WHERE (r.client, r.id, r.version) = (c.client_id, c.id, event.version))
      ORDER BY c.id, event.version, event.confirmed DESC
    ) t ORDER BY confirmed DESC, at DESC, id LIMIT $4`,
    [clients.filter(id => allowed.includes(id)), start, end, limit, replies.map(one => one.client), replies.map(one => one.id), replies.map(one => one.version)]);
  }
  async texts(tx, clientId, id = null) {
    const rows = await tx.query(`SELECT c.id, c.author AS owner, v.version, v.title, v.body, v.author, v.at, v.said_by, v.said_on,
        k.version AS k_version, k.title AS k_title, k.body AS k_body, k.author AS k_author, k.at AS k_at, k.said_by AS k_said_by, k.said_on AS k_said_on, k.person, k.confirmed_at
      ${VERSIONS}
      WHERE c.client_id = $1${id ? " AND c.id = $2" : ""} ORDER BY c.created_at, c.id`, id ? [clientId, id] : [clientId]);
    const who = await this.people(tx, rows.flatMap(row => [row.author, row.k_author, row.person]));
    return rows.map(row => {
      const confirmed = row.k_version === null ? null : { by: who(row.person), at: iso(row.confirmed_at) }, last = row.k_version === row.version;
      return { owner: row.owner, writtenBy: row.author, view: {
        id: row.id, version: row.version, title: row.title, text: row.body, ...saidOf(row.said_by, row.said_on), written_by: who(row.author), written_at: iso(row.at),
        confirmed: last ? confirmed : null, holds_today: last && this.day(row.confirmed_at) === this.day(this.now()) ? true : null,
        last_confirmed: confirmed && !last ? { version: row.k_version, title: row.k_title, text: row.k_body, ...saidOf(row.k_said_by, row.k_said_on),
          written_by: who(row.k_author), written_at: iso(row.k_at), confirmed } : null } };
    });
  }
  // Names can hold an address in the older rows, and an address never goes out.
  async people(tx, ids) {
    const wanted = [...new Set(ids.filter(Boolean))];
    const names = new Map(wanted.length ? (await tx.query("SELECT user_id, name FROM identities WHERE user_id = ANY($1)", [wanted])).map(row => [row.user_id, row.name]) : []);
    return id => { const name = names.get(id) ?? ""; return { id, display_name: holdsAddress(name) ? "" : name }; };
  }
  may(access, person, owner, { owner: textOwner, writtenBy }) {
    return { edit: access.edit, confirm: mayConfirm(access, person, writtenBy), delete: access.edit && (owner || textOwner === person) };
  }

  /** What both ways read: the client and its texts, for somebody who may. */
  async read(tx, person, clientId) {
    const access = await this.access(tx, person, clientId);
    return { access, client: access.client, texts: await this.texts(tx, clientId) };
  }

  async page(person, owner, clientId) {
    return this.permissions.snapshot(async tx => {
      const { access, client, texts } = await this.read(tx, person, clientId);
      const deleted = await tx.query("SELECT person, at FROM oiksys_context_deletions WHERE client_id=$1 ORDER BY at DESC, id LIMIT $2", [clientId, SHOWN_DELETIONS]);
      const who = await this.people(tx, deleted.map(row => row.person));
      return { schema_version: CONTEXT_SCHEMA, client, may_write: access.edit, may_confirm: mayConfirm(access, person, person),
        texts: texts.map(one => ({ ...one.view, may: this.may(access, person, owner, one) })),
        deleted: deleted.map(row => ({ by: who(row.person), at: iso(row.at) })) };
    });
  }

  /** The texts where somebody else has replaced what this person wrote, the newest change first: one for each text, with its last version, and only
   * while they may read it. Whoever confirmed that version, as whoever approves a request does, has read it and is told nothing. What a request wrote counts
   * from its approval, when it took the place of the other. */
  async changes(person) {
    return this.permissions.snapshot(async tx => {
      const rows = await tx.query(`SELECT * FROM (SELECT c.id, c.client_id, o.name, v.version, v.title, v.author, mine.title AS was, coalesce(r.answered_at, v.at) AS at
        FROM oiksys_context c JOIN oiksys_clients o ON o.id = c.client_id AND o.state = 'active'
        JOIN LATERAL (SELECT * FROM oiksys_context_versions WHERE context_id = c.id ORDER BY version DESC LIMIT 1) v ON v.author <> $2
        JOIN LATERAL (SELECT title FROM oiksys_context_versions WHERE context_id = c.id AND author = $2 ORDER BY version DESC LIMIT 1) mine ON true
        LEFT JOIN oiksys_requests r ON r.text_id = c.id AND r.text_version = v.version AND r.choice = 'replaces'
        WHERE c.client_id = ANY($1) AND NOT EXISTS (SELECT 1 FROM oiksys_context_confirmations y WHERE y.context_id = c.id AND y.version = v.version AND y.person = $2)) changed
        WHERE at > $3 ORDER BY at DESC, id LIMIT ${TOLD_MOST}`, [await this.reads(tx, person), person, this.now() - TOLD_FOR]);
      const who = await this.people(tx, rows.map(row => row.author));
      return { schema_version: CONTEXT_SCHEMA, changes: rows.map(row => ({ id: row.id, version: row.version, title: row.title, was: row.was === row.title ? null : row.was,
        client: { id: row.client_id, name: row.name }, by: who(row.author), at: iso(row.at) })) };
    });
  }

  /** The texts whose last version nobody has confirmed, also with an earlier one confirmed, of the clients where this person may read and confirm now.
   * The oldest first, and `total` says how many there are, of those alone. */
  async unconfirmed(person) {
    return this.permissions.snapshot(async tx => {
      const { clientes: confirms } = await this.permissions.clients(person, "context", "confirmar", tx), reads = await this.reads(tx, person);
      const all = await tx.query(`SELECT c.id, c.client_id, o.name, v.version, v.title, v.author, v.at
        FROM oiksys_context c JOIN oiksys_clients o ON o.id = c.client_id AND o.state = 'active'
        JOIN LATERAL (SELECT version, title, author, at FROM oiksys_context_versions WHERE context_id = c.id ORDER BY version DESC LIMIT 1) v ON true
        WHERE c.client_id = ANY($1) AND NOT EXISTS (SELECT 1 FROM oiksys_context_confirmations y WHERE y.context_id = c.id AND y.version = v.version)
        ORDER BY v.at, c.id`, [reads.filter(id => confirms.includes(id))]);
      const theirs = all.filter(row => mayConfirm({ confirm: true }, person, row.author)), first = theirs.slice(0, UNCONFIRMED_MOST), who = await this.people(tx, first.map(row => row.author));
      return { schema_version: CONTEXT_SCHEMA, total: theirs.length, unconfirmed: first.map(row => ({ id: row.id, version: row.version, title: row.title,
        client: { id: row.client_id, name: row.name }, by: who(row.author), at: iso(row.at) })) };
    });
  }

  // The three writes take the transaction of whoever calls and check the permission in it, under the lock that the changes of
  // permissions, roles and clients take: what was allowed when it began is still allowed when it is written.
  async write(tx, person, owner, clientId, id, change) {
    await this.permissions.lock(tx);
    const access = await this.access(tx, person, clientId);
    if (!access.edit) fail(403, "forbidden");
    await this.keep(tx, person, clientId, id, change, this.now());
    return this.one(tx, access, person, owner, clientId, id);
  }
  /** Keeps the words with their author and says which version they are. **It asks for no permission:** the caller holds the lock and has
   * asked. There are three: `write`, the approval of a request (oiksys.requests.v1), where the author and the moment are those of the draft, and the
   * yes to what an agent proposed (oiksys.proposed-texts.v1), the only one that brings `said`: who said it and which day. */
  async keep(tx, author, clientId, id, { version, title, text, said = null }, at) {
    const [last] = await this.texts(tx, clientId, id);
    // The same words again are the save whose answer was lost, or a save of nothing: the confirmation stays.
    if (last && last.view.title === title && last.view.text === text) return last.view.version;
    if (last && last.view.version !== version) fail(409, "version_conflict", { version: last.view.version });
    if (!last) {
      // Deleted, of another client, or never written: only a new one starts here, and what was deleted does not come back.
      if (version !== 0 || (await tx.query("SELECT 1 FROM oiksys_context_deletions WHERE id=$1", [id])).length
        || !await tx.run("INSERT INTO oiksys_context VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [id, clientId, author, at])) fail(404, "not_found");
    }
    await tx.run("INSERT INTO oiksys_context_versions (context_id, version, title, body, author, at, said_by, said_on) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [id, version + 1, title, text, author, at, said?.by ?? null, said?.on ?? null]);
    return version + 1;
  }
  async confirm(tx, person, owner, clientId, id, { version }) {
    await this.permissions.lock(tx);
    const access = await this.access(tx, person, clientId), last = await this.last(tx, clientId, id);
    if (!mayConfirm(access, person, last.writtenBy)) fail(403, "forbidden");
    if (last.view.version !== version) fail(409, "version_conflict", { version: last.view.version });
    await tx.run("INSERT INTO oiksys_context_confirmations (context_id, version, person, at) VALUES ($1, $2, $3, $4)", [id, version, person, this.now()]);
    return this.one(tx, access, person, owner, clientId, id);
  }
  async remove(tx, person, owner, clientId, id, { version }) {
    await this.permissions.lock(tx);
    const access = await this.access(tx, person, clientId), last = await this.last(tx, clientId, id), at = this.now();
    if (!this.may(access, person, owner, last).delete) fail(403, "forbidden");
    if (last.view.version !== version) fail(409, "version_conflict", { version: last.view.version });
    await tx.run("DELETE FROM oiksys_context WHERE id=$1", [id]);
    await tx.run("INSERT INTO oiksys_context_deletions VALUES ($1, $2, $3, $4)", [id, clientId, person, at]);
    return { by: (await this.people(tx, [person]))(person), at: iso(at) };
  }
  async last(tx, clientId, id) { return (await this.texts(tx, clientId, id))[0] ?? fail(404, "not_found"); }
  async one(tx, access, person, owner, clientId, id) {
    const text = await this.last(tx, clientId, id);
    return { ...text.view, may: this.may(access, person, owner, text) };
  }

  /** Who the agent acts for: the person of a connection that still holds, and who may have an agent. */
  async holder(tx, { person_id: given, agents_generation: generation, connection_id: connection }) {
    const person = given.toLowerCase();
    if (this.cuts.has(connection.toLowerCase(), person)) fail(403, "connection_over");
    const [holds] = await tx.query("SELECT 1 FROM oiksys_users WHERE id=$1 AND status='active' AND agents_generation=$2", [person, generation]);
    if (!holds || (await this.permissions.person(person, tx))?.member_type !== "team") fail(403, "connection_over");
    if (!(await this.permissions.check(person, "mcp", "leer", null, tx)).permitido) fail(403, "forbidden");
    return person;
  }
  /** What was given to an agent: the version of each text and each contact, and never its words. Without a client, it was the list of the clients. */
  async record(tx, person, { connection_id: connection, program }, clientId, texts = []) {
    const versions = texts.flatMap(text => [text, text.last_confirmed].filter(Boolean).map(one => [text.id, one.version]));
    await tx.run(`INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, $3, $4, $5, $6)`,
      [person, connection, program, clientId, JSON.stringify(versions), this.now()]);
  }
  /** For the agent of a person: the connection says who it is, and nothing is answered that is not written down. `cards`: the ClientCards.
   * `seenBy(tx, person, client)`: who else sees that client. It is asked once this person is known to see it, in the same snapshot. */
  async forAgent(given, cards, seenBy = null) {
    const clientId = given.client_id;
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const person = await this.holder(tx, given);
      let answer;
      if (clientId === null) answer = { schema_version: CONTEXT_SCHEMA, clients: await this.readable(tx, person) };
      else {
        const { client, texts } = await this.read(tx, person, clientId);
        answer = { schema_version: CONTEXT_SCHEMA, client, card: await cards.forAgent(tx, clientId), texts: texts.map(one => one.view), ...(seenBy ? { seen_by: await seenBy(tx, person, clientId) } : {}) };
      }
      await this.record(tx, person, given, clientId, [...answer.texts ?? [], ...answer.card?.contacts ?? []]);
      return answer;
    });
  }
  /** The clients whose texts this person may read now. */
  async reads(tx, person) {
    const [listed, known] = [await this.permissions.clients(person, "clientes", "leer", tx), await this.permissions.clients(person, "context", "leer", tx)];
    return listed.clientes.filter(id => known.clientes.includes(id));
  }
  async readable(tx, person) {
    return tx.query(`SELECT c.id, c.name, (SELECT count(*)::int FROM oiksys_context t WHERE t.client_id = c.id) AS texts
      FROM oiksys_clients c WHERE c.id = ANY($1) AND c.state = 'active' ORDER BY lower(c.name), c.id`, [await this.reads(tx, person)]);
  }
}

const ROUTE = /^\/api\/bff\/v1\/clients\/([^/]+)\/context(?:\/([^/]+)(\/confirm)?)?$/;
const CHANGES = "/api/bff/v1/context-changes", UNCONFIRMED = "/api/bff/v1/context-unconfirmed";
export const contextRoute = path => path === CHANGES || path === UNCONFIRMED || ROUTE.test(path);

/** `authorized(tx)`: who the person is now, read again inside the transaction that writes, or null. The caller has checked the session, and `Origin` and CSRF in a write. */
export async function handleContext(store, { path, search, method, body, identity, authorized }) {
  const [, clientId, text, confirming] = ROUTE.exec(path) ?? [];
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (path === CHANGES || path === UNCONFIRMED) return method !== "GET" ? fail(405, "method_not_allowed") : path === CHANGES ? store.changes(identity.id) : store.unconfirmed(identity.id);
  if (!(text === undefined ? ["GET"] : confirming ? ["POST"] : ["PUT", "DELETE"]).includes(method)) fail(405, "method_not_allowed");
  if (text === undefined) return store.page(identity.id, identity.is_owner === true, clientId);
  if (!UUID.test(text)) invalid();
  const id = text.toLowerCase(), given = await body();
  exactly(given, method === "PUT" ? ["version", "title", "text"] : ["version"]);
  const change = { version: seen(given.version), ...(method === "PUT" ? { title: written(given.title, MAX_TITLE, ""), text: written(given.text, MAX_TEXT, LINES) } : {}) };
  return store.db.tx(async tx => {
    await store.permissions.lock(tx);
    const me = await authorized(tx) ?? fail(403, "forbidden");
    const done = await store[method === "PUT" ? "write" : confirming ? "confirm" : "remove"](tx, identity.id, me.is_owner === true, clientId, id, change);
    return { schema_version: CONTEXT_SCHEMA, [method === "DELETE" ? "deleted" : "text"]: done };
  });
}

const CONNECTION = ["person_id", "agents_generation", "connection_id"], isUuid = value => typeof value === "string" && UUID.test(value);
/** The body of a call for an agent: the four fields of its connection, and exactly these others. */
export function connected(body, ...fields) {
  exactly(body, [...CONNECTION, "program", ...fields]);
  if (!CONNECTION.every(key => isUuid(body[key]))) invalid();
  // The name that an agent gave itself when it was connected: with something unseen in it, it goes on working without that.
  return { ...body, program: written(typeof body.program === "string" ? body.program.replace(UNSEEN, "") : null, 300, "") };
}
/** A door for the connector, which speaks for the agent of a person. `services`: those of oiksys.permisos.v1. `isProxy(req)`: the
 * connection comes from the peer «proxy». `routes(path)`: what answers there, given the body and which service asks, or nothing. `scope`: the one that opens it. */
export function agentDoor({ services, isProxy, scope, allows = service => service.scopes.includes(scope), most, routes, beforeReply }) {
  return async function forTheConnector(req, res) {
    const url = req.url ?? "", path = url.split("?")[0], does = routes(path);
    if (!does) return false;
    const started = beforeReply && performance.now();
    let body;
    const answer = async (status, value) => {
      const text = JSON.stringify(value);
      if (beforeReply) await beforeReply(started, body);
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }).end(text);
    };
    try {
      if (!services || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      if (req.method !== "POST") fail(405, "method_not_allowed");
      const service = authenticatedService(services, req.headers.authorization) ?? fail(401, "invalid_service");
      if (!allows(service)) fail(403, "scope_forbidden");
      if (url !== path || !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) invalid();
      let size = 0; const chunks = [];
      for await (const chunk of req) { size += chunk.length; if (size > most) fail(413, "body_too_large"); chunks.push(chunk); }
      try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); } catch { invalid(); }
      await answer(200, await does(body, service));
    } catch (error) {
      if (error instanceof ContextError) await answer(error.status, { error: { code: error.code }, ...error.extra });
      else await answer(503, { error: { code: "unavailable" } });
    }
    return true;
  };
}

const READ = "/internal/context/v1/read";
/** `requests`: the AgentRequests, that say who else sees a client. For that the permissions of everybody may have to be read, so only a few do it at once. */
export const createContextService = ({ store, cards, requests, ...door }) => agentDoor({ ...door, scope: "context:read", most: 4096, routes: path => path === READ && (body => {
  const given = connected(body, "client_id");
  if (!(given.client_id === null || typeof given.client_id === "string" && given.client_id.length <= 64)) invalid();
  if (given.client_id === null) return store.forAgent(given, cards);
  return requests.few(() => store.forAgent(given, cards, requests.seenBy));
}) });
