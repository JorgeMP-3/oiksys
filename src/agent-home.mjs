// The agent of a person reads what that person finds in Inicio, and what became of what their agents prepared (oiksys.agent-home.v1). The rows, their order and
// their words are made by the same modules as in the page (home-reads.js, home-state.js, home-model.js, home-words.js): here there is only what goes out, and to whom.
import { AgentLook, hidden } from "./agent-look.mjs";
import { HOME, programs, programState, requireProgram } from "./agent-programs.mjs";
import { answerOf } from "./app-read-schema.mjs";
import { permitted, version } from "./app-reads.mjs";
import { isWritten, LEFT } from "./left-waiting.mjs";
import { endingFor } from "./change-ending.mjs";
import { WITHDRAWN } from "./change-of-agent.mjs";
import { fail } from "./context.mjs";
import T from "./es.mjs";
import { FIRST_DAY_GUIDE } from "./frame-entry.mjs";
import { REPLY } from "./mail-reply.mjs";
import { arrivalIn } from "./my-arrival.mjs";
import { byName } from "./my-clients.mjs";
import { ownWords } from "./own-words.mjs";
import { readable } from "./people.mjs";
import { photosOf } from "./photos.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";
import { saidOf } from "../public/_frame/v1/agent-record.js";
import { readsOf } from "../public/_frame/v1/agent-reads.js";
import { clientPageOf } from "../public/_frame/v1/client-id.js";
import E from "../public/_frame/v1/es.js";
import F from "../public/_frame/v1/es-first-day.js";
import { isCompany } from "../public/_frame/v1/known-topics.js";
import { calmFor, confirmedOf, givenOf, inFront, teamOf } from "../public/_frame/v1/first-day.js";
import { addressOf, countOf, listed, localDay, notedBy, ofDay } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { createHome } from "../public/_frame/v1/home-state.js";
import { homeWords, isGone, labelOf, nameOf } from "../public/_frame/v1/home-words.js";
import { kindOf } from "../public/_frame/v1/es-proposals.js";
import I from "../public/_frame/v1/es-home.js";
import PAGES from "../public/_frame/v1/pages.js";
import { changeRows, PROPOSALS, toldOf, whyIn } from "../public/_frame/v1/proposals-model.js";
import { longMoment } from "../public/_frame/v1/work-dates.js";

export const AGENT_HOME_SCHEMA = "oiksys.agent-home.v1", HOME_READ = HOME + ".read@1";
const DAY = 86_400_000;
// How long an application has to answer, how long it is left to wake up before it is asked once more, and when the agent gets what there is. What has not answered by then was not read.
const ANSWERS = 8_000, WAKES = 1_500, LIMIT = 13_000;
// How many more readings each person has each second, for all their agents, after ten.
const PER_SECOND = 0.2;
// How much fits: the rest is counted. A text of a piece is there to know which one it is.
const MOST = { waits: 50, day: 40, next: 10, notices: 20, prepared: 30, text: 600 };
// For how many days what became of a change is news.
const NEWS = 7 * DAY;
// What goes with «Lo que sabemos», and what only the session of that person in Plane, or their browser, can open.
const KNOWN = new Set(["requests", "context", "unconfirmed", "proposed"]), OF_SESSION = new Set(["tasks", "reception", "signals", "notifications", "agents", "clients"]);
/** Whether a change goes to one person or place, and so is of no client that is said: the answer to a letter, a new one, a message. One of a client that its person has lost says no client either, and it is not one of these. */
const ofNobody = ({ parts: [{ reply, letter, message }] }) => Boolean(reply || letter || message);
/** Who a new letter is for, if that can be told: a contact in the card of a client that the person sees, to an agent that has «Lo que sabemos». Whoever only wrote to them is of nobody. */
const contactOf = (list, known) => (known && list?.parts[0].letter?.contact) || null;
/** Both the change record and the waiting row can expand a short name to a colleague's whole name. */
const hideRecipient = (scope, operation, clients) => operation.startsWith("plane-tasks.") && (!clients.length || clients.some(client => !scope.contextClients.has(client?.id)));
function forAgent(scope, one) {
  if (!hideRecipient(scope, one.operation, one.parts.map(part => part.client))) return one;
  // Let the same page model write the title without a recipient. The person still sees the original before approving.
  return { ...one, parts: one.parts.map(part => part.items ? { ...part, items: part.items.map(item => ({ ...item, who: [] })) } : part) };
}
/** Whether an agent that has a program open is told which one of these it is. */
const canTell = (one, known) => ofNobody(one) && (!one.parts[0].letter || Boolean(contactOf(one, known)));
/** How a change is for this agent: of a program that is closed for it, only what it prepared itself with a line that is still allowed is told.
 * `gone`: it waits, and nobody can answer it now. When its person has nothing in that program any more, that is told to whoever prepared it or could read there. */
const toldIn = ({ prepared, owns, had }, app, operation, own, gone = false) => { const state = prepared[app] ?? "not_allowed"; return own && state === "not_allowed" ? owns[operation] ?? state : gone && state === "none" && (own || had.includes(app)) ? "open" : state; };
/** What the log says of something of ours that broke: what, and in which line of the code. Never its message, that may have something of a person. Null for what was only not there, was refused or came late. */
const faultOf = error => (/^[a-z_]{1,40}_invalid$/.test(error?.message) ? error.message : error?.status || ["TimeoutError", "AbortError"].includes(error?.name) || error?.message === "fetch failed" ? null
  : `${String(error?.name ?? "Error").slice(0, 60)} ${/^ {4}at .*?([\w.-]+\.m?js:\d+):\d+\)?$/m.exec(error?.stack)?.[1] ?? ""}`.trim());
const cut = (text, most) => { const all = Array.from(text); return all.length > most ? all.slice(0, most - 1).join("").trimEnd() + "…" : text; };
const only = fields => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== "" && value !== false && !(Array.isArray(value) && !value.length)));

/** Each client that something is of, wherever it says so. */
const clientsIn = value => (value === null || typeof value !== "object" ? [] : Object.entries(value).flatMap(([key, one]) => (key === "client" && one != null ? [one.id] : clientsIn(one))));
/** What a source answers, for an agent: with one thing of a client that it was not asked for, nothing is believed. The portal may be reading one that was given and taken away in the middle. */
function sentIn(body, clients) {
  const names = new Set(clients.map(({ id }) => id));
  if (clientsIn(body).some(id => !names.has(id))) fail(503, "unavailable");
  return body;
}

export class AgentHome extends AgentLook {
  /**
   * @param {{ page: (identity: object) => Promise<object | null>, portal: Record<string, (identity: object, params: URLSearchParams) => Promise<object>>, did: AgentReads, requests: RequestStore, timeZone: string, now: () => number, limit?: number, wakes?: number, answers?: number }} o
   *   `page`: what the server says in the page of that person (person-menu.mjs). `portal`: what it answers to each read of Inicio that is its own. `did`: what their agents have done
   */
  constructor(reads, { page, portal, did, requests, timeZone, now, limit = LIMIT, wakes = WAKES, answers = ANSWERS, log = console.error }) {
    super(reads, { id: HOME_READ, dueno: HOME, purpose: T.agentHome.purpose });
    Object.assign(this, { page, portal, did, requests, timeZone, now, limit, wakes, answers, log, may: searchRateLimit(now, PER_SECOND), mayPrint: searchRateLimit(now, PER_SECOND) });
  }

  /** Whether what their agents prepared in a program is for this one: its person lets it read there or, where nothing is read, prepare there. `none`: that person has nothing there now, and there is nothing to allow. */
  async #opens(tx, { who, has }, app) {
    const reads = [...this.reads.reads.values()].filter(({ dueno }) => dueno === app), lines = reads.length ? reads : [...this.reads.actions.values()].filter(({ dueno }) => dueno === app);
    if (!lines.some(op => permitted(who, op))) return "none";
    if (!lines.some(op => permitted(who, op) && has(op))) return "not_allowed";
    return (await programState(tx, app)).enabled ? "open" : "disabled";
  }
  /**
   * The changes that this agent may prepare, each with whether its program is on. What it prepared itself is told with that line alone: the line of Inicio says so to its person.
   * Not an answer to a letter, which also needs the letters to be read.
   */
  async #owns(tx, { who, has }) {
    const own = {};
    for (const op of this.reads.actions.values()) if (op.id !== REPLY && permitted(who, op) && has(op)) own[op.id] = (await programState(tx, op.dueno)).enabled ? "open" : "disabled";
    return own;
  }
  /** Everything that decides what comes out, and one text that is another when any of it changes. */
  async scope(tx, given, { areas }) {
    const person = given.person_id, allowed = await this.allowed(tx, given), program = await requireProgram(tx, HOME), effective = await this.reads.context.permissions.roles.effective({ id: person, is_guest: false }, tx);
    const clients = await this.clients(tx, person), known = areas.context !== "none", apps = [], prepared = {}, closed = { disabled: [], not_allowed: [], not_offered: [] };
    for (const op of this.reads.homes.values()) {
      const { why, ...own } = await this.inside(tx, given, allowed, op);
      if (!why) apps.push({ op, ...own });
      else if (why !== "none") closed[why].push(programs.get(op.app.id).label);
    }
    // Its page sends rows to Inicio, and nobody has told this agent how to ask for them: that is said, or it would be taken for nothing.
    for (const one of this.reads.unhomed) if (permitted(allowed.who, one) && (one.por_cliente === false || (await this.clients(tx, person, one.dueno)).length)) closed.not_offered.push(one.label);
    for (const app of new Set([...this.reads.actions.values(), ...[...this.reads.reads.values()].filter(isWritten)].map(({ dueno }) => dueno))) prepared[app] = await this.#opens(tx, allowed, app);
    // Where somebody may be waiting for them that is not in Inicio: what this agent may read there, and leave here.
    const beside = this.reads.left && allowed.has(this.reads.left.op) ? [...new Set([...this.reads.reads.values()].filter(op => isWritten(op) && prepared[op.dueno] === "open" && allowed.has(op) && permitted(allowed.who, op)).map(({ dueno }) => programs.get(dueno).label))] : [];
    const owns = await this.#owns(tx, allowed), had = [...new Set([...this.reads.reads.values(), ...this.reads.actions.values()].filter(allowed.has).map(({ dueno }) => dueno))].sort();
    const contextClients = new Set(known ? (await this.clients(tx, person, "context")).map(client => client.id) : []);
    return { identity: { id: person, is_guest: false, ...effective }, clients, known, contextClients, apps, prepared, owns, had, closed, beside,
      mark: version([allowed.who.role, allowed.who.permisos, effective, allowed.grants, program, known, [...contextClients], clients, prepared, owns, had, closed, beside, apps.map(({ op, clients, programVersion }) => [op.id, op.stamp, clients, programVersion])]) };
  }

  /** What one application sends to Inicio of this person. It asks the portal who it is for: the same is looked at again then, so what was taken away meanwhile closes it. */
  #ask(given, { op, clients, programVersion }) {
    const access = async tx => {
      const allowed = await this.allowed(tx, given);
      await requireProgram(tx, HOME);
      return (await this.inside(tx, given, allowed, op)).clients ?? hidden();
    };
    return this.reads.ask({ given, op, programVersion, access }, clients, op.url, null, async response => sentIn(await answerOf(response), clients), this.answers);
  }

  /** What became of what their agents prepared these days, as «Lo que ha hecho tu agente» says it in «Mi perfil». Of a program that is closed for this agent, only its place, because there is something. */
  async #became(given, scope, closed) {
    const person = given.person_id, all = readsOf({ status: 200, body: await this.turn(() => this.did.own(person, person, { agent: null, client: null })) });
    if (all.kind !== "ready") throw new Error("agent_reads_invalid");
    sentIn(all.changes.lines.filter(({ personal }) => !personal).flatMap(({ clients }) => clients.map(client => ({ client }))), scope.clients);
    const when = at => longMoment(at, new Date(this.now()), this.timeZone), recent = all.changes.lines.filter(({ at }) => Date.parse(at) >= this.now() - NEWS), stateOf = ({ app, change, agent, clients }) => toldIn(scope, app.id, change, agent.id === given.connection_id, !clients.length), mine = recent.filter(one => stateOf(one) === "open");
    for (const one of recent) if (stateOf(one) !== "open") closed[stateOf(one)]?.push(one.app.name);
    const shown = mine.slice(0, MOST.prepared), parts = await this.#parts(person, shown.map(({ id }) => id));
    return { more: mine.length - shown.length, rows: shown.map(one => {
      const clients = one.personal ? [] : one.clients, own = (parts.get(one.id) ?? []).filter(({ client }) => client === null || clients.some(({ id }) => id === client));
      const said = saidOf(one.to && hideRecipient(scope, one.change, clients) ? { ...one, to: null } : one, when);
      const { result = said.result, why } = this.#ending({ operation: one.change, personal: one.personal, program: one.app.name, parts: own });
      return { id: one.id, ...only({ what: said.what, clients: clients.map(({ id, name }) => ({ id, name })), prepared: when(one.prepared), by: one.agent.program, by_you: one.agent.id === given.connection_id, waiting: one.state === "waiting" && !one.closed,
        answer: `${said.yes}. ${said.when}.`, result, why }) };
    }) };
  }
  /** What the portal wrote down of each part of those changes. */
  async #parts(person, ids) {
    const rows = ids.length ? await this.reads.context.db.query(`SELECT a.proposal_id, a.client_id AS client, a.things, a.state, a.outcome, a.reason FROM oiksys_proposal_parts a JOIN oiksys_proposals p ON p.id=a.proposal_id
      WHERE p.person_id=$1 AND p.id=ANY($2) AND a.reason IS DISTINCT FROM $3 ORDER BY a.proposal_id, a.n`, [person, ids, WITHDRAWN]) : [];
    return Map.groupBy(rows.map(row => ({ ...row, outcome: row.outcome ? JSON.parse(row.outcome) : null })), row => row.proposal_id);
  }
  /**
   * What is told of each of these changes that goes to one person or place, by its id: what its row says in the page (`toldOf`), with the words of the agent and never with what its person corrected.
   * Whose they are is read after the list: with one corrected between both, its words are not said. Of a yes from before that was kept, neither.
   * `theirs`: the ones with a title and a text that are not known to be of the agent (own-words.mjs): its person corrected them, or pressed «Entendido» after the list and
   * nothing is left to tell. Of those the agent hears who it is for, and not what it says.
   */
  async #tells(person, proposals, known) {
    const some = proposals.filter(one => canTell(one, known)), worded = proposals.filter(({ operation }) => ownWords(this.reads.actions.get(operation))), ids = [...some, ...worded].map(({ id }) => id);
    const rows = ids.length ? await this.reads.context.db.query(`SELECT p.id, p.decided, a.shown FROM oiksys_proposals p JOIN oiksys_proposal_parts a ON a.proposal_id=p.id
      WHERE p.person_id=$1 AND p.id=ANY($2) AND a.shown IS NOT NULL`, [person, ids]) : [], said = rows.map(({ shown, ...one }) => ({ ...one, own: JSON.parse(shown).own }));
    const own = new Set(said.filter(({ decided, own: is }) => decided === null || is === true).map(({ id }) => id)), told = changeRows({ proposals: some }, this.timeZone).map((row, n) => [some[n].id, toldOf(row, own.has(some[n].id))]);
    const agents = new Set(said.filter(({ own: is }) => is !== false).map(({ id }) => id));
    return { told: new Map(told), theirs: new Set(worded.map(({ id }) => id).filter(id => !agents.has(id))) };
  }
  /** How a change ended and what stopped it, as its page says it. `program`: how it is called when its application is not installed any more. */
  #ending({ operation, personal, program, parts }) {
    const op = this.reads.actions.get(operation);
    return endingFor({ operation, parts, personal: op ? op.por_cliente === false : personal, program: op?.app ?? program, bot: Boolean(op?.bot) });
  }

  /** The agent is told that a source could not be read. Why, when the fault is ours, only the log can say. */
  #broke(source, error) { const fault = faultOf(error); if (fault) this.log(`BFF unexpected agent-home ${source}: ${fault}`); }
  /** Inicio as its page puts it together, with what this agent may read, and what is missing. */
  async #inicio(given, scope, data) {
    const apps = new Map(scope.apps.map(one => [one.op.path, one])), closed = structuredClone(scope.closed), items = data.catalogue.find(({ id }) => id === "applications")?.items ?? [], names = new Map();
    const outside = data.sources.filter(id => OF_SESSION.has(id)), shut = scope.known ? [] : data.sources.filter(id => KNOWN.has(id));
    const itsOwn = id => !id.startsWith("app:") || apps.has(items.find(item => "app:" + item.id === id)?.home);
    const read = async url => {
      if (apps.has(url)) return this.#ask(given, apps.get(url));
      const { pathname, searchParams } = new URL(url, "http://portal"), own = this.portal[pathname] ?? fail(404, "not_found"), body = sentIn(await this.turn(() => own(scope.identity, searchParams)), scope.clients);
      // What another agent left from a program that is closed for this one: only that there is something.
      if (pathname === LEFT) return { ...body, waiting: body.waiting.filter(({ app }) => scope.prepared[app.id] === "open" || void closed[scope.prepared[app.id]]?.push(app.name)) };
      if (pathname !== PROPOSALS) return body;
      // What an agent took back is over for all of them. That it is still there says that its person had words of their own over it (oiksys.unsent.v1), and no agent hears of those.
      body.proposals = body.proposals.filter(({ parts }) => !parts.some(({ reason }) => reason === WITHDRAWN));
      // The page is not told which connection prepared each one.
      const mine = new Set((await this.reads.context.db.query("SELECT id FROM oiksys_proposals WHERE person_id=$1 AND connection_id=$2", [given.person_id, given.connection_id])).map(({ id }) => id));
      const stateOf = ({ id, operation }) => toldIn(scope, operation.split(".")[0], operation, mine.has(id));
      for (const one of body.proposals) if (stateOf(one) !== "open") closed[stateOf(one)]?.push(programs.get(one.operation.split(".")[0])?.label ?? T.agentHome.program);
      const seen = body.proposals.filter(one => stateOf(one) === "open").map(one => forAgent(scope, one)), { told, theirs } = await this.#tells(given.person_id, seen, scope.known);
      const open = seen.map(one => (!ofNobody(one) && theirs.has(one.id) ? { ...one, subject: null, words: undefined } : one));
      for (const one of open) names.set(one.id, { ...one, told: told.get(one.id), mine: mine.has(one.id) });
      return { proposals: open };
    };
    const now = () => new Date(this.now()), { sources } = homeReads({ data: { ...data, sources: data.sources.filter(id => !outside.includes(id) && !shut.includes(id) && itsOwn(id)) }, read, pages: PAGES, store: null });
    // Nobody is looking at a page, so what comes late goes to its place.
    const home = createHome({ sources: Object.fromEntries(Object.entries(sources).map(([id, ask]) => [id, async (...from) => { try { return await ask(...from); } catch (error) { this.#broke(id, error); throw error; } }])), address: { search: () => "" }, timeZone: this.timeZone, calm: () => true, now, pause: () => new Promise(done => { setTimeout(done, this.wakes); }) });
    let became = null, timer;
    const both = Promise.all([home.start(), this.#became(given, scope, closed).then(found => { became = found; }, error => { this.#broke("became", error); })]);
    await Promise.race([both, new Promise(done => { timer = setTimeout(done, this.limit); })]).finally(() => clearTimeout(timer));
    const words = homeWords({ data, timeZone: this.timeZone, now }), lacks = home.lacks(), state = Object.entries(home.state().sources);
    // An application that this person has and that is not in their page: who may read it could not be known.
    const unread = data.sources.includes("requests") ? scope.apps.filter(({ op }) => op.app.menu && !items.some(({ home: at }) => at === op.path)).map(({ op }) => op.app.label) : [];
    return { beside: scope.beside, lists: home.lists(), recent: home.recent(), beyond: home.beyond().mine, words, became, names, closed: { ...closed, not_allowed: [...closed.not_allowed, ...(shut.length ? [T.agentSearch.known] : [])], not_offered: [...closed.not_offered, ...words.sourceNames(outside)] },
      failed: [...words.sourceNames([...lacks.missing, ...state.filter(([, { kind }]) => kind === "loading").map(([id]) => id)]), ...unread, ...(became ? [] : [T.agentHome.became])],
      partial: words.sourceNames([...lacks.partial, ...lacks.more.map(({ id }) => id), ...home.lacking()]) };
  }

  /** Read the welcome under the final permission lock, after any slow application. The agent has only the work the
   * application already gave Inicio. Its pass cannot open a separate work block on the client's page. */
  async #welcome(tx, scope, data, day, recent, known) {
    const all = givenOf(scope.clients).sort(byName);
    const { context } = this.reads, { roles } = context.permissions, { identity } = scope;
    const first = await arrivalIn(tx, { roles, membership: roles.membership, now: this.now, clients: () => all, requests: this.requests }, identity);
    if (!first) return null;
    const welcome = { ...only({ invited_by: first.invited.by?.name }),
      guide: { title: E.firstDay.title, url: data.guides ? FIRST_DAY_GUIDE : PAGES.guias + "?abrir=primer-dia" } };
    if (first.before_clients) {
      const { givers, sent } = first.before_clients, office = scope.clients.find(one => isCompany(one.name));
      return { ...welcome, clients: [], more: 0, team: givers.slice(0, 2).map(name => ({ name, line: F.gives })),
        request: { url: PAGES.home, state: sent ? "sent" : data.can?.includes("problems") ? "ready" : "copy" },
        ...(office ? { office: { id: office.id, name: office.name, url: clientPageOf(office.id, PAGES.clients) } } : {}) };
    }
    const { askable, ask, given } = first, able = new Set(askable.map(one => one.id)), by = new Map(given.map(one => [one.client, one.by?.name]));
    const clients = inFront(all, day), texts = new Map(), works = new Map(), timeZone = this.timeZone, now = new Date(this.now());
    for (const { id } of clients) works.set(id, recent.filter(one => one.client?.id === id).map(one => ({ ...one, since: one.at, done: true })));
    if (scope.known) {
      for (const { id } of clients) if (scope.contextClients.has(id)) texts.set(id, confirmedOf({ texts: (await context.texts(tx, id)).map(one => one.view) }));
      // As on the page, the name in an old note alone is no sign that its author still works here.
      const authors = [...texts.values()].flat().flatMap(one => [one.by, one.wrote]);
      const photos = await photosOf(tx, authors.map(person => person.id));
      for (const person of authors) { person.name = readable(person.name); person.photo = photos.get(person.id); }
    }
    const clock = new Intl.DateTimeFormat("sv-SE", { timeZone, hour: "2-digit", minute: "2-digit" }).format(now);
    const team = teamOf({ clients, today: day, works, texts, ask, here: person => able.has(person.id) || Boolean(person.photo), askable, me: identity.id, now, clock, timeZone });
    for (const { text, client } of team) if (text) known.push({ client, id: text.id, version: text.version });
    return { ...welcome, clients: clients.map(({ id, name }) => only({ id, name, by: by.get(id), url: clientPageOf(id, PAGES.clients) })),
      more: all.length - clients.length, team: team.map(({ person, line }) => ({ name: person.name, line })) };
  }

  async look(given) {
    if (!this.may(given.person_id)) fail(429, "try_later");
    return (await this.#read(given, true)).result;
  }

  // A page is not an agent call. It must neither spend the agent's quota nor
  // create a receipt. Use the same permissions, words, order and response size.
  async forPage(given, visible) {
    if (!this.mayPrint(given.person_id)) fail(429, "try_later");
    const { result, waits, dayTruncated } = await this.#read(given, false);
    if (Buffer.byteLength(JSON.stringify(result)) > 500_000) fail(503, "unavailable");
    const show = client => !client || visible.has(client.id);
    const items = result.waits.flatMap(({ title, from, client, says, wrote, checked, withdrawn, for_day }, i) => {
      if (!show(client)) return [];
      // Only a change request quoted on the row, never the body of a letter or a proposal.
      const back = waits[i].shows?.back;
      const quote = back && wrote?.some(one => one.text === back) ? I.words(back) : "";
      return [{ title, from, client: client?.name ?? "", for_day: for_day ?? null,
        says: [(says ?? client?.name ?? "") + quote, checked].filter(Boolean).join(" · "), withdrawn: Boolean(withdrawn) }];
    });
    const day = result.day.flatMap(({ time, title, client, past }) =>
      show(client) ? [{ time, title, client: client?.name ?? "", past: Boolean(past) }] : []);
    const incomplete = result.more > 0 || items.length !== result.waits.length || day.length !== result.day.length || dayTruncated ||
      [result.failed, result.partial, result.disabled, result.not_allowed, result.not_offered].some(list => list.length);
    return { today: result.today, items, day, incomplete };
  }

  async #read(given, record) {
    const before = await this.held(given, (_, scope) => scope), { data } = await this.page(before.identity) ?? hidden(), seen = await this.#inicio(given, before, data);
    const { lists, words, became, names } = seen, today = localDay(new Date(this.now()), this.timeZone), all = listed(lists, "mine"), count = countOf(lists) + seen.beyond, waits = all.slice(0, MOST.waits);
    const at = (one, view = "mine") => PAGES.home + addressOf("", { view, open: one.key }), clientOf = ({ client }) => (client?.name ? only({ id: client.id, name: client.name }) : null);
    const letterTo = list => contactOf(list, before.known), which = one => (!one ? {} : one.told ? { about: one.told.title, says: one.told.says, wrote: one.told.wrote, checked: one.told.checked } : { about: ofNobody(one) ? "" : one.subject });
    // By this name its own agent changes it or takes it back (oiksys.proposals.v1), only while nobody has said yes: what the provider of a mailbox asks comes after one.
    const change = id => { const { mine, state, parts } = names.get(id) ?? {}; return mine && state === "prepared" && !parts[0].question ? id : undefined; };
    // To write it again, in another conversation, it has to have the whole of what it wrote: «más corto» of a letter that it sees by its first words would lose the rest.
    const written = ({ id }) => { const one = change(id) && names.get(id); return one && one.subject !== null && !one.parts[0].letter?.why && (one.told || !ofNobody(one)) ? one.parts[0].text : null; };
    const line = (one, view) => {
      const letter = one.list?.parts[0].letter, own = Boolean(one.list) && ofNobody(one.list), { told, purpose } = names.get(one.id) ?? {}, says = own ? told?.says : words.toldOf(one), said = words.talkOf(one);
      return only({ title: own ? told?.title || purpose || labelOf(one) : nameOf(one), says, asks: isGone(one) || one.left ? "" : said.filter(({ text, quote }) => text && !quote && text !== says).map(({ text }) => text).join(" · "), from: labelOf(one), client: clientOf(one), for_day: one.due, late: one.urgency === "late", urgent: one.urgent, withdrawn: isGone(one),
        wrote: [...said.filter(({ quote }) => quote).map(({ person, quote, small }) => only({ by: person?.name, text: quote, when: small })), ...(told?.wrote ?? [])], text: written(one) || (one.shows?.picture ? "" : cut(one.body, MOST.text)), since: words.since(one.shows?.since ?? one.at), by_agent: names.get(one.id)?.program ?? one.proposal?.program ?? one.left?.program, change: change(one.id), checked: one.left?.check || told?.checked,
        // A letter that can only be discarded says so while it waits, and names nobody.
        ...(one.list ? { why: letter?.why ? whyIn(kindOf(one.list.operation), letter.why) : "", ...this.#ending({ operation: one.list.operation, personal: ofNobody(one.list), program: one.list.leaves, parts: one.list.parts }) } : {}), url: at(one, view) });
    };
    const date = one => only({ time: one.shows.hour, title: nameOf(one), ...(one.due === today ? {} : { for_day: one.due }), client: clientOf(one), noted_by: notedBy(one, data.person)?.name, past: one.urgency === "past", text: cut(one.body, MOST.text), url: at(one) });
    const appointments = ofDay(lists, today).sort((a, b) => (a.shows.hour < b.shows.hour ? -1 : 1));
    const day = appointments.slice(0, MOST.day), next = lists.coming.filter(({ due }) => due > today).slice(0, MOST.next), notices = lists.arrived.filter(({ source, reply }) => source !== "changes" && !reply).slice(0, MOST.notices), replies = lists.replies.slice(0, MOST.notices);
    const out = [...replies, ...waits, ...day, ...next, ...notices];
    const arrival = await this.held(given, async (tx, after) => {
      // It is only for whoever may still read it. With anything changed meanwhile, it is asked for again.
      if (after.mark !== before.mark) fail(503, "unavailable");
      this.reads.check({ given });
      if (!record) return;
      const known = out.filter(({ source, client }) => ["unconfirmed", "context"].includes(source) && client?.id).map(({ id, version: which, client }) => ({ client: client.id, id, version: which }));
      const first = calmFor(lists, data.person, seen.beyond) ? await this.#welcome(tx, after, data, day, seen.recent, known) : null;
      await this.record(tx, given, [first?.office?.id, ...(first?.clients ?? []).map(one => one.id), ...out.flatMap(({ client, list }) => [client?.id, letterTo(list)?.client.id, ...(list?.parts ?? []).map(part => part.client?.id)]), ...(became?.rows ?? []).flatMap(({ id, clients = [] }) => [letterTo(names.get(id))?.client.id, ...clients.map(one => one.id)])], known);
      return first;
    });
    this.reads.check({ given });
    // As over the list of the page: who answered, and what was asked.
    const answers = replies.map(one => only({ title: one.reply, says: one.title, from: labelOf(one), client: clientOf(one), since: words.since(one.at), url: at(one) }));
    const once = list => [...new Set(list)], noun = this.reads.noun();
    const result = { schema_version: AGENT_HOME_SCHEMA, today, ...only({ arrival, answers }), count, waits: waits.map(one => line(one)), more: Math.max(0, count - waits.filter(one => !isGone(one)).length), day: day.map(date), next: next.map(date), notices: notices.map(one => line(one, "arrived")),
      prepared: (became?.rows ?? []).map(({ id, ...one }) => ({ ...one, ...only({ ...which(names.get(id)), change: change(id) }) })), prepared_more: became?.more ?? 0,
      failed: once(seen.failed), partial: once(seen.partial), disabled: once(seen.closed.disabled), not_allowed: once(seen.closed.not_allowed), not_offered: once(seen.closed.not_offered), ...(seen.beside.length ? { outside: seen.beside } : {}), ...(noun ? { client_noun: noun } : {}) };
    return { result, waits, dayTruncated: appointments.length > day.length };
  }
}
