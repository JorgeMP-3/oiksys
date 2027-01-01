// A list of changes that an agent left prepared, in any program that declares them, and that its person decides once
// (oiksys.proposals.v1). The program says what would be done and does it, one part at a time. Here is what was seen, the yes,
// and going on until each part is done or it is known why not.
import { randomUUID } from "node:crypto";
import { programState, requireProgram } from "./agent-programs.mjs";
import { CHANGED, WITHDRAWN } from "./change-of-agent.mjs";
import { answerOf, clientCalled, exact, realDay } from "./app-read-schema.mjs";
import { mayPropose, version } from "./app-reads.mjs";
import { claimed } from "./characters.mjs";
import { agentDoor, connected, ContextError, exactly, fail, invalid, iso, plain } from "./context.mjs";
import T from "./es.mjs";
import { contactsLike, letterNow, repeatOf, WRITE } from "./first-letter.mjs";
import { LETTERS, questionOf, REPLY } from "./mail-reply.mjs";
import { corrected, ownWords, sealed, textOf, titleOf } from "./own-words.mjs";
import { personalOf, wordsOf } from "./personal-change.mjs";
import { keepsMail } from "./permissions.mjs";
import { personCalled, sharingName } from "./person-called.mjs";
import { photosOf } from "./photos.mjs";
import { proposalCards } from "./proposal-card.mjs";
import { byName } from "./requests.mjs";
import { UUID } from "./roles.mjs";
import { keepUnsent, unsentOf } from "./unsent.mjs";

const PREPARE = "/internal/proposals/v1/prepare", MAIL_GONE = "/internal/proposals/v1/mail-gone", OWN = "/api/bff/v1/proposals";
const CARD = "/api/bff/v1/proposal-card", WITHDRAW = "/internal/proposals/v1/withdraw";
const DAY = 86_400_000, WEEK = 7 * DAY;
// How many can wait for the same person, and how many can be prepared in a day: of all their agents, and of each one. A whole morning of work fits, and an
// agent gone mad does not fill Inicio. What a program refuses says something of what is there, so of that there are fewer (`refused`).
const LIMITS = { waiting: 15, day: 80, refused: 20, connectionWaiting: 10, connectionDay: 40, connectionRefused: 10 };
// How many of the contacts that a name could be of are told, to ask which one.
const WHICH = 5, asWhich = found => (found.length ? { contacts: found.slice(0, WHICH).map(({ name, client }) => ({ name, client })), ...(found.length > WHICH ? { more: found.length - WHICH } : {}) } : {});
// How long a part belongs to the request that is asking for it, and how long the answer is waited for.
const LEASE = 30_000, ANSWER = 13_000;
// How often it is looked at whether the company has turned the program on again.
const OFF = 10_000;
// After the yes nothing begins until these have passed: meanwhile its person can take it back, from any page.
const HOLD = 6000;
// Names of people that did not match, from one connection. An agent does not go through the company by guessing.
const GUESSES = 5, GUESSING = 10 * 60_000;
// What a program refuses because its person or the company has something to set up. It says nothing of what there is, so it is not counted.
const SETUP = new Set(["no_key", "no_kinds", "kinds_unreadable", "sending_off"]);
// A program that says no this many times in a row, with every permission in place, is not asked again.
const REFUSALS = 3;
const KINDS = ["person", "label", "pictures", "mentions", "links"], OUTCOMES = ["done", "differs", "unknown", "none"];
const REASON = /^[a-z_]{1,40}$/;
// Why something is not done when the application has changed the words of a line that its person had allowed. Any line: the one of the change, or the one of the letters that it answers.
const REWORDED = "words_changed";
// What its person can correct before the yes: there may be words of theirs over it.
const isWorded = op => Boolean(op && (personalOf(op) || ownWords(op)));
/** Whether its subject or its title is theirs too. An answer has the one of the letter that it answers, and a message has none. */
const isTitled = op => Boolean(op && (personalOf(op)?.subject || ownWords(op)));
const hidden = () => fail(404, "not_found");
const unavailable = () => fail(503, "unavailable");
const isHidden = error => error instanceof ContextError && error.status === 404;
const identity = row => ({ person_id: row.person_id, connection_id: row.connection_id, agents_generation: row.generation });
const text = (value, most) => typeof value === "string" && value.trim() !== "" && value.length <= most;
const list = (value, most, valid) => Array.isArray(value) && value.length <= most && value.every(valid);
const object = (value, most) => value !== null && typeof value === "object" && !Array.isArray(value) && JSON.stringify(value).length <= most;

/** Whether a change that can be for somebody is for the person whose agent prepared it, as its parts keep it: nobody was named (docs/contracts/oiksys-proposals-v1.md, «For oneself»). */
const forYou = parts => parts.some(part => part?.shown && JSON.parse(part.shown).for_you === true);

/** The same thing whatever the order in which it was written: the same copies with the clients the other way round are the same change. */
const unordered = value => (Array.isArray(value) ? value.map(one => JSON.stringify(unordered(one))).sort()
  : value && typeof value === "object" ? Object.keys(value).sort().map(key => [key, unordered(value[key])]).map(one => JSON.stringify(one)) : value);

/**
 * What the agent said, with each client as its identifier, or a refusal. `clients`: the ones that this person reaches now, each with its
 * `project` and with `does`, whether they may do this change there. It writes in `named` each client that is named. One that does not
 * exist, one that this person does not have and a name of two are the same answer. In `asked` it leaves each person that is named, with
 * the clients named beside them and `set`, to write their identifier once they are looked for, or null: it is nobody that can be.
 * `self`, where it is for whoever asks if nobody is named, leaves it as if it had not been said.
 * `own`: the title and the text are the ones of its person, and are read as everything that somebody writes.
 */
function resolve(fields, given, clients, named, asked, { at = "", own = null } = {}) {
  if (!given || typeof given !== "object" || Array.isArray(given)) fail(400, "invalid_request", { field: at || "input" });
  const wrong = name => fail(400, "invalid_request", { field: at + name });
  for (const name of Object.keys(given)) if (!Object.hasOwn(fields, name)) wrong(name);
  const out = {}, beside = [], people = [];
  for (const [name, spec] of Object.entries(fields)) {
    const value = given[name];
    if (value === undefined || value === null && spec.optional) { if (!spec.optional) wrong(name); continue; }
    const reach = client => {
      if (!client) hidden();
      // They see this client, so what they lack there can be said.
      if (spec.action !== "leer" && !client.does) fail(409, "refused", { reason: "no_permission", client: client.name });
      named.set(client.id, client);
      beside.push(client);
      return client;
    };
    if (own && name === "title") out[name] = titleOf(own.title, value, name);
    else if (own && name === "text") { const said = textOf(own.text, value); if (said !== null) out[name] = said; }
    else if (spec.type === "string") { try { out[name] = plain(value, spec.maxLength, "") || wrong(name); } catch { wrong(name); } }
    else if (spec.type === "date") out[name] = realDay(value) ? value : wrong(name);
    else if (spec.type === "client") {
      if (!text(value, 200) || /[\p{Cc}\p{Cf}]/u.test(value)) wrong(name);
      out[name] = reach(clientCalled(clients, value, { part: true })).id;
    } else if (spec.type === "project-item") {
      const [project, item, ...rest] = typeof value === "string" ? value.split(".") : [];
      if (rest.length || !UUID.test(project) || !UUID.test(item)) wrong(name);
      const those = clients.filter(one => one.project === project);
      reach(those.length === 1 ? those[0] : null);
      out[name] = value;
    } else if (spec.type === "person") {
      if (!text(value, 200)) wrong(name);
      people.push({ name: value, clients: beside, set: id => { out[name] = id; }, self: spec.optional ? () => { delete out[name]; } : null });
    } else {
      if (!Array.isArray(value) || !value.length || value.length > spec.maxItems) wrong(name);
      out[name] = value.map((one, n) => resolve(spec.fields, one, clients, named, asked, { at: `${at}${name}.${n}.` }));
    }
  }
  asked.push(...people);
  return out;
}

/** What the program would do, exactly as the contract says, or nothing at all. */
function preparedOf(body, op, named, people) {
  const who = one => exact(one, ["name", "person"]) && text(one.name, 200) && (one.person === null || typeof one.person === "string" && UUID.test(one.person));
  const more = one => ["notes", "was"].filter(key => Object.hasOwn(one ?? {}, key));
  // `was`: the day that it has now, when the day is what changes. Null, when it has none.
  const item = one => exact(one, ["title", "who", "due", "labels", "seal", ...more(one)]) && (!Object.hasOwn(one, "was") || one.due !== null && (one.was === null || realDay(one.was))) && list(one.notes ?? [], 3, note => text(note, 1200)) && text(one.title, 600) && list(one.who, 20, who)
    && (one.due === null || realDay(one.due)) && list(one.labels, 50, label => text(label, 300)) && object(one.seal, 4096);
  const left = (one, items) => one !== null && typeof one === "object" && KINDS.includes(one.kind) && Object.entries(one).every(([key, value]) =>
    key === "kind" || key === "name" && text(value, 300) || key === "count" && Number.isInteger(value) && value > 0 || key === "item" && Number.isInteger(value) && value >= 0 && value < items);
  if (!exact(body, ["operation", "subject", "parts"]) || body.operation !== op.id || !text(body.subject, 600)
    || !list(body.parts, op.maxItems, part => exact(part, ["client", "do", "items", "text", "without", ...(people.length ? ["people"] : [])]) && exact(part.client, ["id"])
      && (!people.length || list(part.people, 20, id => people.some(one => one.id === id && one.client === part.client.id)))
      && named.get(part.client.id)?.does && object(part.do, 8192) && list(part.items, 1000, item) && part.items.length
      && (part.text === null || typeof part.text === "string" && part.text.length <= 65536) && list(part.without, 200, one => left(one, part.items.length)))
    || !body.parts.length || ownWords(op) && !sealed(body)) unavailable();
  if (body.parts.reduce((all, part) => all + part.items.length, 0) > op.maxItems) fail(409, "refused", { reason: "too_many" });
  return body;
}

/** Whom the program can give it to in each client where it refused somebody, or null when it does not say it: one of before does not. */
const ableOf = (body, named) => (list(body?.able, 40, one => exact(one, ["client", "people"]) && exact(one.client, ["id"]) && named.has(one.client.id)
  && list(one.people, 500, id => typeof id === "string" && UUID.test(id))) && body.able.length ? body.able : null);

/** What became of each thing of a part, in its order, or null if the answer is not one. An empty list is that nothing was begun. */
const outcomeOf = (body, things) => (!Array.isArray(body?.items) ? null : !body.items.length ? Array(things).fill("none")
  : body.items.length === things && body.items.every(one => OUTCOMES.includes(one)) ? body.items : null);
const madeOf = outcome => outcome.filter(one => one === "done" || one === "differs").length;

export class Proposals {
  #preparing = new Set();
  #calls = new Map();
  #working = new Map();
  #timer = null;
  #closed = false;
  // When each mailbox was disconnected, by its person and its address: what was being prepared from it then is not kept.
  #gone = new Map();

  /** `reads`: who may ask and how a program is called (app-reads.mjs). `hold`: how long after a yes it begins. `requests`: the RequestStore, that says who else sees a client. */
  constructor(reads, { hold = HOLD, requests = null } = {}) {
    this.reads = reads; this.hold = hold; this.context = reads.context; this.requests = requests;
    const { db, now, permissions } = this.context;
    Object.assign(this, { db, now, permissions });
    reads.rewording = (tx, person, active) => this.#reword(tx, person, active);
  }

  async connection(given) {
    this.reads.check({ given });
    const { cuts, client } = this.reads.agents, active = await cuts.read(() => client.of(given.person_id));
    return { one: this.#writer(active, given) ?? hidden(), active };
  }
  #writer = (active, given) => active.find(one => one.id === given.connection_id && one.ended_at === null
    && one.agents_generation === given.agents_generation && one.areas.mcp === "write");

  // ---- Who may, and where

  /** Whether this agent may still prepare this change for its person. With `grant`, only by the consent that it was prepared with. `reads`: it names a
   * letter that somebody wrote to them, so it needs the one to read them too. With `lines`, a consent that is there and was given to other words than the
   * ones of now is not a no: that line is left in it, and whoever asks does nothing with the change but say so. */
  async allowed(tx, given, op, grant, reads = op?.id === REPLY || Boolean(grant?.mail_read_grant), lines = null) {
    const who = await this.reads.holder(tx, given);
    const consent = async (line, by) => {
      const [found] = await tx.query(`SELECT id, stamp FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND generation=$3
        AND operation=$4`, [given.person_id, given.connection_id, given.agents_generation, line?.id ?? ""]);
      if (!found || by !== undefined && String(by) !== String(found.id) || found.stamp !== line.stamp && !(lines && by !== undefined)) hidden();
      if (found.stamp !== line.stamp) lines.push(line.purpose);
      return found.id;
    };
    const grant_id = await consent(op, grant?.grant_id);
    if (!who?.role || !mayPropose(who, op, { areas: { mcp: "write" } }) || op.por_cliente !== false && !who.permisos.clientes?.leer || !who.permisos[op.dueno]?.leer) hidden();
    const mail_read_grant = reads ? await consent(this.reads.reads.get(LETTERS), grant ? grant.mail_read_grant : undefined) : null;
    this.reads.check({ given });
    return { grant_id, mail_read_grant };
  }
  /** Every client that this person reaches in the program now. `does`: whether they may do this change there. */
  async clients(tx, person, op) {
    if (op.por_cliente === false) return [];
    const of = (app, action, projects) => this.permissions.clients(person, app, action, tx, projects);
    const listed = new Set((await of("clientes", "leer")).clientes), reads = await of(op.dueno, "leer", op.leaves), does = new Set((await of(op.dueno, op.permission)).clientes);
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id", [reads.clientes.filter(id => listed.has(id))]);
    return rows.map(row => ({ ...row, project: reads.proyectos?.[row.id] ?? null, does: does.has(row.id) }));
  }
  /** The clients of a list as they are now, by identifier, only if each one is still as it was when it was prepared. With `reading`, also where they may only read. */
  async still(tx, person, op, named, reading = false, cache = null) {
    // The card index checks several proposals of one operation in the same permissions snapshot.
    const key = person + ":" + op.id, now = cache?.get(key) ?? new Map((await this.clients(tx, person, op)).map(one => [one.id, one]));
    cache?.set(key, now);
    return new Map(named.flatMap(({ id, project, does }) => (now.has(id) && now.get(id).project === project && (reading || now.get(id).does || !does) ? [[id, now.get(id)]] : [])));
  }

  /** Everybody who can be named: who is of the company now, each with the name that is seen here. Whoever is only prepared is not yet, and does not make the name of another one doubtful. */
  #everybody = tx => tx.query(`SELECT u.id, COALESCE(NULLIF(i.name, ''), p.name) AS name FROM oiksys_users u
    LEFT JOIN identities i ON i.user_id=u.id LEFT JOIN identities p ON p.user_id=u.plane_user_id
    WHERE u.status='active' AND NOT EXISTS (SELECT 1 FROM invitations v WHERE v.user_id=u.id AND v.state='prepared')`);
  /** Whether somebody of the team reaches this client in the program now, with the same project. It looks at everything each time, so that how long it takes does not say where it ended. */
  async #reaches(tx, person, op, { id, project }) {
    const who = await this.permissions.person(person, tx), sees = await this.permissions.check(person, "clientes", "leer", id, tx);
    const { clientes, proyectos } = await this.permissions.clients(person, op.dueno, "leer", tx, op.leaves);
    return who?.member_type === "team" && sees.permitido && clientes.includes(id) && (!op.leaves || proyectos?.[id] === project);
  }
  /** Whom this person can name instead, in each client where the program refused somebody (`able`: whom it can give it to there). **Only colleagues who see that client, as for any
   * question of their agent** (`colleagues`, requests.mjs). Count everyone eligible, but suggest only names that this same change would find.
   * It is asked after the refusal, and only for whoever still may do this there. Without an answer it is not known, and that is not nobody. `known`: this agent may read what is known of a client. */
  async #instead(call, able, named, known) {
    const { given: { person_id: person }, op } = call;
    if (!able || !known || !this.requests) return {};
    const answer = await this.requests.turns.few(() => this.permissions.snapshot(async tx => {
      await this.reads.current(tx, call);
      const all = await this.#everybody(tx), names = new Map(all.map(({ id, name }) => [id, name])), instead = [];
      for (const { client: { id: client }, people } of able) {
        const theirs = [], unnamed = [], others = await this.requests.colleagues(tx, person, client);
        // They see the client and not what is known of it: whoever does is not told to them.
        if (!others) return {};
        for (const one of others) {
          if (!people.includes(one.id) || !await this.#reaches(tx, one.id, op, named.get(client))) continue;
          const name = names.get(one.id);
          if (name && personCalled(all, name)?.id === one.id) theirs.push({ ...one, name });
          else unnamed.push(name);
        }
        const choices = byName(theirs), same_name = sharingName(unnamed);
        choices.more += unnamed.length;
        instead.push({ client: named.get(client).name, ...choices, ...(same_name ? { same_name } : {}) });
      }
      return { instead };
    }));
    // A name that matched nobody can return normally from the application, without its refusal check.
    const { areas } = await this.reads.active(call);
    if (areas.mcp !== "write") hidden();
    return areas.context !== "none" ? answer : {};
  }
  /** The people that an agent named, `[{ id, name, client }]`, and in `nobody` how many of the names are of nobody that can be: those go as null. */
  async #found(tx, person, op, asked) {
    const all = await this.#everybody(tx), people = [], nobody = new Set();
    for (const { name, clients, set, self } of asked) {
      const one = personCalled(all, name), reached = [];
      // For a name of nobody the same is looked at, of whoever asks.
      for (const client of clients) reached.push(await this.#reaches(tx, one?.id ?? person, op, client));
      // Their own name says the same as none, and it is no guess.
      if (self && one?.id === person) { self(); continue; }
      const right = one && one.id !== person && clients.length > 0 && reached.every(Boolean);
      set(right ? one.id : null);
      if (!right) { nobody.add(name); continue; }
      for (const client of clients) if (!people.some(other => other.id === one.id && other.client === client.id)) people.push({ id: one.id, name: one.name, client: client.id });
    }
    return { people, nobody: nobody.size };
  }
  /** Whether each one is still who was seen, and still reaches that client. A new name, or somebody else who looks the same, is not what was read. */
  async #same(tx, op, people, clients) {
    const all = people.length ? await this.#everybody(tx) : [];
    for (const { id, name, client } of people) {
      const one = personCalled(all, name);
      if (one?.id !== id || one.name !== name) return false;
      // Who is written to is of the team, and of no client.
      if (client === null ? !await this.#ofTeam(tx, id) : !clients.has(client) || !await this.#reaches(tx, id, op, clients.get(client))) return false;
    }
    return true;
  }
  #ofTeam = async (tx, person) => (await this.permissions.person(person, tx))?.member_type === "team";
  /** Who is written to, or null: a name of nobody, of two or of a guest. And how whoever writes is called, only if nobody else could be read there. */
  async #between(tx, person, name) {
    const all = await this.#everybody(tx), mine = all.find(({ id }) => id === person)?.name, one = personCalled(all, name);
    if (!mine || personCalled(all, mine)?.id !== person) fail(409, "refused", { reason: "sender_name" });
    // For a name of nobody the same is looked at, of whoever asks.
    const right = await this.#ofTeam(tx, one?.id ?? person) && one;
    return { from: mine, to: right ? { id: one.id, name: one.name, client: null } : null };
  }
  /** Whether the name that a message says that it is from is still theirs, and of nobody else. */
  async #signs(tx, person, seals) {
    const { from } = JSON.parse(seals ?? "[]")[0] ?? {}, one = typeof from === "string" ? personCalled(await this.#everybody(tx), from) : null;
    return one?.id === person && one.name === from;
  }

  /** With which name a letter of this person goes out. Without one that can be shown whole, it goes with the address alone. */
  async #nameOf(tx, person) {
    const [row] = await tx.query("SELECT name FROM identities WHERE user_id=$1", [person]);
    return claimed(row?.name) || null;
  }

  // ---- Preparing

  async record(tx, row, event, part = null, reason = null) {
    await tx.run(`INSERT INTO oiksys_proposal_log (proposal_id, part_id, person_id, connection_id, program, operation, client_id, things, event, reason, at, receiver_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [row.id, part?.id ?? null, row.person_id, row.connection_id, row.program, row.operation,
      part?.client_id ?? null, part ? part.outcome ? madeOf(JSON.parse(part.outcome)) : 0 : row.things ?? 0, event, reason, this.now(), part?.people ? JSON.parse(part.people)[0]?.id ?? null : forYou([part]) ? row.person_id : null]);
  }
  async #forget(tx, ids) {
    await tx.run("UPDATE oiksys_proposals SET subject=NULL WHERE id = ANY($1)", [ids]);
    await tx.run("UPDATE oiksys_proposal_parts SET body=NULL, shown=NULL, seals=NULL, people=NULL WHERE proposal_id = ANY($1)", [ids]);
  }
  /**
   * The mailbox `address` of this person is not connected any more (oiksys-mail-v1.md, «Google»): of what was prepared from it until `at` nothing is kept, whether it waits, it is over or its yes has not begun.
   * Gives how many are leaving right now: they end first, and whoever asked asks again. The log stays, that has no word of them.
   * `by`: the application that asks. What another one prepared is not of its mailboxes, also with the same address.
   * `told`: false if it was not that person who disconnected it. Then what was waiting for them says in Inicio that it was deleted, until they read it, without a word of what it had.
   */
  async mailGone({ person_id: person, address, at, told = true }, by) {
    const own = [REPLY, WRITE].filter(id => this.reads.actions.get(id)?.dueno === by);
    this.#gone.set([by, person, address].join(" "), this.now());
    return this.db.tx(async tx => {
      await this.permissions.lock(tx);
      const rows = (await tx.query(`SELECT l.*, p.id AS part, p.shown FROM oiksys_proposals l JOIN oiksys_proposal_parts p ON p.proposal_id=l.id
        WHERE l.person_id=$1 AND l.operation = ANY($2) AND l.made<=$3 AND p.shown IS NOT NULL ORDER BY l.made FOR UPDATE OF l`, [person, own, at])).filter(row => { const { reply, letter } = JSON.parse(row.shown); return (reply ?? letter)?.from === address; });
      const over = [], waited = [];
      for (const row of rows) {
        // As when a yes is taken back: a part belongs to whoever takes it first.
        if (row.result === "approved" && !(await tx.query("UPDATE oiksys_proposal_parts SET next=NULL WHERE id=$1 AND state='waiting' AND tries=0 RETURNING 1", [row.part])).length) continue;
        over.push(row.id);
        if (!["prepared", "approved"].includes(row.result)) continue;
        if (!told) waited.push(row);
        await tx.run("UPDATE oiksys_proposals SET result='expired' WHERE id=$1", [row.id]);
        await this.record(tx, row, "expired");
      }
      if (over.length) await this.#forget(tx, over);
      for (const { id, operation } of waited) {
        const now = this.now(), { subject, text } = T.erasedLetter, nobody = "—", mail = { from: nobody, to: nobody, check: "unknown", ready: false };
        // In the shape of a letter, so that the version before this one shows it too.
        const shown = { items: [{ title: subject, due: null, labels: [], who: [], people: [] }], text, without: [], ...(operation === WRITE ? { letter: { from: nobody, to: nobody, contact: null, wrote: { name: null, check: "unknown", received_at: iso(now) }, ready: false } } : { reply: { ...mail, received_at: iso(now), answered: null, answered_at: null } }) };
        await tx.run("UPDATE oiksys_proposals SET result='ended', subject=$2, decided=COALESCE(decided, $3), ended=$3 WHERE id=$1", [id, subject, now]);
        await tx.run("UPDATE oiksys_proposal_parts SET state='stopped', outcome='[\"none\"]', reason='mailbox_gone', next=NULL, shown=$2 WHERE proposal_id=$1", [id, JSON.stringify(shown)]);
      }
      return { left: rows.length - over.length };
    });
  }
  /** What nobody can decide any more, and the words of what ended a week ago. */
  async clean(tx, person = null) {
    const now = this.now(), over = await tx.query(`UPDATE oiksys_proposals p SET result='expired' WHERE result='prepared' AND ($1::text IS NULL OR person_id=$1)
        AND (made<=$2 OR NOT EXISTS (SELECT 1 FROM oiksys_users u WHERE u.id=p.person_id AND u.agents_generation=p.generation)
          OR p.mail_read_grant IS NOT NULL AND NOT EXISTS (SELECT 1 FROM oiksys_app_read_grants g WHERE g.id=p.mail_read_grant)
          OR NOT EXISTS (SELECT 1 FROM oiksys_app_read_grants g WHERE g.id=p.grant_id)) RETURNING *`, [person, now - DAY]);
    for (const row of over) await this.record(tx, row, "expired");
    // And who one that its agent took back was for, once its day is over (`#leave`).
    const old = await tx.query(`SELECT id FROM oiksys_proposals l WHERE result='ended' AND subject IS NOT NULL AND ended<=$1
      OR result='expired' AND ended IS NOT NULL AND made<=$2 AND EXISTS (SELECT 1 FROM oiksys_proposal_parts p WHERE p.proposal_id=l.id AND p.shown IS NOT NULL)`, [now - WEEK, now - DAY]);
    if (over.length || old.length) await this.#forget(tx, [...over, ...old].map(row => row.id));
  }
  prune() {
    return this.db.tx(async tx => {
      await this.clean(tx);
      await tx.run("DELETE FROM oiksys_handover_attempts WHERE at<=$1", [this.now() - GUESSING]);
    });
  }
  /** Each name that is of nobody is a guess, and it is written down before that is answered. Nothing of the name is kept. With too many, no name is looked for. */
  async #guess(tx, given, names = 0) {
    const who = [given.person_id, given.connection_id];
    const [{ n }] = await tx.query("SELECT count(*)::int AS n FROM oiksys_handover_attempts WHERE person_id=$1 AND connection_id=$2 AND at>$3", [...who, this.now() - GUESSING]);
    if (n >= GUESSES) fail(429, "too_many_names");
    for (let left = names; left > 0; left--) await tx.run("INSERT INTO oiksys_handover_attempts (id, person_id, connection_id, at) VALUES ($1,$2,$3,$4)", [randomUUID(), ...who, this.now()]);
  }

  /** Of the lists of this person that wait for a yes, the ones that they can see now. */
  async waiting(tx, person, active) {
    const rows = await tx.query("SELECT * FROM oiksys_proposals WHERE person_id=$1 AND result='prepared' ORDER BY made", [person]), seen = [];
    for (const row of rows) if (await this.#open(tx, active, row)) seen.push(row);
    return seen;
  }
  /** The connection of each list of today and, in `refused`, of each one that a program did not prepare. Discarding does not give one back. */
  async today(tx, person) {
    const since = this.now() - 26 * 3_600_000, day = this.context.day(this.now()), ofToday = rows => rows.filter(row => this.context.day(row.at) === day);
    // Each time that one was prepared is once in the log, in its day. The row of one that was changed only says the last.
    return { made: ofToday(await tx.query("SELECT connection_id, at FROM oiksys_proposal_log WHERE person_id=$1 AND event='prepared' AND part_id IS NULL AND at>$2", [person, since])),
      refused: ofToday(await tx.query("SELECT connection_id, at FROM oiksys_proposal_log WHERE person_id=$1 AND event='not_prepared' AND at>$2", [person, since])) };
  }
  async withinLimit(tx, given, active, digest) {
    const [same] = await tx.query("SELECT result FROM oiksys_proposals WHERE person_id=$1 AND digest=$2 AND result IN ('prepared','approved')", [given.person_id, digest]);
    if (same) fail(409, "already_proposed");
    await this.#room(tx, given, active);
  }
  /** Whether one more list fits, and if not which limit it is: all of it is of the person who asks. Deciding what waits does not help with the ones of the day,
   *  so those are said first. An agent does not read by asking: each refusal of a program says something, and they have a limit of their own. */
  async #room(tx, { person_id: person, connection_id: connection, replaces }, active) {
    const mine = row => row.connection_id === connection, full = (rows, all, own) => rows.length >= all || rows.filter(mine).length >= own, { made, refused } = await this.today(tx, person);
    if (full(made, LIMITS.day, LIMITS.connectionDay) || full(refused, LIMITS.refused, LIMITS.connectionRefused)) fail(429, "proposal_limit", { reason: "day" });
    // One that takes the place of another is not one more that waits.
    if (replaces !== undefined) return;
    // The ones that their person cannot see any more do not count. To know it each one is looked at, and that takes time: only when it could be full.
    if (!full(await tx.query("SELECT connection_id FROM oiksys_proposals WHERE person_id=$1 AND result='prepared'", [person]), LIMITS.waiting, LIMITS.connectionWaiting)) return;
    const waits = await this.waiting(tx, person, active);
    if (waits.filter(mine).length >= LIMITS.connectionWaiting) fail(429, "proposal_limit", { reason: "waiting_agent", waiting: waits.filter(mine).length });
    if (waits.length >= LIMITS.waiting) fail(429, "proposal_limit", { reason: "waiting", waiting: waits.length });
  }

  /**
   * The change `id`, that this same connection prepared and that still waits for its person, so that their agent changes it or takes it back. One of somebody else or of another connection is not there.
   * After a yes it is of its person, also while they can take it back and while their provider asks them something: nothing is touched, and `became` says what there was, if this agent may still know it.
   */
  async #waitsFor(tx, given, id) {
    const [row] = await tx.query("SELECT * FROM oiksys_proposals WHERE id=$1 AND person_id=$2 AND connection_id=$3 FOR UPDATE", [id, given.person_id, given.connection_id]), gone = () => fail(404, "not_found", { reason: "no_change" });
    if (!row) gone();
    const asks = await tx.query("SELECT 1 FROM oiksys_proposal_parts WHERE proposal_id=$1 AND shown::jsonb ? 'question'", [id]);
    if (row.result === "prepared" && !asks.length && this.now() - row.made < DAY) return row;
    await this.allowed(tx, given, this.reads.actions.get(row.operation) ?? gone(), row).catch(error => { if (isHidden(error)) gone(); throw error; });
    if (row.result === "prepared" && asks.length) fail(409, "decided", { became: "asked" });
    const [last] = await tx.query(`SELECT event FROM oiksys_proposal_log WHERE proposal_id=$1 AND part_id IS NULL AND (event IN ('approved','undone','discarded') OR event='expired' AND reason=$2) ORDER BY id DESC LIMIT 1`, [id, WITHDRAWN]);
    return fail(409, "decided", { became: { approved: "yes", discarded: "no", expired: "withdrawn" }[last?.event] ?? "over" });
  }
  /** The agent takes back what it prepared. **It never says yes, and it is not the no of its person:** the record tells them apart. */
  async withdraw(given) {
    if (typeof given.change !== "string" || !UUID.test(given.change)) fail(400, "invalid_request", { field: "change" });
    await this.connection(given);
    return this.db.tx(async tx => {
      await this.permissions.lock(tx);
      // As to prepare it: the person may have lost it while the connection was there.
      const who = await this.reads.holder(tx, given);
      if (!who?.role || who.permisos.mcp?.editar !== "*") hidden();
      const row = await this.#waitsFor(tx, given, given.change), mine = await unsentOf(tx, row.person_id, "change:" + row.id);
      await tx.run("UPDATE oiksys_proposals SET result='expired' WHERE id=$1", [row.id]);
      if (isWorded(this.reads.actions.get(row.operation))) await this.#leave(tx, row, mine); else await this.#forget(tx, [row.id]);
      await this.record(tx, row, "expired", null, WITHDRAWN);
      return { result: "withdrawn", operation: row.operation };
    });
  }
  /**
   * Its agent took it back. The words of its person over it, `{ text, subject }`, stay in Inicio, over, until they have read that. Without any, only who it was for stays, seen by nobody, until the day that
   * it had is over: what they were writing at that moment arrives after this, and goes there (`late`). No agent hears of either (agent-home.mjs).
   * What they left blank is blank: the words of the agent never come back as theirs. `known`, a stamp of its title, tells theirs from it.
   */
  async #leave(tx, row, words) {
    const [part] = await tx.query("SELECT id, things, shown FROM oiksys_proposal_parts WHERE proposal_id=$1", [row.id]), op = this.reads.actions.get(row.operation), titled = isTitled(op), { about, ...was } = JSON.parse(part.shown);
    const { subject, known } = about ?? { subject: titled ? null : row.subject, known: version([row.subject]) }, put = one => (typeof one === "string" && one.trim() ? one : null);
    const text = put(words?.text), title = titled ? put(words?.subject) : null, some = text !== null || title !== null && version([title]) !== known, blank = T.leftBlank, tasks = ownWords(op);
    const shown = { ...was, text: some ? text ?? (tasks ? "" : blank.text) : "", waited: true, about: { subject, known } }, name = !some ? null : titled ? title ?? (tasks ? blank.title : blank.subject) : subject;
    if (tasks) shown.items = [{ ...shown.items[0], title: name ?? "" }];
    await tx.run("UPDATE oiksys_proposal_parts SET state='stopped', outcome=$2, reason=$3, next=NULL, body=NULL, seals=NULL, people=NULL, shown=$4 WHERE id=$1", [part.id, JSON.stringify(Array(part.things).fill("none")), WITHDRAWN, JSON.stringify(shown)]);
    await tx.run("UPDATE oiksys_proposals SET result=$2, subject=$3, decided=COALESCE(decided, $4), ended=COALESCE(ended, $4) WHERE id=$1", [row.id, some ? "ended" : "expired", name, this.now()]);
  }
  /** Words of its person that arrive when it does not wait any more. True if its agent had taken it back and they have not read that yet: then they are in Inicio. The caller holds the row. */
  async late(tx, row, words) {
    if (!(await tx.query("SELECT 1 FROM oiksys_proposal_parts WHERE proposal_id=$1 AND reason=$2 AND shown IS NOT NULL", [row.id, WITHDRAWN])).length) return false;
    await this.#leave(tx, row, words);
    return true;
  }

  /** What an agent is told of who could be meant is written down where everything that it is given of a client is. */
  async #named(tx, given, found) {
    for (const [client, all] of Map.groupBy(found.slice(0, WHICH), one => one.client_id)) await this.context.record(tx, given.person_id, given, client, all.map(({ id, version: which }) => ({ id, version: which })));
  }

  async prepare(given) {
    const op = this.reads.actions.get(given.operation), person = given.person_id, personal = personalOf(op);
    if (!op) hidden();
    if (Object.hasOwn(given, "replaces") && !(typeof given.replaces === "string" && UUID.test(given.replaces))) fail(400, "invalid_request", { field: "replaces" });
    if (this.#preparing.has(person)) fail(429, "proposal_limit", { reason: "one_at_a_time" });
    this.#preparing.add(person);
    const began = this.now();
    try {
      const { active, one: writer } = await this.connection(given), named = new Map(), asked = [], id = randomUUID(), whom = () => this.#instead(call, able, named, known);
      let input, digest, grant, programVersion, people = [], nobody = 0, between = null, who = null, able = null;
      await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        const reads = op.id === REPLY || op.id === WRITE && Boolean(given.input?.ref), letters = reads && this.reads.reads.get(LETTERS);
        grant = await this.allowed(tx, given, op, undefined, reads).catch(async error => {
          // Its own list already names the line that this agent lacks, so whoever reads the refusal is told that one too, and not that a name may be wrong.
          const line = isHidden(error) && await this.reads.lacking(tx, given, writer, letters ? [op, letters] : [op]);
          throw line ? new ContextError(404, "not_found", { reason: "not_allowed", ...line }) : error;
        });
        input = personal ? personal.input(given.input) : resolve(op.input, given.input, await this.clients(tx, person, op), named, asked, { own: ownWords(op) });
        programVersion = await requireProgram(tx, op.dueno);
        // It is one that this person sees, so saying what it lacks tells them nothing new.
        for (const one of named.values()) if (op.leaves && !one.project) fail(409, "refused", { reason: "no_project", client: one.name });
        await this.clean(tx, person);
        // Words that its person may have over the one of before have to fit over this one, and whether there are any is not said.
        const before = given.replaces && await this.#waitsFor(tx, given, given.replaces);
        if (before && [isWorded, isTitled].some(has => has(this.reads.actions.get(before.operation)) && !has(op))) fail(409, "refused", { reason: "other_kind" });
        if (personal?.finds) {
          await this.#room(tx, given, active);
          if (!input.ref) await this.#guess(tx, given);
          who = input.ref ? {} : await personal.finds(tx, this.permissions, person, input);
          return;
        }
        if (personal?.names) {
          await this.#room(tx, given, active);
          await this.#guess(tx, given);
          between = await this.#between(tx, person, personal.names(input));
          people = between.to ? [between.to] : [];
          return;
        }
        if (asked.length) {
          await this.#room(tx, given, active);
          await this.#guess(tx, given);
          ({ people, nobody } = await this.#found(tx, person, op, asked));
          // A name of nobody is said last: the program looks first at everything else, that is answered the same for any name.
          if (nobody) return;
        }
        digest = version([op.id, unordered(input)]);
        await this.withinLimit(tx, given, active, digest);
      });
      // Who a contact is goes with «Lo que sabemos»: an agent without it is told that there are two, and of one whose name is only like that, nothing.
      const known = writer.areas.context !== "none";
      if (who?.why) {
        const reason = who.why === "perhaps" && !known ? "no_contact" : who.why, found = known && who.found || [];
        // Written down before it is answered. A name of nobody is a guess, and the answer that there are two says something of what there is.
        await this.db.tx(async tx => {
          await this.permissions.lock(tx);
          if (reason === "no_contact") await this.#guess(tx, given, 1);
          else await this.record(tx, { ...given, id, program: given.program, operation: op.id }, "not_prepared", null, reason);
          await this.#named(tx, given, found);
        });
        fail(409, "refused", { reason, ...asWhich(found) });
      }
      const kept = [...named.values()].map(({ id, project, does }) => ({ id, project, does })).sort((a, b) => a.id.localeCompare(b.id));
      // For a name of nobody the same is looked at too, of whoever asks: the time of the answer does not tell it from a colleague.
      const looked = between && !between.to ? [{ id: person, name: between.from, client: null }] : people;
      const call = { given, op, programVersion, asks: personal?.asks(input, who ?? between), access: async tx => {
        await this.allowed(tx, given, op, grant);
        if (who?.contact && (await letterNow(tx, this.permissions, person, { to: who.contact.email, contact: who.contact })).why) hidden();
        const now = await this.still(tx, person, op, kept);
        return now.size === kept.length && await this.#same(tx, op, looked, now) ? kept.map(({ id, project }) => ({ id, project })) : hidden();
      } };
      const clients = kept.map(({ id, project }) => ({ id, project }));
      const answer = await this.reads.ask(call, clients, op.gateway + op.prepare, { input }, async response => {
        if (response.status === 403) { await response.body?.cancel(); hidden(); }
        const body = await answerOf(response, [404, 409, 422]).catch(error => { if (error instanceof ContextError) throw error; return unavailable(); });
        const reason = body?.error?.code;
        if (reason === "cannot_receive") able = ableOf(body, named);
        if (nobody && (response.status === 200 || response.status === 409 && reason === "cannot_receive")) return null;
        // One answer for a name of nobody, of two, and of who has not linked theirs, and each one counts: nobody learns who works here by asking.
        if (between && (response.status === 200 ? !between.to : response.status === 409 && reason === "not_linked")) return null;
        if (response.status === 200) return personal ? personal.prepared(body, input, op, who ?? between) : preparedOf(body, op, named, people);
        if (response.status === 404) hidden();
        return fail(409, "refused", { reason: REASON.test(reason) ? reason : "refused" });
      }).catch(async error => {
        // It is written down before it is answered, without any word of it.
        if (error instanceof ContextError && error.code === "refused" && !SETUP.has(error.extra.reason))
          await this.db.tx(tx => this.record(tx, { ...given, id, program: given.program, operation: op.id }, "not_prepared", null, error.extra.reason));
        if (error instanceof ContextError && error.code === "refused" && able) fail(409, "refused", { ...error.extra, ...await whom() });
        throw error;
      });
      if (!answer) {
        // «Escríbele a Inés» may be a contact of a client. It is the same whether that name is of somebody here or not, so nothing is learnt of the company.
        const found = await this.db.tx(async tx => {
          await this.permissions.lock(tx);
          await this.#guess(tx, given, between ? 1 : nobody);
          const all = between && known ? await contactsLike(tx, this.permissions, person, personal.names(input)) : [];
          await this.#named(tx, given, all);
          return all;
        });
        if (between) fail(409, "refused", { reason: "not_linked", ...asWhich(found) });
        // Everything else has been looked at and is right, the client too: only the name of a person is of nobody, and why is not said. Whom they can name is the same for any name.
        fail(404, "not_found", { reason: "no_person", ...await whom() });
      }
      if (personal) digest = personal.digest(op, answer.parts[0], input);
      const mailbox = (answer.parts[0].reply ?? answer.parts[0].letter)?.from;
      const { one, active: current } = await this.connection(given);
      return await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        await this.reads.current(tx, call);
        await this.withinLimit(tx, given, current, digest);
        if (mailbox && this.#gone.get([op.dueno, person, mailbox].join(" ")) >= began) hidden();
        // A part needs its own client, and the ones where nothing is done and something is read: without them there is nothing to compare with.
        const does = new Set(answer.parts.map(part => part.client.id)), needs = client => JSON.stringify(kept.filter(one => one.id === client || !does.has(one.id)));
        const things = answer.parts.reduce((all, part) => all + part.items.length, 0), own = !people.length && Object.values(op.input).some(({ type, optional }) => type === "person" && optional);
        // **The one that takes its place is the same one, with everything of it new.** So a yes to what was there before is not good (`seen`), the page shows what there is now, and the words of its person stay over it.
        const old = given.replaces && await this.#waitsFor(tx, given, given.replaces);
        if (old) await tx.run("DELETE FROM oiksys_proposal_parts WHERE proposal_id=$1", [old.id]);
        const [row] = await tx.query(`INSERT INTO oiksys_proposals (id, person_id, connection_id, generation, program, grant_id, operation, digest, named, subject, made, result, mail_read_grant)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'prepared',$12)
          ON CONFLICT (id) DO UPDATE SET program=$5, grant_id=$6, operation=$7, digest=$8, named=$9, subject=$10, made=$11, decided=NULL, mail_read_grant=$12 RETURNING *`, [old?.id ?? id, person, one.id, one.agents_generation, one.program, grant.grant_id, op.id, digest, JSON.stringify(kept), answer.subject, this.now(), grant.mail_read_grant]);
        for (const [n, part] of answer.parts.entries())
          await tx.run(`INSERT INTO oiksys_proposal_parts (id, proposal_id, n, client_id, needs, things, body, shown, seals, people) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [randomUUID(), row.id, n, part.client.id, needs(part.client.id), part.items.length, JSON.stringify(part.do),
              JSON.stringify({ items: part.items.map(({ seal, who, ...shown }) => ({ ...shown, who: who.map(({ name }) => name), people: who.map(one => one.person) })), text: part.text, without: part.without, reply: part.reply, message: part.message, letter: part.letter, ...(old ? { changed: true } : {}), ...(own ? { for_you: true } : {}) }),
              JSON.stringify(part.items.map(({ seal }) => seal)), part.people ? JSON.stringify(people.filter(one => one.client === part.client.id && part.people.includes(one.id))) : null]);
        await this.record(tx, { ...row, things }, "prepared", null, old ? CHANGED : null);
        this.reads.check({ given });
        // The agent learns how much is waiting and where. The names of the people of the other project are only for its person.
        return { result: "prepared", id: row.id, operation: op.id, subject: personal ? op.purpose : answer.subject, things, until: iso(this.now() + DAY), ...(own ? { for_you: true } : {}),
          ...(answer.parts[0].reply?.answered ? { answered: true } : {}), ...(op.id === WRITE && await repeatOf(tx, row) ? { repeated: true } : {}),
          clients: personal ? [] : answer.parts.map(part => ({ name: named.get(part.client.id).name, things: part.items.length, without: part.without.length > 0 })) };
      }).catch(async error => {
        // The same words for two names that are of one person, or of one address, say that they are one: it counts as a name that did not match.
        if ((between || op.id === WRITE) && error instanceof ContextError && error.code === "already_proposed") await this.db.tx(tx => this.#guess(tx, given, 1));
        throw error;
      });
    } finally { this.#preparing.delete(person); }
  }

  // ---- What its person sees, and decides

  /** Whether a list that waits can be seen now: all of it, or none. `lines`, as in `allowed`. */
  async #open(tx, active, row, lines = null) {
    const given = identity(row), one = this.#writer(active, given), op = this.reads.actions.get(row.operation), named = JSON.parse(row.named);
    if (!one || !op || this.now() - row.made >= DAY) return null;
    try {
      await this.allowed(tx, given, op, row, undefined, lines);
      const clients = await this.still(tx, row.person_id, op, named);
      if (clients.size !== named.length) return null;
      const people = await tx.query("SELECT people, seals FROM oiksys_proposal_parts WHERE proposal_id=$1 AND people IS NOT NULL", [row.id]);
      if (op.bot && !await this.#signs(tx, row.person_id, people[0]?.seals)) return null;
      return await this.#same(tx, op, people.flatMap(part => JSON.parse(part.people)), clients) ? { op, one, clients } : null;
    } catch (error) { if (isHidden(error)) return null; throw error; }
  }
  /** Whether something that waits hangs from a consent to other words than the ones of now. It is asked often, and nearly always it is no. */
  async #outdated(db, person) {
    const rows = await db.query(`SELECT DISTINCT g.operation, g.stamp FROM oiksys_proposals p JOIN oiksys_app_read_grants g ON g.id=p.grant_id OR g.id=p.mail_read_grant
      WHERE p.person_id=$1 AND p.result='prepared'`, [person]);
    return rows.some(({ operation: id, stamp }) => { const line = this.reads.actions.get(id) ?? this.reads.reads.get(id); return line && line.stamp !== stamp; });
  }
  /**
   * An application that changes the words of a line has to be allowed again (oiksys.app-reads.v1), and what waited because of the words of before cannot go on. It ends here, with its reason
   * and the lines, and stays in Inicio with its words until its person has read it: nothing of it was done, and nothing is. What also lacks anything else goes as it always has, without a word.
   */
  async #reword(tx, person, active) {
    if (!await this.#outdated(tx, person)) return;
    for (const row of await tx.query("SELECT * FROM oiksys_proposals WHERE person_id=$1 AND result='prepared' ORDER BY made FOR UPDATE", [person])) {
      const lines = [];
      if (!await this.#open(tx, active, row, lines) || !lines.length) continue;
      for (const { id, things, shown } of await tx.query("SELECT id, things, shown FROM oiksys_proposal_parts WHERE proposal_id=$1", [row.id]))
        await tx.run("UPDATE oiksys_proposal_parts SET state='stopped', outcome=$2, reason=$3, next=NULL, body=NULL, seals=NULL, people=NULL, shown=$4 WHERE id=$1",
          [id, JSON.stringify(Array(things).fill("none")), REWORDED, JSON.stringify({ ...JSON.parse(shown), lines, waited: true })]);
      await tx.run("UPDATE oiksys_proposals SET result='ended', decided=COALESCE(decided, $2), ended=$2 WHERE id=$1", [row.id, this.now()]);
      await this.record(tx, row, "expired", null, REWORDED);
    }
  }
  /** A list as it is shown. What was already said yes to stays, but of a client that this person no longer has only how many things there are is said. */
  async view(tx, active, row) {
    const parts = await tx.query("SELECT * FROM oiksys_proposal_parts WHERE proposal_id=$1 ORDER BY n", [row.id]), waits = row.result === "prepared";
    const open = waits ? await this.#open(tx, active, row) : null, op = this.reads.actions.get(row.operation);
    if (waits && !open) return null;
    const clients = open?.clients ?? (op ? await this.still(tx, row.person_id, op, JSON.parse(row.named), true) : new Map()), one = active.find(({ id }) => id === row.connection_id);
    const texts = new Map(parts.map(part => [part.id, (clients.has(part.client_id) || part.client_id === null) && part.shown ? JSON.parse(part.shown) : null]));
    // A new letter is looked at again each time. Of a client that they do not see any more nothing of it is said, and that stops it.
    for (const words of texts.values()) if (words?.letter) {
      words.letter = await letterNow(tx, this.permissions, row.person_id, words.letter);
      if (words.letter.why === "client") Object.assign(words, { items: null, text: null });
      if (waits && !words.letter.why) words.letter.repeats = await repeatOf(tx, row);
    }
    const lost = [...texts.values()].some(words => words?.letter?.why === "client");
    // Whoever receives it reads this name, so it is part of what is said yes to. With `own_name` the provider writes the one that it has, which is not known here.
    for (const words of texts.values()) for (const mail of [words?.reply, words?.letter]) if (mail) {
      if (waits && mail.why !== "client") mail.name = mail.own_name ? null : await this.#nameOf(tx, row.person_id);
      delete mail.own_name;
    }
    // Who each name is here, for their photo: only whoever is of the team now, that anybody of the team already sees.
    const faces = await this.#faces(tx, [...texts.values()].flatMap(words => words?.items?.flatMap(item => item.people ?? []) ?? []));
    const itemOf = ({ people, who, ...item }) => ({ ...item, who: who.map((name, n) => ({ name, ...faces.get(people?.[n]) ?? { id: null, photo: null } })) });
    const shown = { id: row.id, operation: row.operation, purpose: op?.purpose ?? null, program: row.program, verified: Boolean(one?.verified) && one.program === row.program,
      at: iso(row.made), state: row.result, leaves: op?.leaves ? op.program : null, undo: op?.undo ?? false, ...(waits && ownWords(op) ? { words: ownWords(op) } : {}), ...(forYou(parts) ? { for_you: true } : {}),
      ...(waits ? {} : { yes_at: iso(row.decided), begins_at: iso(row.decided + this.hold) }),
      parts: parts.map(part => {
        const client = clients.get(part.client_id), words = texts.get(part.id), outcome = part.outcome ? JSON.parse(part.outcome) : null;
        // A draft from before the receipt time was shown can still be discarded, never approved.
        if (words?.reply && !words.reply.received_at) words.reply = { ...words.reply, received_at: null, ready: false };
        return { client: client ? { id: client.id, name: client.name } : null, things: part.things, items: words?.items?.map(itemOf) ?? null, text: words?.text ?? null, without: words?.without ?? null,
          ...(words?.reply ? { reply: words.reply } : {}), ...(words?.message ? { message: words.message } : {}), ...(words?.letter ? { letter: words.letter } : {}),
          // What the provider asks before it leaves. Once it is answered, what they chose.
          ...(!words?.question || row.result === "ended" ? {} : waits ? { question: { ...words.question, answer: undefined } } : words.question.answer ? { answer: { from: words.question.from, ...words.question.answer } } : {}),
          ...(waits ? {} : { state: part.state, made: outcome ? madeOf(outcome) : 0, outcome, reason: part.reason }), ...(words?.lines ? { lines: words.lines } : {}) };
      }), ...([...texts.values()].some(words => words?.waited) ? { waited: true } : {}), ...(waits && [...texts.values()].some(words => words?.changed) ? { changed: true } : {}) };
    // The name of the piece was read in one client. Without that one, it is not said.
    shown.subject = !lost && JSON.parse(row.named).every(({ id }) => clients.has(id)) ? row.subject : null;
    // While the company has the program turned off for agents it is seen, and nobody can say yes to it.
    // One that was taken back says when that yes was: another from before it, still on its way, is not good for what waits now, although it says the same.
    return waits ? { ...shown, seen: version([row.id, shown, ...(row.decided === null ? [] : [row.decided])]), ...((await programState(tx, open.op.dueno)).enabled ? {} : { disabled: true }) } : shown;
  }
  async #faces(tx, people) {
    const ids = [...new Set(people.filter(Boolean))];
    if (!ids.length) return new Map();
    const photos = await photosOf(tx, ids), found = new Map();
    for (const id of ids) if ((await this.permissions.person(id, tx))?.member_type === "team") found.set(id, { id, photo: photos.get(id) ?? null });
    return found;
  }
  /** Mi perfil. A retained result does not depend on a live connection. A proposal that still waits must also be open in Inicio. */
  async cards(person, looking, id, authorized) {
    const { cuts, client } = this.reads.agents;
    const waits = await this.db.query("SELECT 1 FROM oiksys_proposals WHERE person_id=$1 AND ($2::uuid IS NULL OR id=$2) AND result='prepared' LIMIT 1", [person, id]);
    const active = waits.length ? await cuts.read(() => client.of(person)).catch(() => []) : [];
    return this.permissions.snapshot(async tx => {
      if (!await authorized(tx) || (await this.permissions.person(looking, tx))?.member_type !== "team") hidden();
      const now = this.now();
      return proposalCards(this, tx, { person, looking, id, day: now - DAY, week: now - WEEK, waiting: row => this.#open(tx, active, row) });
    });
  }
  async list(person) {
    const all = () => this.db.query("SELECT * FROM oiksys_proposals WHERE person_id=$1 AND (result IN ('prepared','approved') OR result='ended' AND subject IS NOT NULL) ORDER BY made", [person]);
    let rows = await all();
    if (!rows.length) return { proposals: [] };
    const { cuts, client } = this.reads.agents;
    // What was approved is told also while nobody knows how the connection is.
    const active = await cuts.read(() => client.of(person)).catch(error => { if (rows.every(row => row.result === "prepared")) throw error; return []; });
    if (active.length && await this.#outdated(this.db, person)) {
      await this.db.tx(async tx => { await this.permissions.lock(tx); await this.#reword(tx, person, active); });
      rows = await all();
    }
    return { proposals: await this.permissions.snapshot(async tx => {
      const found = [];
      for (const row of rows) { const one = await this.view(tx, active, row); if (one) found.push(one); }
      return found;
    }) };
  }
  async decide(person, input) {
    const answers = input?.decision === "answer", approve = answers || input?.decision === "approve";
    const editing = approve && !answers && Object.hasOwn(input, "text"), everybody = editing && Object.hasOwn(input, "everybody"), titled = editing && Object.hasOwn(input, "subject");
    exactly(input, answers ? ["id", "decision", "seen", "choice"] : approve ? ["id", "decision", "seen", ...editing ? ["text"] : [], ...everybody ? ["everybody"] : [], ...titled ? ["subject"] : []] : ["id", "decision", ...input?.decision === "discard" && Object.hasOwn(input, "at") ? ["at"] : []]);
    if (everybody && input.everybody !== true) invalid();
    if (typeof input.id !== "string" || !UUID.test(input.id) || !["approve", "answer", "undo", "discard", "read"].includes(input.decision)) invalid();
    const [found] = await this.db.query("SELECT * FROM oiksys_proposals WHERE id=$1 AND person_id=$2", [input.id, person]);
    if (!found) hidden();
    const active = approve ? (await this.connection(identity(found))).active : null;
    const result = await this.db.tx(async tx => {
      await this.permissions.lock(tx);
      const [row] = await tx.query("SELECT * FROM oiksys_proposals WHERE id=$1 AND person_id=$2 FOR UPDATE", [input.id, person]);
      if (input.decision === "read") {
        if (row.result !== "ended") hidden();
        await this.#forget(tx, [row.id]);
        return "read";
      }
      if (input.decision === "undo") {
        if (row.result !== "approved") hidden();
        // Only in the seconds that a yes waits. Later a part may wait for another reason, as a program that is off, with something of it already done.
        if (this.now() >= row.decided + this.hold) fail(409, "begun");
        // A part belongs to whoever takes it first: to what does it, or to this. One that has been tried says why it waits, or what there is of it.
        const parts = await tx.query("SELECT 1 FROM oiksys_proposal_parts WHERE proposal_id=$1", [row.id]);
        const back = await tx.query("UPDATE oiksys_proposal_parts SET next=NULL WHERE proposal_id=$1 AND state='waiting' AND tries=0 AND reason IS NULL AND outcome IS NULL AND next>$2 RETURNING 1", [row.id, this.now()]);
        if (back.length !== parts.length) fail(409, "begun");
        // When the yes was stays, and makes `seen` another one (view).
        await tx.run("UPDATE oiksys_proposals SET result='prepared' WHERE id=$1", [row.id]);
        await this.#back(tx, row);
        await this.record(tx, row, "undone");
        return "undone";
      }
      if (row.result !== "prepared") hidden();
      if (!approve) {
        // Their no is for what was on the screen too (`at`, when that was prepared), and it needs no connection. A page from before this does not say which one it had: its no is only good for one that never changed.
        const other = Object.hasOwn(input, "at") ? input.at !== iso(row.made) : (await tx.query("SELECT 1 FROM oiksys_proposal_parts WHERE proposal_id=$1 AND shown::jsonb ? 'changed'", [row.id])).length > 0;
        if (other) fail(409, "changed");
        await tx.run("UPDATE oiksys_proposals SET result='discarded', decided=$2 WHERE id=$1", [row.id, this.now()]);
        await this.#forget(tx, [row.id]);
        await this.record(tx, row, "discarded");
        return "discarded";
      }
      // Their yes is for what was on the screen, and only for that.
      const shown = await this.view(tx, active, row) ?? hidden();
      // While a provider asks, only that is answered: the letter is the one that they have already said yes to.
      const { question } = shown.parts[0];
      if (shown.seen !== input.seen || Boolean(question) !== answers) fail(409, "changed");
      const op = this.reads.actions.get(row.operation), personal = personalOf(op);
      if (personal) {
        const [part] = await tx.query("SELECT shown, seals FROM oiksys_proposal_parts WHERE proposal_id=$1", [row.id]);
        const [seal] = JSON.parse(part.seals), was = JSON.parse(part.shown), keep = (words, more) => tx.run("UPDATE oiksys_proposal_parts SET shown=$2, seals=$3 WHERE proposal_id=$1", [row.id, JSON.stringify({ ...was, ...words }), JSON.stringify([{ ...seal, ...more }])]);
        personal.approve(op, shown.parts[0], seal);
        if (answers) {
          const { id: choice, label, denies } = question.choices.find(({ id }) => id === input.choice) ?? invalid();
          await keep({ question: { ...question, answer: { label, denies } } }, { answer: { question: question.id, choice } });
        } else {
          const text = wordsOf(op, shown.parts[0], input.text, everybody);
          if (titled !== Boolean(personal.subject)) invalid();
          const subject = titled ? personal.subject(input.subject) : undefined;
          if (titled) await tx.run("UPDATE oiksys_proposals SET subject=$2 WHERE id=$1", [row.id, subject]);
          const same = text === was.text && (!titled || subject === row.subject);
          if (same) await this.#theirs(tx, row, was.text);
          // `own`: these words are still the ones that the agent prepared, and it can be told them (agent-home.mjs). Once its person has changed any, no more.
          const own = (row.decided === null || was.own === true) && same;
          // The text and the yes commit together. Undo leaves this exact text on the screen, over the one that there was (`#back`).
          await keep({ text, own, ...(same ? {} : { before: { text: was.text, subject: row.subject, own: row.decided === null || was.own === true } }) }, { text, ...(titled ? { subject } : {}) });
        }
      } else if (editing) {
        const most = ownWords(op);
        // Both or neither. A page of before does not let them be corrected, and then they are as they were read.
        if (!most || !titled || everybody) invalid();
        const [part] = await tx.query("SELECT shown, seals FROM oiksys_proposal_parts WHERE proposal_id=$1", [row.id]), words = { title: titleOf(most.title, input.subject), text: textOf(most.text, input.text) };
        const was = JSON.parse(part.shown), now = corrected({ shown: was, seals: JSON.parse(part.seals) }, words, row.decided === null);
        if (words.title === was.items[0].title && words.text === was.text) await this.#theirs(tx, row, was.text);
        else now.shown.before = { text: was.text, subject: was.items[0].title, own: row.decided === null || was.own === true };
        await tx.run("UPDATE oiksys_proposals SET subject=$2 WHERE id=$1", [row.id, words.title]);
        await tx.run("UPDATE oiksys_proposal_parts SET shown=$2, seals=$3 WHERE proposal_id=$1", [row.id, JSON.stringify(now.shown), JSON.stringify(now.seals)]);
      } else await this.#theirs(tx, row);
      await requireProgram(tx, op.dueno);
      this.reads.check({ given: identity(row) });
      await tx.run("UPDATE oiksys_proposals SET result='approved', decided=$2 WHERE id=$1", [row.id, this.now()]);
      await tx.run("UPDATE oiksys_proposal_parts SET next=$2 WHERE proposal_id=$1", [row.id, this.now() + this.hold]);
      await this.record(tx, row, "approved");
      return "approved";
    });
    if (approve) this.follow();
    return { result };
  }

  /** Its person has written other words over this one, perhaps in another page (oiksys.unsent.v1): the ones that it has do not go in their place. */
  async #theirs(tx, row, text = null) {
    const own = await unsentOf(tx, row.person_id, "change:" + row.id), plain = value => (typeof value === "string" ? value.trim() : "");
    // The very same ones are no others: the agent may have changed it to what its person had already put.
    if (own && !(plain(own.text) === plain(text) && plain(own.subject ?? row.subject) === plain(row.subject))) fail(409, "changed");
  }
  /** A yes with other words was taken back: the ones that there were are in the change again, and theirs over them, not sent. `at`: when what they were written over was prepared, so that the page says it if its agent changes it. */
  async #back(tx, row) {
    const [part] = await tx.query("SELECT shown, seals FROM oiksys_proposal_parts WHERE proposal_id=$1 ORDER BY n", [row.id]), { before, ...shown } = JSON.parse(part.shown);
    // What the provider asked about cannot be corrected any more.
    if (!before || shown.question) return;
    await keepUnsent(tx, row.person_id, "change:" + row.id, { words: { text: shown.text ?? "", subject: row.subject, at: iso(row.made) }, mark: randomUUID(), at: this.now() });
    const seals = JSON.parse(part.seals), titled = ownWords(this.reads.actions.get(row.operation));
    if (titled) { shown.items[0].title = before.subject; Object.assign(seals[0], { title: before.subject, text: before.text }); }
    await tx.run("UPDATE oiksys_proposals SET subject=$2 WHERE id=$1", [row.id, before.subject]);
    await tx.run("UPDATE oiksys_proposal_parts SET shown=$2, seals=$3 WHERE proposal_id=$1", [row.id, JSON.stringify({ ...shown, text: before.text, own: before.own }), JSON.stringify(seals)]);
  }

  // ---- Doing it, until it is done

  /** Goes on with everything that was approved and is due: when somebody says yes, when it is time to ask again, and after the portal opens. */
  async follow() {
    if (this.#closed) return;
    const people = await this.db.query(`SELECT DISTINCT l.person_id AS person FROM oiksys_proposal_parts p JOIN oiksys_proposals l ON l.id=p.proposal_id
      WHERE l.result='approved' AND p.state IN ('waiting','stopping') AND p.next<=$1`, [this.now()]).catch(() => []);
    for (const { person } of people) if (!this.#working.has(person) && !this.#closed) {
      // One thing after another for each person: the program outside counts what is asked with their key.
      const work = this.#each(person).catch(() => {}).finally(() => { this.#working.delete(person); return this.#again(); });
      this.#working.set(person, work);
    }
    // What another portal was doing when it stopped is of nobody until its time is over.
    if (!this.#working.size) await this.#again();
  }
  async #again() {
    if (this.#closed) return;
    const [{ next }] = await this.db.query("SELECT min(next) AS next FROM oiksys_proposal_parts WHERE state IN ('waiting','stopping') AND next IS NOT NULL").catch(() => [{}]);
    if (next === null || next === undefined || this.#closed) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.follow(), Math.min(60_000, Math.max(50, Number(next) - this.now())));
    this.#timer.unref?.();
  }
  /** Resolves when nothing is being asked for at this moment. */
  async settled() { while (this.#working.size) await Promise.all(this.#working.values()); }
  async close() { this.#closed = true; clearTimeout(this.#timer); await this.settled(); }

  async #each(person) {
    while (!this.#closed) {
      const [part] = await this.db.query(`UPDATE oiksys_proposal_parts SET next=$2, tries=tries+1 WHERE state IN ('waiting','stopping') AND next<=$1 AND id=(
        SELECT p.id FROM oiksys_proposal_parts p JOIN oiksys_proposals l ON l.id=p.proposal_id WHERE l.result='approved' AND l.person_id=$3
          AND p.state IN ('waiting','stopping') AND p.next<=$1 ORDER BY l.decided, p.n LIMIT 1) RETURNING *`, [this.now(), this.now() + LEASE, person]);
      if (!part) return;
      const [row] = await this.db.query("SELECT * FROM oiksys_proposals WHERE id=$1", [part.proposal_id]);
      await (part.state === "stopping" ? this.#leftOf(row, part) : this.#do(row, part));
    }
  }
  /** Whether this part may still be done: what is needed to ask for it, or `{ why }`, for which the part stops, and with `all` everything that is left. With `off` it waits. `lines`, the ones of `REWORDED`. */
  async #may(row, part) {
    const op = this.reads.actions.get(row.operation), given = identity(row), needs = JSON.parse(part.needs);
    try {
      await this.connection(given);
      return await this.permissions.snapshot(async tx => {
        const lines = [];
        await this.allowed(tx, given, op, row, undefined, lines);
        const clients = await this.still(tx, row.person_id, op, needs);
        if (!needs.every(({ id }) => clients.has(id))) return { why: "client" };
        if (op.bot && !await this.#signs(tx, row.person_id, part.seals)) return { why: "sender_name" };
        const letter = op.id === WRITE && JSON.parse(part.shown).letter, { why } = letter ? await letterNow(tx, this.permissions, row.person_id, letter) : {};
        if (why) return { why };
        // Whoever was going to receive it does not reach that client any more, has left, or is not called the same.
        if (part.people && !await this.#same(tx, op, JSON.parse(part.people), clients)) return { why: "cannot_receive" };
        if (lines.length) return { why: REWORDED, all: true, lines };
        const { enabled, version: programVersion } = await programState(tx, op.dueno);
        return { op, needs, programVersion, off: !enabled };
      });
    } catch (error) { if (isHidden(error)) return { why: "access", all: true }; throw error; }
  }

  async #do(row, part) {
    const again = (reason, wait, tries = part.tries) => this.db.run("UPDATE oiksys_proposal_parts SET next=$2, reason=$3, tries=$4 WHERE id=$1", [part.id, this.now() + wait, reason, tries]);
    const later = reason => again(reason, Math.min(60_000, 1000 * 2 ** Math.min(part.tries, 6)));
    if (this.now() - row.decided >= DAY) return this.#stop(row, part, part.reason ?? "late");
    // What is of a person and of no client is never asked for twice, also after a portal restart with a leased part.
    const personal = part.client_id === null;
    if (personal && part.tries > 1) return this.#stop(row, part, "interrupted");
    let may;
    try { may = await this.#may(row, part); } catch { return personal ? this.#stop(row, part, "unavailable") : later("unavailable"); }
    if (may.why) return this.#stop(row, part, may.why, may);
    if (may.off) return personal ? this.#stop(row, part, "program_off") : again("program_off", OFF, 0);
    let status, body;
    try {
      ({ status, body } = await this.#ask(row, part, may, "do", { id: part.id, do: JSON.parse(part.body) }));
    } catch { return personal ? this.#stop(row, part, "interrupted") : later("unavailable"); }
    const outcome = status === 200 ? outcomeOf(body, part.things) : null, made = outcome && madeOf(outcome);
    if (outcome && body.done === true && made === part.things) return this.#end(row, { ...part, outcome: JSON.stringify(outcome) }, "done", null);
    const code = REASON.test(body?.error?.code ?? "") ? body.error.code : null;
    // The yes comes back with the question, and what was said yes to cannot be corrected any more.
    const question = personal && outcome?.[0] === "none" && body.done === false ? questionOf(body.question) : null;
    if (question) return this.#asked(row, part, question);
    if (personal && outcome?.[0] === "unknown") return this.#end(row, { ...part, outcome: JSON.stringify(outcome) }, "stopped", "interrupted");
    if (personal && status === 403) {
      // The program asked who this is before anything left, and the answer was no: what was lost meanwhile is what its person reads.
      const now = await this.#may(row, part).catch(() => ({}));
      return this.#stop(row, part, now.why ?? (now.off ? "program_off" : "refused"), now);
    }
    if (personal) return this.#stop(row, part, code ?? "interrupted");
    if (outcome && body.done === false) {
      const before = part.outcome ? madeOf(JSON.parse(part.outcome)) : 0, wait = Number.isFinite(body.wait) && body.wait >= 0 ? Math.min(body.wait, 60) * 1000 : 3000;
      await this.db.run("UPDATE oiksys_proposal_parts SET outcome=$2, reason=NULL, tries=$3, next=$4 WHERE id=$1", [part.id, JSON.stringify(outcome), made > before ? 0 : part.tries, this.now() + wait]);
      return;
    }
    // Its person can mend a key, and then it goes on by itself.
    if (status === 409 && code === "no_key") return later("no_key");
    if ([409, 422].includes(status)) return this.#stop(row, part, code ?? "refused");
    // Something was lost meanwhile, and the next look at the permissions says what. If nothing was, it is not asked for ever.
    if ([403, 404].includes(status) && part.tries >= REFUSALS) return this.#stop(row, part, "refused");
    return later("unavailable");
  }
  /** The provider asks its person something before it does it, and nothing was done: it waits for them again. */
  async #asked(row, part, question) {
    await this.db.tx(async tx => {
      const [back] = await tx.query("UPDATE oiksys_proposal_parts SET next=NULL, tries=0, reason=NULL, shown=$2 WHERE id=$1 AND state='waiting' RETURNING 1", [part.id, JSON.stringify({ ...JSON.parse(part.shown), question })]);
      if (!back) return;
      await tx.run("UPDATE oiksys_proposals SET result='prepared' WHERE id=$1 AND result='approved'", [row.id]);
      await this.record(tx, row, "asked");
    });
  }
  /** Asks the program with a pass that is only good for this part and until its answer has been read. */
  async #ask(row, part, { op, needs, programVersion }, what, body) {
    const given = identity(row), now = this.now(), seal = JSON.parse(part.seals ?? "[]"), clients = needs.map(({ id, project }) => ({ id, project }));
    const { token, claims } = this.reads.signer.issue({ user: { id: row.person_id, member_type: "team", email: null, email_verified: false, language: "es" },
      authorization_version: version(clients), audience: op.dueno, canal: "approved", connection_id: given.connection_id, operation: op.id, approval: row.id, part: part.id, startedAt: now, now });
    this.#calls.set(claims.jti, { claims, row, part, given, op, clients, seal, programVersion });
    try {
      const response = await this.reads.fetchImpl(op.gateway + op[what] + (body ? "" : "?id=" + part.id), { method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(ANSWER),
        headers: { "X-Oiksys-Identity": token, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await answerOf(response, [401, 403, 404, 409, 422]) };
    } finally { this.#calls.delete(claims.jti); }
  }
  /** Who the pass of a part speaks for, asked again by the program and by its way out before anything leaves. */
  async me(claims) {
    const call = this.#calls.get(claims.jti);
    if (!call || ["sub", "aud", "operation", "connection_id", "approval", "approved_part", "authorization_version"].some(key => claims[key] !== call.claims[key])) hidden();
    const { row, part, given, op, clients } = call, may = await this.#may(row, part);
    if (may.why || may.off || may.programVersion !== call.programVersion || version(may.needs.map(({ id, project }) => ({ id, project }))) !== claims.authorization_version) hidden();
    const [live] = await this.db.query(`SELECT 1 FROM oiksys_proposal_parts p JOIN oiksys_proposals l ON l.id=p.proposal_id
      WHERE p.id=$1 AND l.id=$2 AND l.result='approved' AND p.state='waiting'`, [part.id, row.id]);
    this.reads.check({ given, claims });
    if (!live || this.#calls.get(claims.jti) !== call) hidden();
    const name = [REPLY, WRITE].includes(op.id) ? { name: await this.#nameOf(this.db, row.person_id) } : {};
    return { schema_version: "oiksys.identity.v1", user: { id: claims.sub, member_type: "team" }, authorization_version: claims.authorization_version,
      valid_until: iso(claims.exp * 1000), agents_generation: given.agents_generation, clientes: clients.map(({ id }) => ({ id, nivel: "read" })),
      proyectos: Object.fromEntries(clients.filter(one => one.project).map(one => [one.id, one.project])),
      approval: { id: row.id, part: part.id, operation: op.id, client: part.client_id, project: clients.find(({ id }) => id === part.client_id)?.project ?? null, seal: call.seal, ...name,
        ...(part.people ? { people: JSON.parse(part.people).map(({ id }) => id) } : {}) } };
  }

  // ---- How a part ends

  /** It is not going to be done. What is there is asked before saying it. With `all`, neither is anything else of its list. */
  async #stop(row, part, reason, { all = false, lines = null } = {}) {
    await this.db.tx(async tx => {
      const over = await tx.query(`UPDATE oiksys_proposal_parts SET state='stopping', reason=$2, tries=0, next=$3 WHERE state='waiting' AND ${all ? "proposal_id" : "id"}=$1 RETURNING id, shown`,
        [all ? row.id : part.id, reason, this.now()]);
      if (lines) for (const { id, shown } of over) await tx.run("UPDATE oiksys_proposal_parts SET shown=$2 WHERE id=$1", [id, JSON.stringify({ ...JSON.parse(shown), lines })]);
    });
  }
  /** What there is of a part that has stopped. The program says it from what it wrote down, so no permission is needed any more, and nothing leaves. */
  async #leftOf(row, part) {
    const op = this.reads.actions.get(row.operation), needs = JSON.parse(part.needs);
    let outcome = null;
    try {
      const { status, body } = op ? await this.#ask(row, part, { op, needs }, "check") : {};
      outcome = status === 200 ? outcomeOf(body, part.things) : null;
    } catch { /* it is asked again */ }
    if (part.client_id === null) {
      // A late final identity response can race a lost POST. Absence of a receipt alone cannot disprove submission then.
      if (part.reason === "interrupted" && outcome?.[0] === "none") outcome = null;
      const accepted = outcome?.[0] === "done";
      return this.#end(row, { ...part, outcome: JSON.stringify(outcome ?? ["unknown"]) }, accepted ? "done" : "stopped", accepted ? null : part.reason);
    }
    if (!outcome && op && this.now() - row.decided < 2 * DAY) return this.db.run("UPDATE oiksys_proposal_parts SET next=$2 WHERE id=$1", [part.id, this.now() + Math.min(60_000, 1000 * 2 ** Math.min(part.tries, 6))]);
    // All of it was there: only its answer was lost, and nothing was left undone, whatever was lost after it.
    const whole = outcome?.every(one => one === "done") ?? false;
    return this.#end(row, { ...part, outcome: JSON.stringify(outcome ?? Array(part.things).fill("unknown")) }, whole ? "done" : "stopped", whole ? null : part.reason);
  }
  async #end(row, part, state, reason) {
    await this.db.tx(async tx => {
      const [over] = await tx.query("UPDATE oiksys_proposal_parts SET state=$2, outcome=$3, reason=$4, next=NULL, body=NULL, seals=NULL, people=NULL WHERE id=$1 AND state IN ('waiting','stopping') RETURNING *", [part.id, state, part.outcome, reason]);
      if (!over) return;
      // The key of the mailbox was in the words: they are not kept until its person reads that it did not leave.
      if (reason === "has_key") {
        await tx.run("UPDATE oiksys_proposal_parts SET shown=$2 WHERE id=$1", [part.id, JSON.stringify({ ...JSON.parse(over.shown), text: T.erasedLetter.text, own: false, before: undefined })]);
        await tx.run("UPDATE oiksys_proposals SET subject=$2 WHERE id=$1", [row.id, T.erasedLetter.subject]);
      }
      await this.record(tx, row, state, { ...over, people: part.people }, reason);
      const [ended] = await tx.query(`UPDATE oiksys_proposals SET result='ended', ended=$2 WHERE id=$1 AND result='approved'
        AND NOT EXISTS (SELECT 1 FROM oiksys_proposal_parts WHERE proposal_id=$1 AND state IN ('waiting','stopping')) RETURNING *`, [row.id, this.now()]);
      if (ended) await this.record(tx, ended, "ended");
    });
  }
}

export const listRoute = path => path === OWN || path === CARD;
/** `body()`: what the browser sent. The caller has checked the session and, in a write, `Origin` and CSRF. */
export async function handleList(store, { path, method, search, person, looking, authorized, body }) {
  if (!store || !person) hidden();
  if (path === CARD) {
    if (method !== "GET") return fail(405, "method_not_allowed");
    const query = new URLSearchParams(search), id = query.get("id");
    if (query.size && (query.size !== 1 || !id || !UUID.test(id))) invalid();
    return store.cards(person, looking, id, authorized);
  }
  if (search) invalid();
  if (method === "GET") return store.list(person);
  if (method === "POST") return store.decide(person, await body());
  return fail(405, "method_not_allowed");
}

export const createListService = ({ store, ...door }) => agentDoor({ ...door, scope: "apps:propose", most: 32_768,
  routes: path => path === PREPARE && (body => (store ? store.prepare(connected(body, "operation", "input", ...(Object.hasOwn(body ?? {}, "replaces") ? ["replaces"] : []))) : hidden()))
    || path === WITHDRAW && (body => (store ? store.withdraw(connected(body, "change")) : hidden())) });
/** Only the way out of the mail says that a mailbox was disconnected, with the credential of its application. */
export const createMailGoneService = ({ store, left = null, ...door }) => agentDoor({ ...door, allows: ({ name, apps }) => keepsMail(name) && apps.includes(name), most: 4096,
  routes: path => path === MAIL_GONE && (async (body, { name }) => {
    exactly(body, ["person_id", "address", "at", ...Object.hasOwn(body, "told") ? ["told"] : []]);
    if (Object.hasOwn(body, "told") && typeof body.told !== "boolean") invalid();
    if (!text(body.person_id, 100) || !text(body.address, 254) || !Number.isSafeInteger(body.at)) invalid();
    // What an agent left in Inicio from it goes too (left-waiting.mjs).
    await left?.mailGone(body, name);
    return store ? store.mailGone(body, name) : { left: 0 };
  }) });
