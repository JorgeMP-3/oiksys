// What an agent proposes to be known of a client (oiksys.proposed-texts.v1): each one waits for its person alone, who keeps it, corrects it or
// throws it away. Kept, it is one more text of that client (oiksys.context.v1), written by that person. It has no permissions of its own: who may
// do what is asked to the context, on every request, in the same transaction that reads or writes. No route takes more than one yes.
import { randomUUID } from "node:crypto";
import { LINES, MAX_TEXT, MAX_TITLE, agentDoor, connected, exactly, fail, invalid, iso, mayConfirm, written } from "./context.mjs";
import { bare } from "./characters.mjs";
import { UUID } from "./roles.mjs";
import { isCompany, missingOf } from "../public/_frame/v1/known-topics.js";

export const PROPOSED_SCHEMA = "oiksys.proposed-texts.v1", MAX_SAID_BY = 80;
// How many go in one call, how many wait at most for one person, of one client and of all, and for how long. There is no limit for a day: only
// their person makes room.
export const AT_ONCE = 10, WAITING_HERE = 20, WAITING_MOST = 100, WAITS_FOR = 30 * 86_400_000;

// One that was written or left waiting before may have characters that draw nothing: it says the same without them.
const sameText = (one, two) => bare(one.text) === bare(two.text), sameWords = (one, two) => bare(one.title) === bare(two.title) && sameText(one, two);
const asSaid = ({ said_by: by, said_on: on }) => by || on ? { by, on } : null;
const sameSaid = (one, two) => (one?.by ?? null) === (two?.by ?? null) && (one?.on ?? null) === (two?.on ?? null);

export class ProposedTexts {
  /** context: the ContextStore, which decides. cards: the ClientCards. requests: the RequestStore, which knows who reads a client. */
  constructor(context, cards, requests) {
    this.context = context; this.cards = cards; this.requests = requests;
    this.db = context.db; this.permissions = context.permissions; this.now = context.now;
  }

  /** What waits for this person, in the order in which it was proposed. What nobody decided in time is given to nobody, also before it is erased. */
  waiting(tx, person, clients) {
    return tx.query(`SELECT * FROM oiksys_proposed_texts WHERE person=$1 AND client_id = ANY($2) AND decided_at IS NULL AND at > $3 ORDER BY at, place, id`,
      [person, clients, this.now() - WAITS_FOR]);
  }
  /** What is still missing of a client, with what waits as if it was written: whoever has it in front does not have to be told to look for it. Of the company itself, nothing. */
  missing(client, texts, contacts, rows) { return isCompany(client.name) ? [] : missingOf([...texts.map(({ view }) => view), ...rows.map(row => ({ title: row.title, text: row.body }))], contacts); }
  async hasContacts(tx, clientId) { return (await tx.query("SELECT 1 FROM oiksys_client_contacts WHERE client_id=$1 LIMIT 1", [clientId])).length > 0; }

  // ── For its person, in the portal ──
  // `me.id`: who the session is, as the permissions know it. `me.person`: the same one as their agents know it.
  async page(me, clientId) {
    return this.permissions.snapshot(async tx => {
      const access = await this.context.access(tx, me.id, clientId), texts = await this.context.texts(tx, clientId), rows = await this.waiting(tx, me.person, [clientId]);
      const now = new Map(texts.map(({ view }) => [view.id, view]));
      // Only the office says whether the whole team can read it. Never send the list of people or their permissions.
      const office = isCompany(access.client.name);
      const team = office ? await this.permissions.among(await this.requests.known(tx), clientId, tx) : null;
      const readers = team?.filter(one => one.may("clientes", "leer") && one.may("context", "leer"));
      return { schema_version: PROPOSED_SCHEMA, client: access.client, may_keep: access.edit, confirms: mayConfirm(access, me.id, me.id),
        ...(office ? { whole_team: team.length > 0 && readers.length === team.length } : {}),
        readers: rows.length ? (readers ?? await this.requests.crowd(tx, clientId)).length : null,
        waiting: rows.map(row => { const over = now.get(row.over_id); return { id: row.id, title: row.title, text: row.body, said: asSaid(row), program: row.program, at: iso(row.at),
          over: over ? { id: over.id, version: over.version, title: over.title, text: over.text } : null }; }),
        missing: this.missing(access.client, texts, await this.hasContacts(tx, clientId), rows) };
    });
  }
  /** Of which clients something waits, for Inicio: how many, and since when. */
  async list(me) {
    return this.permissions.snapshot(async tx => {
      const clients = new Map();
      for (const row of await this.waiting(tx, me.person, await this.context.reads(tx, me.id))) {
        if (!clients.has(row.client_id)) clients.set(row.client_id, { waiting: 0, program: row.program, at: iso(row.at) });
        clients.get(row.client_id).waiting++;
      }
      const names = await tx.query("SELECT id, name FROM oiksys_clients WHERE id = ANY($1) AND state='active'", [[...clients.keys()]]);
      return { schema_version: PROPOSED_SCHEMA, clients: names.map(client => ({ client, ...clients.get(client.id) })).sort((a, b) => a.at.localeCompare(b.at) || a.client.id.localeCompare(b.client.id)) };
    });
  }

  // The writes. Whoever calls holds the lock that the changes of permissions, roles and clients take.
  /** The words that nobody decided about in time go, of anybody. `busy`: what to do with the ones that somebody else is writing. */
  forget(tx, busy = "") {
    const now = this.now();
    return tx.run(`UPDATE oiksys_proposed_texts SET title=NULL, body=NULL, said_by=NULL, said_on=NULL, decided_at=$1, outcome='expired'
      WHERE id IN (SELECT id FROM oiksys_proposed_texts WHERE decided_at IS NULL AND at <= $2 FOR UPDATE ${busy})`, [now, now - WAITS_FOR]);
  }
  /** With the timer of the portal: they go also when nobody comes any more. It waits for nobody, so it holds no yes back. */
  async prune() { return this.db.tx(tx => this.forget(tx, "SKIP LOCKED")); }
  decide(tx, id, outcome, textId = null, version = null) {
    return tx.run("UPDATE oiksys_proposed_texts SET title=NULL, body=NULL, said_by=NULL, said_on=NULL, decided_at=$2, outcome=$3, text_id=$4, text_version=$5 WHERE id=$1", [id, this.now(), outcome, textId, version]);
  }
  /** The proposal, for the person it is of. To anybody else it does not exist. Whoever calls has looked at what they may do. */
  async open(tx, me, clientId, id) {
    await this.forget(tx);
    const [row] = await tx.query("SELECT * FROM oiksys_proposed_texts WHERE id=$1 AND person=$2 AND client_id=$3 AND outcome IS DISTINCT FROM 'expired'", [id, me.person, clientId]);
    return row ?? fail(404, "not_found");
  }
  /** The yes to one, with the words that were in front. `over`: the version of the text that it takes the place of, as it was seen, or null. */
  async keep(tx, me, clientId, id, { title, text, said, over }) {
    const access = await this.context.access(tx, me.id, clientId), row = await this.open(tx, me, clientId, id), words = { title, text };
    if (!access.edit) fail(403, "forbidden");
    const done = async kept => ({ text: await this.context.one(tx, access, me.id, me.owner, clientId, kept) });
    if (row.outcome === "thrown") fail(409, "already_thrown");
    if (row.outcome !== null) {
      // The answer to this same yes was lost. With other words, or of somebody else, it was another yes, in another tab. Of a text that was deleted since, nobody can tell.
      const [was] = await tx.query("SELECT title, body AS text, said_by, said_on FROM oiksys_context_versions WHERE context_id=$1 AND version=$2", [row.text_id, row.text_version]);
      if (!was || !sameWords(was, words) || !sameSaid(asSaid(was), said)) fail(409, "already_kept");
      return done(row.text_id);
    }
    const [target] = row.over_id ? await this.context.texts(tx, clientId, row.over_id) : [];
    // What it would replace is not what they saw: somebody changed it, or deleted it.
    if ((target?.view.version ?? null) !== over) fail(409, "context_changed");
    const kept = target ? target.view.id : randomUUID();
    const version = await this.context.keep(tx, me.id, clientId, kept, { version: over ?? 0, title, text, said }, this.now());
    if (mayConfirm(access, me.id, me.id)) await this.context.confirm(tx, me.id, me.owner, clientId, kept, { version });
    await this.decide(tx, id, sameWords({ title: row.title, text: row.body }, words) ? "kept" : "corrected", kept, version);
    return done(kept);
  }
  /** `over`: as in the yes, when they saw what there is now. Undefined, they were not told of any. */
  async discard(tx, me, clientId, id, over) {
    // Seeing the client is enough: the words are theirs, also when they may no longer read what is known of it.
    await this.context.client(tx, me.id, clientId);
    const row = await this.open(tx, me, clientId, id);
    if (row.outcome === "kept" || row.outcome === "corrected") fail(409, "already_kept");
    if (row.outcome === null) {
      // Throwing it away is to leave what there is, and it is not what they saw. Whoever may not read it any more is not told: the words are still theirs to throw away.
      if (over !== undefined && row.over_id && (await this.context.reads(tx, me.id)).includes(clientId)) {
        const [target] = await this.context.texts(tx, clientId, row.over_id);
        if ((target?.view.version ?? null) !== over) fail(409, "context_changed");
      }
      await this.decide(tx, id, "thrown");
    }
    return { thrown: true };
  }

  // ── For the agent of that person ──
  /** Who the agent acts for, and that client. Never as an owner. `not_theirs_to_write`: the person reads the client and may not write about it. */
  async holder(tx, given) {
    const person = await this.context.holder(tx, given);
    if (!(await this.permissions.check(person, "mcp", "editar", null, tx)).permitido) fail(403, "agent_only_reads");
    const access = await this.context.access(tx, person, given.client_id);
    if (!access.edit) fail(403, "not_theirs_to_write");
    return { person, access };
  }
  /** What there is before it proposes: the client as the context gives it, the titles that wait and what nobody has written. The record is the one of the context. */
  async look(given) {
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const { person, access: { client } } = await this.holder(tx, given), texts = await this.context.texts(tx, client.id), rows = await this.waiting(tx, person, [client.id]);
      const card = await this.cards.forAgent(tx, client.id), views = texts.map(one => one.view);
      await this.context.record(tx, person, given, client.id, [...views, ...card.contacts]);
      return { schema_version: PROPOSED_SCHEMA, client, card, texts: views, waiting: rows.map(({ title }) => ({ title })), missing: this.missing(client, texts, card.contacts.length > 0, rows) };
    });
  }
  /** Leaves them waiting, all or none. One that waits already with the same words, or that is written so, is not made again. */
  async propose(given, facts) {
    return this.db.tx(async tx => {
      await this.permissions.lock(tx);
      const { person, access: { client } } = await this.holder(tx, given), at = this.now();
      await this.forget(tx);
      const texts = await this.context.texts(tx, client.id), there = texts.map(({ view }) => view), everywhere = await tx.query("SELECT client_id, title, body, id FROM oiksys_proposed_texts WHERE person=$1 AND decided_at IS NULL ORDER BY at, place, id", [person]);
      const here = everywhere.filter(row => row.client_id === client.id), proposed = [];
      let place = 0;
      for (const { over, said, ...words } of facts) {
        if (over !== null && !there.some(one => one.id === over)) fail(404, "text_not_found", { place });
        const waits = here.find(row => sameWords({ title: row.title, text: row.body }, words));
        if (waits) proposed.push({ id: waits.id, state: "waiting" });
        else if (there.some(one => sameText(one, words) && (over === null || one.id === over))) proposed.push({ id: null, state: "known" });
        else {
          const row = { id: randomUUID(), client_id: client.id, title: words.title, body: words.text };
          here.push(row); everywhere.push(row);
          await tx.run("INSERT INTO oiksys_proposed_texts (id, client_id, person, connection, program, at, place, title, body, said_by, said_on, over_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
            [row.id, client.id, person, given.connection_id, given.program, at, place, row.title, row.body, said?.by ?? null, said?.on ?? null, over]);
          proposed.push({ id: row.id, state: "proposed" });
        }
        place++;
      }
      const made = proposed.some(one => one.state === "proposed");
      if (made && (here.length > WAITING_HERE || everywhere.length > WAITING_MOST)) fail(409, "too_many_waiting", { waiting: here.length - proposed.filter(one => one.state === "proposed").length, limit: WAITING_HERE });
      return { schema_version: PROPOSED_SCHEMA, client, proposed, waiting: here.length, missing: this.missing(client, texts, await this.hasContacts(tx, client.id), here) };
    });
  }
}

/** Who said it and which day, each one or neither. A day that does not exist, or that has not come, was not said by anybody. */
function saidIn(by, on, today) {
  const who = by === null ? null : written(by, MAX_SAID_BY, "");
  if (on !== null && !(typeof on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(on) && on >= "2000-01-01" && on <= today && new Date(on + "T12:00:00Z").toISOString().startsWith(on))) invalid();
  return who === null && on === null ? null : { by: who, on };
}
const wordsOf = ({ title, text }) => ({ title: written(title, MAX_TITLE, ""), text: written(text, MAX_TEXT, LINES) });
const uuid = value => typeof value === "string" && UUID.test(value) ? value.toLowerCase() : invalid();
const versionOf = value => value === null || Number.isInteger(value) && value > 0 && value < 2 ** 31 ? value : invalid();

const ALL = "/api/bff/v1/proposed-texts", ROUTE = /^\/api\/bff\/v1\/clients\/([^/]+)\/proposed-texts(?:\/([^/]+)(\/keep)?)?$/;
export const proposedTextsRoute = path => path === ALL || ROUTE.test(path);

/** As `handleContext`. `personId()`: who the session is in OikSys, as their agents know them, or null. */
export async function handleProposedTexts(store, { path, search, method, body, identity, personId, authorized }) {
  const [, clientId, given, keeps] = ROUTE.exec(path) ?? [];
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (method !== (given === undefined ? "GET" : keeps ? "POST" : "DELETE")) fail(405, "method_not_allowed");
  const me = { id: identity.id, person: await personId() ?? fail(403, "forbidden") }, { own, few } = store.requests.turns;
  if (path === ALL) return store.list(me);
  // It asks who reads the client, which is what takes longest, so it takes its turn with the questions of the same person.
  if (given === undefined) return own(identity.id, () => few(() => store.page(me, clientId)));
  const id = uuid(given), sent = await body() ?? {};
  exactly(sent, keeps ? ["title", "text", "said_by", "said_on", "over"] : Object.hasOwn(sent, "over") ? ["over"] : []);
  const words = keeps && { ...wordsOf(sent), said: saidIn(sent.said_by, sent.said_on, store.context.day(store.now())), over: versionOf(sent.over) };
  return store.db.tx(async tx => {
    await store.permissions.lock(tx);
    const now = await authorized(tx) ?? fail(403, "forbidden"), who = { ...me, owner: now.is_owner === true };
    return { schema_version: PROPOSED_SCHEMA, ...await (keeps ? store.keep(tx, who, clientId, id, words) : store.discard(tx, who, clientId, id, sent.over === undefined ? undefined : versionOf(sent.over))) };
  });
}

/** What the agent sends, one by one: the refusal says which one is wrong, so that it corrects that one. */
function factsOf(facts, today) {
  if (!Array.isArray(facts) || facts.length < 1 || facts.length > AT_ONCE) invalid();
  return facts.map((fact, place) => {
    try {
      exactly(fact, ["title", "text", "said_by", "said_on", "over"]);
      return { ...wordsOf(fact), said: saidIn(fact.said_by, fact.said_on, today), over: fact.over === null ? null : uuid(fact.over) };
    } catch { return fail(400, "invalid_request", { place }); }
  });
}
const ACTIONS = {
  look: [[], store => given => store.look(given)],
  propose: [["facts"], store => given => store.propose(given, factsOf(given.facts, store.context.day(store.now())))],
};
const PLACE = /^\/internal\/proposed-texts\/v1\/([a-z]+)$/;
/** As createContextService, with a scope of its own. */
export const createProposedTextsService = ({ store, ...door }) => agentDoor({ ...door, scope: "context:propose", most: 65_536, routes: path => {
  const name = PLACE.exec(path)?.[1];
  if (!name || !Object.hasOwn(ACTIONS, name)) return null;
  const [fields, does] = ACTIONS[name];
  return body => { const given = connected(body, "client_id", ...fields); return typeof given.client_id === "string" && given.client_id.length <= 64 ? does(store)(given) : invalid(); };
} });
