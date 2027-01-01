// One request (oiksys.requests.v1): somebody asks an area something about a client, they go back and forth until it is clear, somebody
// of that area drafts the answer and approves it, and it is one more text of what is known of that client (oiksys.context.v1). It has no
// answers and no permissions of its own: who may do what is asked to the context, on every request, in the same transaction that reads or writes.
import { createHash, randomUUID } from "node:crypto";
import { ContextError, LINES, MAX_TEXT, MAX_TITLE, exactly, fail, invalid, iso, mayConfirm, written } from "./context.mjs";
import { CLIENT_ID } from "./clients.mjs";
import { readable } from "./people.mjs";
import { UUID } from "./roles.mjs";
import { hasUnsent } from "./unsent.mjs";

// What the agents of one person may write in a day, all of them together: questions, messages and drafts. By hand there is no limit.
export const REQUESTS_SCHEMA = "oiksys.requests.v1", MAX_QUESTION = 1000, LISTED = 100, AGENT_WRITES = 20;
// How long a message is, and how many a conversation has: one that needs more is for speaking, and what comes out of it is kept.
export const MAX_MESSAGE = 1000, MESSAGES = 40;
const CHOICES = ["new", "replaces", "still_right"];
// How many colleagues are said by their name to an agent. Of the others, only how many there are.
const NAMED = 20;
// What this release knows how to answer. Another one is as if it did not exist, so that going back from a later release is safe.
export const KIND = "question";
// A question that an agent wrote and its person has not sent. Only they get it, and it never changes: it is sent, with these words or with others, or it is deleted.
export const PREPARED = "prepared";

/** Who may, in one place. `area`: this person is of the area that was asked. `asked`: they are who asked.
 * Who approves is a decision of the owner of the company, and its only place is `approves`. What each choice asks besides is in `choices`. */
const rules = ({ area, asked, access, drafted, wrote, owner, open }) => {
  const reaches = area && (access.edit || access.confirm), answers = area && !asked, words = wrote && reaches || area && access.confirm;
  const approves = answers && access.confirm, drafts = answers && access.edit;
  return { sees: asked || reaches, words, approves, drafts, draft: open && drafts && (!drafted || words), discard: open && approves && drafted, delete: asked || owner };
};
/** Whom a question waits for: `last`, the last thing said after it. Who asked, when somebody of the area wrote it and they have neither
 * answered nor said «Visto». Nobody, once it is answered and before it is sent. */
const turnOf = (row, last) => row.kind !== KIND || row.answered_by !== null ? null : last && last.person !== row.asked_by && last.position > row.seen_message ? "asker" : "area";
export const sameWords = (row, { title, text }) => row.draft_title === title && row.draft_text === text;
/** Stands for what somebody has in front when they approve. Before the point, every text of the client, with its words: it changes when one is
 * written, changed or deleted, and also when a backup brings back the same version with others. After it, the last thing that was said. */
const known = (clientId, texts, last) => `${createHash("sha256").update(JSON.stringify([clientId, texts.map(({ view }) => [view.id, view.version, view.title, view.text]).sort()])).digest("base64url")}.${last ? last.id.slice(0, 18) : ""}`;
const writes = (crowd, person) => crowd.some(one => one.id === person && one.may("context", "editar"));
const NO_DRAFT = "draft_id=NULL, draft_title=NULL, draft_text=NULL, drafted_by=NULL, drafted_connection=NULL, drafted_program=NULL, drafted_at=NULL, source_draft=NULL, source_id=NULL, source_version=NULL";
const sourceOf = row => row.source_id && row.source_draft === row.draft_id ? { id: row.source_id, version: row.source_version } : null;
/** The turns of whoever asks who is in an area, which is what takes longest here. One at a time for each person, so that many questions of
 * one of them, or of their agent, do not hold back the rest; and `most` in all, so that the others keep connections of the database. */
function turns(most) {
  const last = new Map(), waiting = [];
  let busy = 0;
  return {
    async own(person, work) {
      const before = last.get(person), mine = Promise.withResolvers();
      last.set(person, mine.promise);
      try { await before; return await work(); } finally { if (last.get(person) === mine.promise) last.delete(person); mine.resolve(); }
    },
    async few(work) {
      if (busy < most) busy++; else await new Promise(resolve => waiting.push(resolve));
      try { return await work(); } finally { if (waiting.length) waiting.shift()(); else busy--; }
    },
  };
}
// The last thing said about each question of a list, `l`. Whether it waits for who asked, as `turnOf` says it. And whether an agent of a person has prepared something to say.
export const LAST = "LEFT JOIN LATERAL (SELECT id, position, person, body, at FROM oiksys_request_messages m WHERE m.request_id = r.id AND m.sent ORDER BY m.position DESC LIMIT 1) l ON true";
export const ASKED_BACK = "l.person <> r.asked_by AND l.position > r.seen_message";
const OWN = person => `EXISTS (SELECT 1 FROM oiksys_request_messages o WHERE o.request_id = r.id AND o.person = ${person} AND NOT o.sent AND o.body IS NOT NULL)`;
/** Colleagues as the agent of somebody gets them, only by name: `names`, and apart, in `administer`, who sees the client because they administer. `more`: how many
 * there are besides, with whoever has no name that can be shown. */
export function byName(people) {
  const named = people.filter(one => one.name).sort((a, b) => a.administers - b.administers || a.name.localeCompare(b.name, "es")), shown = named.slice(0, NAMED);
  const of = administers => shown.filter(one => one.administers === administers).map(one => one.name);
  return { names: of(false), administer: of(true), more: people.length - shown.length };
}
const refusedAsUnknown = error => { if (error instanceof ContextError) fail(404, "not_found"); throw error; };

// The same decision for Inicio and the mail. A reply still with its agent is never a reason to write.
export function areaTurn(row, person, edits, confirms) {
  const can = confirms.has(row.client_id) && (row.draft_id !== null ? mayConfirm({ confirm: true }, person, row.drafted_by) : row.has_texts) || edits.has(row.client_id) && row.draft_id === null;
  return can && (turnOf(row, row.person && row) === "area" || row.draft_id !== null && row.drafted_at >= row.said_at);
}

export class RequestStore {
  /** areas: the roles of the installation, `[{ id, label }]`, without the guests. */
  constructor(db, permissions, context, areas, now = Date.now) {
    this.db = db; this.permissions = permissions; this.context = context; this.now = now;
    this.areas = new Map(areas.map(one => [one.id, one.label])); this.turns = turns(3);
  }

  async role(tx, person) {
    const role = (await this.permissions.person(person, tx))?.role;
    return this.areas.has(role) ? role : null;
  }
  /** Of these people, those who read what is known of that client now, with what they may do there. */
  async readers(tx, clientId, people) {
    return (await this.permissions.among(people, clientId, tx)).filter(one => one.may("clientes", "leer") && one.may("context", "leer"));
  }
  /** The same, of the people of an area or, without one, of everybody. `also`: one more, of any area. Asking the permissions of many
   * people is what takes longest here, so each request does it once at most, and a write before it takes the lock (`ahead`). */
  async crowd(tx, clientId, area = null, also = null, ahead = null) {
    if (ahead?.covers(clientId, area, also) && ahead.standing === await this.standing(tx)) return ahead.people;
    return this.readers(tx, clientId, [...await this.known(tx, area), also].filter(Boolean));
  }
  /** Everybody that there is, or whoever has the role of an area, with the owners. */
  async known(tx, area = null) {
    // Whoever is only prepared does not know that they are here: nothing waits for them until they are invited.
    const rows = await tx.query(`SELECT k.user_id FROM (${area === null ? "SELECT user_id FROM identities UNION SELECT user_id FROM role_assignments" : "SELECT user_id FROM role_assignments WHERE role=$1"}) k
      WHERE NOT EXISTS (SELECT 1 FROM invitations v WHERE v.user_id=k.user_id AND v.state='prepared')`, area === null ? [] : [area]);
    return [...rows.map(row => row.user_id), ...this.permissions.roles.owners];
  }
  /** The mark of what `among` depends on: how many changes of permissions, roles and people there are, and the revision of the clients. How many, and not
   * the greatest `id`: one that was on its way keeps a lower one. And how many are only prepared (`known`): to invite them is no change of the others, and one more always is. */
  async standing(tx) {
    const [now] = await tx.query("SELECT (SELECT count(*) FROM permisos_cambios) AS permissions, (SELECT revision FROM oiksys_client_registry) AS clients, (SELECT count(*) FROM invitations WHERE state='prepared') AS prepared");
    return `${now.permissions} ${now.clients} ${now.prepared}`;
  }
  /** The crowd that a write is going to need, read without the lock, for which everybody waits. It is used only if nothing changed when
   * the lock is taken: the mark is of the same snapshot. `find(tx)`: about which client and area, `{ clientId, area }`, after asking for the
   * permission, so that the time does not say that a hidden client exists. `me.first(tx)`: what is asked even before. A refusal here is nothing, because the write says it again. */
  async ahead(me, find) {
    return this.turns.few(() => this.permissions.snapshot(async tx => {
      await me.first?.(tx);
      const { clientId, area } = await find(tx);
      const covers = (client, of, also) => client === clientId && (area === null || of === area && (also === null || also === me.id));
      return { covers, standing: await this.standing(tx), people: await this.crowd(tx, clientId, area, me.id) };
    })).catch(error => { if (error instanceof ContextError) return null; throw error; });
  }
  async aheadOfAsking(me, { client_id: clientId, area }) { return this.ahead(me, async tx => { await this.context.access(tx, me.id, clientId); return { clientId, area }; }); }
  async aheadOfDraft(me, id) { return this.ahead(me, async tx => { const { row, may } = await this.open(tx, me, id); return { clientId: row.client_id, area: may.approves ? null : row.area }; }); }
  reached(crowd, area, asker) {
    return crowd.filter(one => one.role === area && one.id !== asker && (one.may("context", "editar") || one.may("context", "confirmar"))).map(one => one.id);
  }
  /** The people of each of these areas who would see the question, without whoever asks. Nobody asks a role: they ask people. */
  async inside(tx, crowd, areas, asker) {
    const of = area => this.reached(crowd, area, asker);
    const who = await this.context.people(tx, areas.flatMap(of));
    return area => of(area).map(who).sort((a, b) => a.display_name.localeCompare(b.display_name, "es"));
  }
  /** Whether an area can answer, without counting whoever asks: somebody confirms what somebody writes. `drafter`: whoever wrote the
   * draft that waits, who counts as somebody who writes also when they are of another area since. */
  answers(crowd, area, asker, drafter = null) {
    const others = crowd.filter(one => one.id !== asker), authors = others.filter(one => (one.role === area || one.id === drafter) && one.may("context", "editar"));
    return this.areas.has(area) && others.some(who => who.role === area && who.may("context", "confirmar") && authors.some(author => mayConfirm({ confirm: true }, who.id, author.id)));
  }
  /** Which of the three ways to approve somebody has now, with the draft there is and the texts of the client. */
  choices(me, { row, may, access }, texts, drafterWrites) {
    const mine = author => may.approves && row.answered_by === null && mayConfirm(access, me.id, author), words = row.draft_id !== null && mine(row.drafted_by);
    return { new: words && (access.edit || drafterWrites), replaces: words && access.edit && texts.length > 0, still_right: texts.some(one => mine(one.writtenBy)) };
  }

  /** The request and what this person may do with it. One that is not for them is the same refusal as one that does not exist.
   * `deleting`: an owner who reads that client may delete one that they do not see, and gets nothing else of it. */
  async open(tx, me, id, deleting = false) {
    const [row] = await tx.query("SELECT * FROM oiksys_requests WHERE id=$1 AND (kind=$2 OR kind=$3 AND asked_by=$4) AND deleted_at IS NULL", [id, KIND, PREPARED, me.id]);
    if (!row) fail(404, "not_found");
    const access = await this.context.access(tx, me.id, row.client_id).catch(refusedAsUnknown);
    const may = rules({ area: await this.role(tx, me.id) === row.area, asked: row.asked_by === me.id, access, owner: me.owner,
      drafted: row.draft_id !== null, wrote: row.drafted_by === me.id, open: row.answered_by === null });
    if (!may.sees && !(deleting && may.delete)) fail(404, "not_found");
    return { row, may, access };
  }
  /** Whether what this person has written over it can still go (oiksys.unsent.v1): with `send`, over the question that their agent prepared; with `request`, as its answer;
   * with `say`, as what they say in it. */
  async waits(tx, me, id, kind) {
    try {
      const { row, may } = await this.open(tx, me, id);
      return row.answered_by === null && (kind === "send" ? row.kind === PREPARED : row.kind === KIND && (kind === "say" || may.drafts));
    } catch (error) { if (error?.status === 404) return false; throw error; }
  }
  base(row, client, who, about) {
    return { id: row.id, kind: KIND, state: row.kind === PREPARED ? "prepared" : row.answered_by ? "answered" : row.draft_id ? "drafted" : "waiting", client,
      area: { id: row.area, name: this.areas.get(row.area) ?? "" }, question: row.question, about: about.has(row.about) ? row.about : null,
      asked_by: who(row.asked_by), asked_at: iso(row.asked_at), drafted_by: row.drafted_by && who(row.drafted_by), drafted_at: row.drafted_at && iso(row.drafted_at),
      // The agent that wrote it for that person, by the name it gives itself, or null when it was by hand.
      asked_program: row.asked_program, drafted_program: row.drafted_program };
  }
  async existing(tx, ids) {
    const wanted = ids.filter(Boolean);
    return new Set(wanted.length ? (await tx.query("SELECT id FROM oiksys_context WHERE id = ANY($1)", [wanted])).map(row => row.id) : []);
  }
  /** What was said after the question, in order, and what an agent of this person prepared to say. That one is of nobody else. */
  async said(tx, me, id) {
    const rows = await tx.query("SELECT * FROM oiksys_request_messages WHERE request_id=$1 AND body IS NOT NULL AND (sent OR person=$2) ORDER BY position", [id, me.id]);
    const messages = rows.filter(row => row.sent);
    return { messages, last: messages.at(-1) ?? null, prepared: rows.find(row => !row.sent) ?? null };
  }
  /** `crowd`: the people of the area, when whoever calls has them already. */
  async one(tx, me, id, crowd = null) {
    const found = await this.open(tx, me, id), { row, may, access } = found, answered = row.answered_by !== null, { messages, last, prepared } = await this.said(tx, me, id), turn = turnOf(row, last);
    const [text] = answered ? await this.context.texts(tx, row.client_id, row.text_id) : [];
    const [gone] = answered && !text ? await tx.query("SELECT person, at FROM oiksys_context_deletions WHERE id=$1", [row.text_id]) : [];
    const who = await this.context.people(tx, [row.asked_by, row.drafted_by, row.answered_by, gone?.person, ...messages.map(one => one.person)]);
    const approves = may.approves && !answered, texts = approves ? await this.context.texts(tx, row.client_id) : [];
    if (!answered) crowd ??= approves ? await this.crowd(tx, row.client_id, null, null, me.ahead) : await this.crowd(tx, row.client_id, row.area, row.drafted_by, me.ahead);
    const [about] = row.kind === PREPARED && row.about ? await this.context.texts(tx, row.client_id, row.about) : [];
    const approve = this.choices(me, found, texts, approves && writes(crowd, row.drafted_by));
    const draft = row.draft_id && may.words ? { id: row.draft_id, title: row.draft_title, text: row.draft_text } : null;
    const source = draft && sourceOf(row);
    if (source) {
      // Only the current texts of this client. Whoever approves already has them in the same snapshot.
      const current = approves ? texts.find(one => one.view.id === source.id) : (await this.context.texts(tx, row.client_id, source.id))[0];
      if (current) draft.source = { text: current.view, changed: current.view.version !== source.version };
    }
    return { ...this.base(row, access.client, who, await this.existing(tx, [row.about])), draft,
      answer: answered ? { by: who(row.answered_by), at: iso(row.answered_at), choice: row.choice, version: row.text_version,
        text: text?.view ?? null, deleted: gone ? { by: who(gone.person), at: iso(gone.at) } : null } : null,
      can_be_answered: answered ? null : this.answers(crowd, row.area, row.asked_by, row.drafted_by),
      turn, messages: messages.map(one => ({ id: one.id, by: who(one.person), at: iso(one.at), text: one.body, program: one.program })),
      seen_at: last && row.seen_message === last.position ? iso(row.seen_at) : null,
      prepared_message: prepared && { id: prepared.id, text: prepared.body, program: prepared.program, at: iso(prepared.at), behind: (last?.position ?? 0) >= prepared.position },
      may: { draft: may.draft, discard: may.discard, approve, delete: may.delete, write: turn !== null && messages.length < MESSAGES, seen: turn === "asker" && row.asked_by === me.id },
      // What its person needs in front to send it: who is going to read it now, and the title of the text it is about.
      ...(row.kind === PREPARED ? { to_send: { people: (await this.inside(tx, crowd, [row.area], me.id))(row.area), about_title: about?.view.title ?? null } } : {}),
      ...(Object.values(approve).includes(true) ? { review: { known: known(row.client_id, texts, last), readers: crowd.length, texts: texts.map(one => one.view) } } : {}) };
  }

  /** `after`: where each list goes on, `[asked_at, id]` of the last one that was given, or null to start. `client`: only what is of that one. */
  async list(me, { client = null, ...after } = {}, { answerVersion = false } = {}) {
    return this.permissions.snapshot(async tx => {
      const may = async (app, action) => (await this.permissions.clients(me.id, app, action, tx)).clientes;
      const listed = new Set(await may("clientes", "leer")), reads = (await may("context", "leer")).filter(id => listed.has(id) && (client === null || id === client));
      const edits = new Set(await may("context", "editar")), confirms = new Set(await may("context", "confirmar")), role = await this.role(tx, me.id);
      // Only what this person may see leaves the database, so neither a count nor the time it takes says that there is something else.
      const select = (where, [asked, id], [than, order], clients, ...values) => pick(KIND, where, [asked, id], [than, order], clients, ...values);
      const pick = (kind, where, [asked, id], [than, order], clients, ...values) => tx.query(`SELECT r.*, c.name AS client_name, count(*) OVER ()::int AS total,
        EXISTS (SELECT 1 FROM oiksys_context k WHERE k.client_id = r.client_id) AS has_texts, l.position, l.person, l.body, l.at AS said_at, ${OWN("$" + (4 + values.length))} AS to_say
        FROM oiksys_requests r JOIN oiksys_clients c ON c.id = r.client_id ${LAST} WHERE r.kind='${kind}' AND r.deleted_at IS NULL AND r.client_id = ANY($1) AND ($2::bigint IS NULL OR (r.asked_at, r.id) ${than} ($2::bigint, $3::uuid))
        AND ${where} ORDER BY r.asked_at ${order}, r.id ${order} LIMIT ${LISTED}`, [clients, asked, id, ...values, me.id]);
      const mine = await select("r.asked_by=$4", after.mine ?? [null, null], ["<", "DESC"], reads, me.id);
      const theirs = role === null ? [] : await select("r.area=$4 AND r.asked_by<>$5 AND r.answered_by IS NULL", after.to_answer ?? [null, null], [">", "ASC"],
        reads.filter(id => edits.has(id) || confirms.has(id)), role, me.id);
      // What their agents wrote and they have not sent. It is apart: nobody has been asked.
      const prepared = await pick(PREPARED, "r.asked_by=$4", [null, null], [">", "ASC"], reads, me.id);
      // Of what this person asked, what waits for them. It is among theirs too, which may have a hundred newer ones.
      const back = await select(`r.asked_by=$4 AND r.answered_by IS NULL AND (${ASKED_BACK} OR ${OWN("$4")})`, [null, null], [">", "ASC"], reads, me.id), every = [...mine, ...theirs, ...prepared, ...back];
      const who = await this.context.people(tx, every.flatMap(row => [row.asked_by, row.drafted_by, row.answered_by, row.person])), about = await this.existing(tx, every.flatMap(row => [row.about, row.text_id])), read = await this.read(tx, me.id, mine);
      // Whether somebody of the area can take it further now: write the answer, approve the draft there is, or say that a text already answers.
      const theirTurn = row => areaTurn(row, me.id, edits, confirms);
      const view = row => ({ ...this.base(row, { id: row.client_id, name: row.client_name }, who, about), turn: turnOf(row, row.person && row), prepared_message: row.to_say,
        last: row.person && { by: who(row.person), at: iso(row.said_at), text: row.body },
        your_turn: row.answered_by === null && (row.to_say || (row.asked_by === me.id ? turnOf(row, row.person && row) === "asker" : theirTurn(row))),
        answered: row.answered_by && { by: who(row.answered_by), at: iso(row.answered_at), text_id: about.has(row.text_id) ? row.text_id : null,
          ...(answerVersion && { version: row.text_version }), read: read.has(row.id) } }), more = rows => (rows[0]?.total ?? 0) - rows.length;
      // In the page of a client, whoever asked reads who can answer now: of one client, its people are looked at once.
      const waiting = client === null ? [] : mine.filter(row => row.answered_by === null), crowd = waiting.length ? await this.crowd(tx, client) : [];
      const inside = await this.inside(tx, crowd, waiting.map(row => row.area), me.id);
      const own = client === null ? view : row => ({ ...view(row), can_answer: waiting.includes(row) && this.answers(crowd, row.area, row.asked_by, row.drafted_by) ? inside(row.area) : [] });
      const next = rows => more(rows) ? `${rows.at(-1).asked_at}_${rows.at(-1).id}` : null;
      return { schema_version: REQUESTS_SCHEMA, mine: mine.map(own), more_mine: more(mine), next_mine: next(mine),
        to_answer: theirs.map(view), more_to_answer: more(theirs), next_to_answer: next(theirs), to_send: prepared.map(view), more_to_send: more(prepared),
        to_reply: back.map(view), more_to_reply: more(back) };
    });
  }
  async areasFor(me, clientId) {
    return this.permissions.snapshot(async tx => {
      await this.context.access(tx, me.id, clientId);
      const crowd = await this.crowd(tx, clientId), areas = [...this.areas].filter(([id]) => this.answers(crowd, id, me.id));
      const inside = await this.inside(tx, crowd, areas.map(([id]) => id), me.id);
      return { schema_version: REQUESTS_SCHEMA, areas: areas.map(([id, name]) => ({ id, name, people: inside(id) })) };
    });
  }

  /** What each of the team may do, about any client. To read it for everybody is what takes longest here, so the last one is kept for as long as nothing that it depends on
   * has changed: the mark is read each time, in the snapshot of whoever asks. Not for a transaction that has changed a permission itself. */
  async team(tx) {
    const standing = await this.standing(tx), kept = this.lastTeam;
    if (kept?.standing === standing) return kept.people;
    const people = await this.permissions.amongAll(await this.known(tx), tx);
    this.lastTeam = { standing, people };
    return people;
  }
  /** Who else of the team sees this client and what is known of it now, `[{ id, name, administers }]`: the same people that the portal counts as who will read a text of it.
   * **The only place that says it, and only to one of them:** for whoever does not see both it is null, which is not nobody (oiksys-context-v1, «Who else sees a client»).
   * `administers`: they see it because they administer and see every client, and nobody gave them this one. Who is in charge of it, nobody knows here. */
  async colleagues(tx, person, clientId) {
    const all = (await this.team(tx)).filter(one => one.may("clientes", "leer", clientId) && one.may("context", "leer", clientId)), others = all.filter(one => one.id !== person), { roles } = this.permissions;
    if (all.length === others.length) return null;
    const admins = await roles.adminRoles(tx);
    const who = await this.context.people(tx, others.map(one => one.id));
    return others.map(({ id, role, every }) => ({ id, name: readable(who(id).display_name), administers: every && roles.effectiveRole({ id, is_guest: false }, role, admins).can_manage_roles }));
  }

  /** The same readers for the client page. Only a name that can be shown can have a face. */
  async readersOf(person, clientId) {
    return this.permissions.snapshot(async tx => {
      await this.context.access(tx, person, clientId);
      const others = await this.colleagues(tx, person, clientId);
      if (others === null) fail(404, "not_found");
      const people = others.filter(one => one.name).map(({ id, name }) => ({ id, name }));
      return { schema_version: "oiksys.client-colleagues.v1", client_id: clientId, people, unnamed: others.length - people.length };
    });
  }

  /** Whom this person can ask something, of any client that they read: everybody that `areasFor` would give for one of them. */
  async askable(tx, person) {
    const team = await this.permissions.amongAll(await this.known(tx), tx), found = new Set();
    for (const client of await this.context.reads(tx, person)) {
      const crowd = team.filter(one => one.may("clientes", "leer", client) && one.may("context", "leer", client)).map(one => ({ id: one.id, role: one.role, may: (app, action) => one.may(app, action, client) }));
      for (const area of this.areas.keys()) {
        const more = this.reached(crowd, area, person).filter(id => !found.has(id));
        if (more.length && this.answers(crowd, area, person)) for (const id of more) found.add(id);
      }
    }
    return found;
  }

  // The writes. Whoever calls holds the lock that the changes of permissions, roles and clients take, so what was allowed when it
  // began is still allowed when it is written, and two of them go one after the other. The permission is asked before anything else.
  // `me.agent`: the connection and the program of the agent that does it for this person. By hand, there is none.
  log(tx, me, id, action) { return tx.run("INSERT INTO oiksys_request_log (request_id, action, person, at, connection, program) VALUES ($1, $2, $3, $4, $5, $6)", [id, action, me.id, this.now(), me.agent?.connection_id ?? null, me.agent?.program ?? null]); }

  /** Refuses an agent whose person has had that many questions, messages and drafts written by agents today, the day of the company. It is counted in the log, which
   * only grows: deleting a question gives nothing back. Under the lock, so two at once do not both pass. */
  async withinDay(tx, me) {
    if (!me.agent) return;
    const now = this.now(), today = this.context.day(now);
    const wrote = await tx.query("SELECT at FROM oiksys_request_log WHERE person=$1 AND connection IS NOT NULL AND action IN ('prepared', 'prepared_message', 'asked', 'drafted') AND at > $2", [me.id, now - 26 * 3_600_000]);
    if (wrote.filter(one => this.context.day(one.at) === today).length >= AGENT_WRITES) fail(409, "daily_limit", { limit: AGENT_WRITES });
  }

  /** By hand, it asks. By an agent, it only prepares: the question is of its person alone until they send it, which is asking it by hand with that `id`,
   * as it is or with other words or another area. */
  async ask(tx, me, id, { client_id: clientId, area, question, about }) {
    await this.context.access(tx, me.id, clientId);
    const [row] = await tx.query("SELECT * FROM oiksys_requests WHERE id=$1", [id]), sends = row?.kind === PREPARED;
    if (row) {
      if (row.asked_by !== me.id || row.deleted_at !== null || ![KIND, PREPARED].includes(row.kind) || sends && me.agent) fail(404, "not_found");
      const same = row.area === area && row.question === question;
      if (row.client_id !== clientId || !(sends || same) || row.about !== about && !(sends && about === null)) fail(409, "different_request");
      if (!sends) return this.one(tx, me, id);
    } else if (about !== null && !(await tx.query("SELECT 1 FROM oiksys_context WHERE id=$1 AND client_id=$2", [about, clientId])).length) fail(404, "not_found");
    const crowd = await this.crowd(tx, clientId, area, null, me.ahead);
    if (!this.answers(crowd, area, me.id)) fail(409, "cannot_be_answered");
    if (sends) {
      // They have written others, perhaps in another page: the ones of their agent do not go in their place.
      if (row.question === question && row.area === area && await hasUnsent(tx, me.id, "send:" + id)) fail(409, "corrected");
      // Words that the person changed are theirs, and no longer of the agent.
      await tx.run(`UPDATE oiksys_requests SET kind=$2, area=$3, about=$4, asked_at=$5, question=$6, asked_connection=CASE WHEN question=$6 THEN asked_connection END,
        asked_program=CASE WHEN question=$6 THEN asked_program END WHERE id=$1`, [id, KIND, area, about, this.now(), question]);
    } else {
      await this.withinDay(tx, me);
      await tx.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, about, asked_by, asked_at, asked_connection, asked_program) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
        [id, me.agent ? PREPARED : KIND, clientId, area, question, about, me.id, this.now(), me.agent?.connection_id ?? null, me.agent?.program ?? null]);
    }
    await this.log(tx, me, id, me.agent ? "prepared" : "asked");
    return this.one(tx, me, id, crowd);
  }
  /** Somebody says something after the question. `message`: its identifier, which may be the one that their agent prepared. `last`: the last message
   * that they had in front, which has to be the last one now. */
  async say(tx, me, id, { message, text, last: seen }) {
    const { row } = await this.open(tx, me, id), [own] = await tx.query("SELECT * FROM oiksys_request_messages WHERE id=$1", [message]);
    if (row.kind === PREPARED) fail(409, "not_sent");
    if (own) {
      if (own.person !== me.id || own.request_id !== id) fail(404, "not_found");
      if (own.body === null) fail(409, "message_gone");
      if (own.sent) return own.body === text ? this.one(tx, me, id) : fail(409, "different_message");
    }
    const { last } = await this.said(tx, me, id), position = (last?.position ?? 0) + 1;
    if (row.answered_by) fail(409, "already_answered");
    if ((last?.id ?? null) !== seen) fail(409, "conversation_changed");
    if (position > MESSAGES) fail(409, "conversation_full");
    // As with a question: what their agent prepared does not go over what they have written.
    if (own?.body === text && await hasUnsent(tx, me.id, "say:" + id)) fail(409, "corrected");
    // Words that the person changed are theirs, and no longer of the agent.
    if (own) await tx.run(`UPDATE oiksys_request_messages SET sent=true, position=$2, at=$3, body=$4, connection=CASE WHEN body=$4 THEN connection END, program=CASE WHEN body=$4 THEN program END WHERE id=$1`, [message, position, this.now(), text]);
    else await tx.run("INSERT INTO oiksys_request_messages (id, request_id, person, body, position, sent, at) VALUES ($1, $2, $3, $4, $5, true, $6)", [message, id, me.id, text, position, this.now()]);
    await this.log(tx, me, id, "sent_message");
    return this.one(tx, me, id);
  }
  /** Throws away what their agent prepared to say. What was sent stays: somebody has read it. */
  async unsay(tx, me, id, { message }) {
    await this.open(tx, me, id);
    const [own] = await tx.query("SELECT * FROM oiksys_request_messages WHERE id=$1 AND request_id=$2 AND person=$3", [message, id, me.id]);
    if (!own) fail(404, "not_found");
    if (own.sent) fail(409, "already_sent");
    if (own.body !== null) {
      await tx.run("UPDATE oiksys_request_messages SET body=NULL WHERE id=$1", [message]);
      await this.log(tx, me, id, "discarded_message");
    }
    return this.one(tx, me, id);
  }
  /** «Visto»: who asked has read the last thing that was said, and it is the turn of the area again. It writes no message. */
  async seen(tx, me, id, { last: seen }) {
    const { row } = await this.open(tx, me, id);
    if (row.asked_by !== me.id) fail(403, "forbidden");
    if (row.kind === PREPARED) fail(409, "not_sent");
    if (row.answered_by) fail(409, "already_answered");
    const { last } = await this.said(tx, me, id);
    if (last?.id !== seen) fail(409, "conversation_changed");
    if (last.person === me.id) fail(403, "forbidden");
    if (row.seen_message !== last.position) {
      await tx.run("UPDATE oiksys_requests SET seen_message=$2, seen_at=$3 WHERE id=$1", [id, last.position, this.now()]);
      await this.log(tx, me, id, "seen");
    }
    return this.one(tx, me, id);
  }
  /** Who asked has opened the answer: it stops being news in any page of theirs, and for their agent. Beside what they have opened of the notices (work-notices.mjs), and a week as they are. */
  async opened(tx, me, id) {
    const { row } = await this.open(tx, me, id);
    if (row.asked_by !== me.id) fail(403, "forbidden");
    if (!row.answered_by) fail(409, "not_answered");
    await tx.run("INSERT INTO oiksys_work_notices (person, item, turn, at, opened) VALUES ($1, $2, $3, $4, true) ON CONFLICT DO NOTHING", [me.id, "requests:" + id, ANSWER, this.now()]);
    return this.one(tx, me, id);
  }
  /** After the week in which an answer is told, that it was opened says nothing. Also in a company that sends no notices, where nobody else would erase it. */
  prune() { return this.db.run("DELETE FROM oiksys_work_notices WHERE turn=$1 AND at < $2", [ANSWER, this.now() - 7 * 86_400_000]); }
  /** Which of these answers this person has opened. */
  async read(tx, person, rows) {
    const items = rows.filter(row => row.answered_by !== null).map(row => "requests:" + row.id);
    return new Set(items.length ? (await tx.query("SELECT item FROM oiksys_work_notices WHERE person=$1 AND turn=$2 AND item=ANY($3)", [person, ANSWER, items])).map(({ item }) => item.slice("requests:".length)) : []);
  }
  async draft(tx, me, id, { draft_id: seen, title, text, source }) {
    const { row, may } = await this.open(tx, me, id);
    if (!may.drafts) fail(403, "forbidden");
    if (row.answered_by) fail(409, "already_answered");
    // Editing by hand keeps the original version, even if the note changed meanwhile. An explicit null removes it.
    const available = async ref => (await tx.query(`SELECT 1 FROM oiksys_context c JOIN oiksys_context_versions v ON v.context_id=c.id
      WHERE c.client_id=$1 AND c.id=$2 AND v.version=$3`, [row.client_id, ref.id, ref.version])).length > 0;
    const linked = may.words && sourceOf(row), previous = linked && await available(linked) ? linked : null;
    if (source === undefined) source = previous;
    const sameSource = previous?.id === source?.id && previous?.version === source?.version;
    if (row.drafted_by !== me.id || !sameWords(row, { title, text }) || !sameSource) {
      if (row.draft_id !== seen) fail(409, "draft_changed");
      if (!may.draft) fail(403, "forbidden");
      if (source && !sameSource && !await available(source)) fail(404, "source_not_found");
      await this.withinDay(tx, me);
      const draft = randomUUID();
      await tx.run(`UPDATE oiksys_requests SET draft_id=$2, draft_title=$3, draft_text=$4, drafted_by=$5, drafted_at=$6, drafted_connection=$7, drafted_program=$8,
        source_draft=$9, source_id=$10, source_version=$11 WHERE id=$1`,
        [id, draft, title, text, me.id, this.now(), me.agent?.connection_id ?? null, me.agent?.program ?? null, source ? draft : null, source?.id ?? null, source?.version ?? null]);
      await this.log(tx, me, id, "drafted");
    }
    return this.one(tx, me, id);
  }
  async discard(tx, me, id, { draft_id: seen }) {
    const { row, may } = await this.open(tx, me, id);
    if (!may.approves) fail(403, "forbidden");
    if (row.answered_by) fail(409, "already_answered");
    if (row.draft_id !== null) {
      if (row.draft_id !== seen) fail(409, "draft_changed");
      await tx.run(`UPDATE oiksys_requests SET ${NO_DRAFT} WHERE id=$1`, [id]);
      await this.log(tx, me, id, "discarded");
    }
    return this.one(tx, me, id);
  }
  async approve(tx, me, id, { draft_id: seen, known: saw, choice, text_id: textId }) {
    const { row, may, access } = await this.open(tx, me, id);
    // Which text changes is chosen by whoever approves, so they have to be able to write now.
    if (!may.approves || choice === "replaces" && !access.edit) fail(403, "forbidden");
    if (row.answered_by) {
      // The answer to this same approval was lost. Anything else is somebody who came second.
      const same = row.choice === choice || choice === "replaces" && row.choice === "still_right";
      if (row.answered_by !== me.id || !same || row.answered_draft !== seen || choice !== "new" && row.text_id !== textId) fail(409, "already_answered");
      return this.one(tx, me, id);
    }
    if (row.draft_id !== seen) fail(409, "draft_changed");
    // They have half written another answer, perhaps in another page: this one is not kept over it without their saying so.
    if (choice !== "still_right" && await hasUnsent(tx, me.id, "request:" + id)) fail(409, "corrected");
    if (choice === "new" && !access.edit && !writes(await this.readers(tx, row.client_id, [row.drafted_by]), row.drafted_by)) fail(403, "forbidden");
    const texts = await this.context.texts(tx, row.client_id), target = texts.find(one => one.view.id === textId)?.view;
    // «Perdona, la de desayunos», while they were reading it: the same answer is of another question now.
    const now = known(row.client_id, texts, (await this.said(tx, me, id)).last);
    if (now !== saw) fail(409, now.split(".")[0] === saw.split(".")[0] ? "conversation_changed" : "context_changed");
    if (choice !== "new" && !target) fail(404, "not_found");
    // The words that the text has already are not another version of it.
    const done = choice === "replaces" && sameWords(row, target) ? "still_right" : choice, kept = done === "new" ? randomUUID() : textId;
    const version = done === "still_right" ? target.version
      : await this.context.keep(tx, row.drafted_by, row.client_id, kept, { version: target?.version ?? 0, title: row.draft_title, text: row.draft_text }, row.drafted_at);
    await this.context.confirm(tx, me.id, me.owner, row.client_id, kept, { version });
    await tx.run(`UPDATE oiksys_requests SET answered_by=$2, answered_at=$3, choice=$4, answered_draft=draft_id, text_id=$5, text_version=$6, ${NO_DRAFT} WHERE id=$1`,
      [id, me.id, this.now(), done, kept, version]);
    await this.log(tx, me, id, "approved");
    return this.one(tx, me, id);
  }
  /** `state`: "prepared" when it is thrown away, which only takes one that still waits to be sent. */
  async remove(tx, me, id, { state = null } = {}) {
    const { row, may } = await this.open(tx, me, id, true);
    if (!may.delete) fail(403, "forbidden");
    if (state === PREPARED && row.kind !== PREPARED) fail(409, "already_sent");
    await tx.run(`UPDATE oiksys_requests SET question=NULL, deleted_at=$2, ${NO_DRAFT} WHERE id=$1`, [id, this.now()]);
    await this.log(tx, me, id, "deleted");
  }
}

// The turn of an answer among what a person has opened.
const ANSWER = "answer";
const ROUTE = /^\/api\/bff\/v1\/(?:clients\/([^/]+)\/(request-areas|colleagues)|requests(?:\/([^/]+)(?:\/(draft|approve|seen|opened)|\/(messages)\/([^/]+))?)?)$/;
export const requestsRoute = path => ROUTE.test(path);
export const uuid = value => typeof value === "string" && UUID.test(value) ? value.toLowerCase() : invalid();
export const orNull = value => value === null ? null : uuid(value);

// The body of each write, with exactly its fields.
export const READS = {
  ask(body) {
    exactly(body, ["client_id", "area", "question", "about"]);
    if (typeof body.client_id !== "string" || typeof body.area !== "string" || body.area.length > 128 || /\p{Cc}/u.test(body.area)) invalid();
    return { client_id: body.client_id, area: body.area, question: written(body.question, MAX_QUESTION, LINES), about: orNull(body.about) };
  },
  draft(body) {
    const source = body?.source;
    exactly(body, ["draft_id", "title", "text", ...(source === undefined ? [] : ["source"])]);
    if (source !== undefined && source !== null) {
      exactly(source, ["id", "version"]);
      if (!Number.isInteger(source.version) || source.version < 1 || source.version >= 2 ** 31) invalid();
    }
    return { draft_id: orNull(body.draft_id), title: written(body.title, MAX_TITLE, ""), text: written(body.text, MAX_TEXT, LINES),
      source: source && { id: uuid(source.id), version: source.version } };
  },
  discard(body) {
    exactly(body, ["draft_id"]);
    return { draft_id: uuid(body.draft_id) };
  },
  say(body) {
    exactly(body, ["text", "last"]);
    return { text: written(body.text, MAX_MESSAGE, LINES), last: orNull(body.last) };
  },
  unsay(body) {
    exactly(body, []);
    return {};
  },
  seen(body) {
    exactly(body, ["last"]);
    return { last: uuid(body.last) };
  },
  opened(body) {
    exactly(body, []);
    return {};
  },
  // Without a body, it erases it whatever its state is.
  remove(body) {
    if (body === null || Object.keys(body).length === 0) return {};
    exactly(body, ["state"]);
    return body.state === PREPARED ? { state: PREPARED } : invalid();
  },
  approve(body) {
    exactly(body, ["draft_id", "known", "choice", "text_id"]);
    const { known, choice } = body, given = { draft_id: orNull(body.draft_id), known, choice, text_id: orNull(body.text_id) };
    if (typeof known !== "string" || known.length > 64 || !CHOICES.includes(choice) || (choice === "new") !== (given.text_id === null) || choice !== "still_right" && given.draft_id === null) invalid();
    return given;
  },
};

// Where each list goes on, as it was given: when the last one was asked, and its `id`. And the client they are of, if it is only one.
const AFTER = { mine_after: "mine", to_answer_after: "to_answer", client: "client" }, POSITION = /^(\d{1,15})_(.+)$/;
function goesOn(search) {
  const given = [...new URLSearchParams(search)];
  if (new Set(given.map(([name]) => name)).size !== given.length || given.some(([name]) => !Object.hasOwn(AFTER, name))) invalid();
  return Object.fromEntries(given.map(([name, value]) => { if (name === "client") return [name, CLIENT_ID.test(value) ? value : invalid()]; const [, asked, id] = POSITION.exec(value) ?? invalid(); return [AFTER[name], [asked, uuid(id)]]; }));
}

// What each route does with each method.
const DOES = { draft: { PUT: "draft", DELETE: "discard" }, messages: { PUT: "say", DELETE: "unsay" }, seen: { POST: "seen" }, opened: { POST: "opened" }, approve: { POST: "approve" }, request: { GET: "one", PUT: "ask", DELETE: "remove" }, list: { GET: "list" } };

/** As `handleContext`: `authorized(tx)` says who the person is now, inside the transaction that writes. The caller has checked the session, and `Origin` and CSRF in a write. */
export async function handleRequests(store, { path, search, method, body, identity, authorized }) {
  const [, clientId, detail, given, own_, messages, message] = ROUTE.exec(path), step = own_ ?? messages, reading = { id: identity.id, owner: identity.is_owner === true };
  if (identity.is_guest !== false) fail(403, "forbidden");
  const listing = clientId === undefined && given === undefined;
  if (search && !listing) invalid();
  const does = DOES[step ?? (given === undefined ? "list" : "request")], write = Object.hasOwn(does, method) ? does[method] : fail(405, "method_not_allowed");
  const { own, few } = store.turns;
  if (clientId !== undefined) return own(identity.id, () => few(() => detail === "colleagues" ? store.readersOf(identity.id, clientId) : store.areasFor(reading, clientId)));
  if (listing) {
    // Of one client, it reads the whole company for whoever waits there, so it takes its turn. Not inside `list`: that of an agent has the turn of its person already.
    const wanted = goesOn(search), list = () => store.list(reading, wanted);
    return wanted.client ? own(identity.id, () => few(list)) : list();
  }
  const id = uuid(given), answer = request => ({ schema_version: REQUESTS_SCHEMA, request });
  if (method === "GET") return answer(await own(identity.id, () => few(() => store.permissions.snapshot(tx => store.one(tx, reading, id)))));
  const change = { ...READS[write](await body()), ...(messages ? { message: uuid(message) } : {}) };
  return own(identity.id, async () => {
    const ahead = write === "ask" ? await store.aheadOfAsking(reading, change) : ["draft", "discard", "say", "unsay", "seen"].includes(write) ? await store.aheadOfDraft(reading, id) : null;
    return store.db.tx(async tx => {
      await store.permissions.lock(tx);
      const me = await authorized(tx) ?? fail(403, "forbidden"), done = await store[write](tx, { id: identity.id, owner: me.is_owner === true, ahead }, id, change);
      return write === "remove" ? { schema_version: REQUESTS_SCHEMA, deleted: true } : answer(done);
    });
  });
}
