// One request (oiksys.requests.v1): somebody asks an area something about a client, somebody of that area drafts the answer and
// approves it, and it is one more text of what is known of that client (oiksys.context.v1). It has no answers and no permissions
// of its own: who may do what is asked to the context, on every request, in the same transaction that reads or writes.
import { createHash, randomUUID } from "node:crypto";
import { ContextError, LINES, MAX_TEXT, MAX_TITLE, exactly, fail, invalid, iso, plain } from "./context.mjs";
import { UUID } from "./roles.mjs";

export const REQUESTS_SCHEMA = "oiksys.requests.v1", MAX_QUESTION = 1000, LISTED = 100;
const CHOICES = ["new", "replaces", "still_right"];

/** The rules of who may, in one place. `area`: this person is of the area that was asked. `asked`: they are who asked.
 * Who approves is a decision of the owner of the company, and its only place is `approve`. */
const rules = ({ area, asked, access, drafted, wrote, owner, open }) => {
  const reaches = area && (access.edit || access.confirm), answers = area && !asked, words = wrote && reaches || area && access.confirm;
  return { sees: asked || reaches, words, draft: open && answers && access.edit && (!drafted || words), approve: open && answers && access.confirm,
    approves: answers && access.confirm, drafts: answers && access.edit, delete: asked || owner && reaches };
};
const sameWords = (row, { title, text }) => row.draft_title === title && row.draft_text === text;
/** Stands for every text of a client, with its version: it changes when one is written, changed or deleted. */
const known = (clientId, texts) => createHash("sha256").update(JSON.stringify([clientId, texts.map(one => [one.view.id, one.view.version]).sort()])).digest("base64url");
const refusedAsUnknown = error => { if (error instanceof ContextError) fail(404, "not_found"); throw error; };

export class RequestStore {
  /** areas: the roles of the installation, `[{ id, label }]`, without the guests. */
  constructor(db, permissions, context, areas, now = Date.now) {
    this.db = db; this.permissions = permissions; this.context = context; this.now = now;
    this.areas = new Map(areas.map(one => [one.id, one.label]));
  }

  async role(tx, person) {
    const role = (await this.permissions.person(person, tx))?.role;
    return this.areas.has(role) ? role : null;
  }
  /** The areas that can answer about a client, without counting whoever asks: somebody confirms and somebody writes. */
  async answering(tx, clientId, asker, only = null) {
    const people = (await tx.query("SELECT user_id FROM role_assignments WHERE $1::text IS NULL OR role=$1", [only])).map(row => row.user_id);
    const found = (await this.permissions.among([...people, ...this.permissions.roles.owners].filter(id => id !== asker), clientId, tx))
      .filter(one => one.may("clientes", "leer") && one.may("context", "leer"));
    const inside = (area, action) => found.some(one => one.role === area && one.may("context", action));
    return [...this.areas.keys()].filter(area => (!only || area === only) && inside(area, "confirmar") && inside(area, "editar"));
  }
  async readers(tx, clientId) {
    const people = await tx.query("SELECT user_id FROM identities UNION SELECT user_id FROM role_assignments");
    return (await this.permissions.among([...people.map(row => row.user_id), ...this.permissions.roles.owners], clientId, tx))
      .filter(one => one.may("clientes", "leer") && one.may("context", "leer")).length;
  }

  /** The request and what this person may do with it. One that is not for them is the same refusal as one that does not exist. */
  async open(tx, me, id) {
    const [row] = await tx.query("SELECT * FROM oiksys_requests WHERE id=$1 AND deleted_at IS NULL", [id]);
    if (!row) fail(404, "not_found");
    const access = await this.context.access(tx, me.id, row.client_id).catch(refusedAsUnknown);
    const may = rules({ area: await this.role(tx, me.id) === row.area, asked: row.asked_by === me.id, access, owner: me.owner,
      drafted: row.draft_id !== null, wrote: row.drafted_by === me.id, open: row.answered_by === null });
    if (!may.sees) fail(404, "not_found");
    return { row, may, client: access.client };
  }
  base(row, client, who, may, about) {
    return { id: row.id, kind: row.kind, state: row.answered_by ? "answered" : row.draft_id ? "drafted" : "waiting", client,
      area: { id: row.area, name: this.areas.get(row.area) ?? "" }, question: row.question, about: about.has(row.about) ? row.about : null,
      asked_by: who(row.asked_by), asked_at: iso(row.asked_at), drafted_by: row.drafted_by && who(row.drafted_by), drafted_at: row.drafted_at && iso(row.drafted_at),
      may: { draft: may.draft, approve: may.approve, delete: may.delete } };
  }
  async existing(tx, ids) {
    const wanted = ids.filter(Boolean);
    return new Set(wanted.length ? (await tx.query("SELECT id FROM oiksys_context WHERE id = ANY($1)", [wanted])).map(row => row.id) : []);
  }
  async one(tx, me, id) {
    const { row, may, client } = await this.open(tx, me, id), answered = row.answered_by !== null;
    const [text] = answered ? await this.context.texts(tx, row.client_id, row.text_id) : [];
    const [gone] = answered && !text ? await tx.query("SELECT person, at FROM oiksys_context_deletions WHERE id=$1", [row.text_id]) : [];
    const who = await this.context.people(tx, [row.asked_by, row.drafted_by, row.answered_by, gone?.person]);
    const texts = may.approve ? await this.context.texts(tx, row.client_id) : [];
    return { ...this.base(row, client, who, may, await this.existing(tx, [row.about])),
      draft: row.draft_id && may.words ? { id: row.draft_id, title: row.draft_title, text: row.draft_text } : null,
      answer: answered ? { by: who(row.answered_by), at: iso(row.answered_at), choice: row.choice, version: row.text_version,
        text: text?.view ?? null, deleted: gone ? { by: who(gone.person), at: iso(gone.at) } : null } : null,
      can_be_answered: answered ? null : (await this.answering(tx, row.client_id, row.asked_by, row.area)).length > 0,
      ...(may.approve ? { review: { known: known(row.client_id, texts), readers: await this.readers(tx, row.client_id), texts: texts.map(one => one.view) } } : {}) };
  }

  async list(me) {
    return this.permissions.snapshot(async tx => {
      const may = async (app, action) => (await this.permissions.clients(me.id, app, action, tx)).clientes;
      const listed = new Set(await may("clientes", "leer")), reads = (await may("context", "leer")).filter(id => listed.has(id));
      const edits = new Set(await may("context", "editar")), confirms = new Set(await may("context", "confirmar")), role = await this.role(tx, me.id);
      const select = (where, order, values) => tx.query(`SELECT r.*, c.name AS client_name, count(*) OVER ()::int AS total FROM oiksys_requests r
        JOIN oiksys_clients c ON c.id = r.client_id WHERE r.deleted_at IS NULL AND r.client_id = ANY($1) AND ${where} ORDER BY ${order} LIMIT ${LISTED}`, values);
      const mine = await select("r.asked_by=$2", "r.asked_at DESC, r.id", [reads, me.id]);
      const theirs = role === null ? [] : await select("r.area=$2 AND r.asked_by<>$3 AND r.answered_by IS NULL", "r.asked_at, r.id",
        [reads.filter(id => edits.has(id) || confirms.has(id)), role, me.id]);
      const who = await this.context.people(tx, [...mine, ...theirs].flatMap(row => [row.asked_by, row.drafted_by])), about = await this.existing(tx, [...mine, ...theirs].map(row => row.about));
      const view = row => this.base(row, { id: row.client_id, name: row.client_name }, who, rules({ area: role === row.area, asked: row.asked_by === me.id, owner: me.owner,
        access: { edit: edits.has(row.client_id), confirm: confirms.has(row.client_id) }, drafted: row.draft_id !== null, wrote: row.drafted_by === me.id, open: row.answered_by === null }), about);
      const more = rows => (rows[0]?.total ?? 0) - rows.length;
      return { schema_version: REQUESTS_SCHEMA, mine: mine.map(view), more_mine: more(mine), to_answer: theirs.map(view), more_to_answer: more(theirs) };
    });
  }
  async areasFor(me, clientId) {
    return this.permissions.snapshot(async tx => {
      await this.context.access(tx, me.id, clientId);
      return { schema_version: REQUESTS_SCHEMA, areas: (await this.answering(tx, clientId, me.id)).map(id => ({ id, name: this.areas.get(id) })) };
    });
  }

  // The writes. Whoever calls holds the lock that the changes of permissions, roles and clients take, so what was allowed when it
  // began is still allowed when it is written, and two of them go one after the other. The permission is asked before anything else.
  log(tx, me, id, action) { return tx.run("INSERT INTO oiksys_request_log (request_id, action, person, at) VALUES ($1, $2, $3, $4)", [id, action, me.id, this.now()]); }

  async ask(tx, me, id, { client_id: clientId, area, question, about }) {
    await this.context.access(tx, me.id, clientId);
    const [row] = await tx.query("SELECT * FROM oiksys_requests WHERE id=$1", [id]);
    if (row) {
      if (row.asked_by !== me.id || row.deleted_at !== null) fail(404, "not_found");
      if (row.client_id !== clientId || row.area !== area || row.question !== question || row.about !== about) fail(409, "different_request");
    } else {
      if (about !== null && !(await tx.query("SELECT 1 FROM oiksys_context WHERE id=$1 AND client_id=$2", [about, clientId])).length) fail(404, "not_found");
      if (!(await this.answering(tx, clientId, me.id, area)).length) fail(409, "cannot_be_answered");
      await tx.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, about, asked_by, asked_at) VALUES ($1, 'question', $2, $3, $4, $5, $6, $7)",
        [id, clientId, area, question, about, me.id, this.now()]);
      await this.log(tx, me, id, "asked");
    }
    return this.one(tx, me, id);
  }
  async draft(tx, me, id, { draft_id: seen, title, text }) {
    const { row, may } = await this.open(tx, me, id);
    if (!may.drafts) fail(403, "forbidden");
    if (row.answered_by) fail(409, "already_answered");
    if (row.drafted_by !== me.id || !sameWords(row, { title, text })) {
      if (row.draft_id !== seen) fail(409, "draft_changed");
      if (!may.draft) fail(403, "forbidden");
      await tx.run(`UPDATE oiksys_requests SET draft_id=$2, draft_title=$3, draft_text=$4, drafted_by=$5, drafted_connection=NULL, drafted_program=NULL, drafted_at=$6 WHERE id=$1`,
        [id, randomUUID(), title, text, me.id, this.now()]);
      await this.log(tx, me, id, "drafted");
    }
    return this.one(tx, me, id);
  }
  async approve(tx, me, id, { draft_id: seen, known: saw, choice, text_id: textId }) {
    const { row, may } = await this.open(tx, me, id);
    if (!may.approves) fail(403, "forbidden");
    if (row.answered_by) {
      // The answer to this same approval was lost. Anything else is somebody who came second.
      if (row.answered_by !== me.id || row.choice !== choice || row.answered_draft !== seen || choice !== "new" && row.text_id !== textId) fail(409, "already_answered");
      return this.one(tx, me, id);
    }
    if (row.draft_id !== seen) fail(409, "draft_changed");
    const texts = await this.context.texts(tx, row.client_id), target = texts.find(one => one.view.id === textId)?.view;
    if (known(row.client_id, texts) !== saw) fail(409, "context_changed");
    if (choice !== "new" && !target) fail(404, "not_found");
    const kept = choice === "new" ? randomUUID() : textId;
    const version = choice === "still_right" ? target.version
      : await this.context.keep(tx, row.drafted_by, row.client_id, kept, { version: target?.version ?? 0, title: row.draft_title, text: row.draft_text });
    await this.context.confirm(tx, me.id, me.owner, row.client_id, kept, { version });
    await tx.run(`UPDATE oiksys_requests SET answered_by=$2, answered_at=$3, choice=$4, answered_draft=draft_id, text_id=$5, text_version=$6, draft_id=NULL, draft_title=NULL,
      draft_text=NULL, drafted_by=NULL, drafted_connection=NULL, drafted_program=NULL, drafted_at=NULL WHERE id=$1`, [id, me.id, this.now(), choice, kept, version]);
    await this.log(tx, me, id, "approved");
    return this.one(tx, me, id);
  }
  async remove(tx, me, id) {
    const { may } = await this.open(tx, me, id);
    if (!may.delete) fail(403, "forbidden");
    await tx.run(`UPDATE oiksys_requests SET question=NULL, deleted_at=$2, draft_id=NULL, draft_title=NULL, draft_text=NULL, drafted_by=NULL, drafted_connection=NULL,
      drafted_program=NULL, drafted_at=NULL WHERE id=$1`, [id, this.now()]);
    await this.log(tx, me, id, "deleted");
  }
}

const ROUTE = /^\/api\/bff\/v1\/(?:clients\/([^/]+)\/request-areas|requests(?:\/([^/]+)(?:\/(draft|approve))?)?)$/;
export const requestsRoute = path => ROUTE.test(path);
const uuid = value => typeof value === "string" && UUID.test(value) ? value.toLowerCase() : invalid();
const orNull = value => value === null ? null : uuid(value);

// The body of each write, with exactly its fields.
const READS = {
  ask(body) {
    exactly(body, ["client_id", "area", "question", "about"]);
    if (typeof body.client_id !== "string" || typeof body.area !== "string" || body.area.length > 128) invalid();
    return { client_id: body.client_id, area: body.area, question: plain(body.question, MAX_QUESTION, LINES), about: orNull(body.about) };
  },
  draft(body) {
    exactly(body, ["draft_id", "title", "text"]);
    return { draft_id: orNull(body.draft_id), title: plain(body.title, MAX_TITLE, ""), text: plain(body.text, MAX_TEXT, LINES) };
  },
  approve(body) {
    exactly(body, ["draft_id", "known", "choice", "text_id"]);
    const { known, choice } = body, given = { draft_id: orNull(body.draft_id), known, choice, text_id: orNull(body.text_id) };
    if (typeof known !== "string" || known.length > 64 || !CHOICES.includes(choice) || (choice === "new") !== (given.text_id === null) || choice !== "still_right" && given.draft_id === null) invalid();
    return given;
  },
};

/** As `handleContext`: `authorized(tx)` says who the person is now, inside the transaction that writes. The caller has checked the session, and `Origin` and CSRF in a write. */
export async function handleRequests(store, { path, search, method, body, identity, authorized }) {
  const [, clientId, given, step] = ROUTE.exec(path), reading = { id: identity.id, owner: identity.is_owner === true };
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (!(given === undefined ? ["GET"] : step ? [step === "draft" ? "PUT" : "POST"] : ["GET", "PUT", "DELETE"]).includes(method)) fail(405, "method_not_allowed");
  if (clientId !== undefined) return store.areasFor(reading, clientId);
  if (given === undefined) return store.list(reading);
  const id = uuid(given), answer = request => ({ schema_version: REQUESTS_SCHEMA, request });
  if (method === "GET") return answer(await store.permissions.snapshot(tx => store.one(tx, reading, id)));
  const write = method === "DELETE" ? "remove" : step ?? "ask", change = write === "remove" ? null : READS[write](await body());
  return store.db.tx(async tx => {
    await store.permissions.lock(tx);
    const me = await authorized(tx) ?? fail(403, "forbidden"), done = await store[write](tx, { id: identity.id, owner: me.is_owner === true }, id, change);
    return write === "remove" ? { schema_version: REQUESTS_SCHEMA, deleted: true } : answer(done);
  });
}
