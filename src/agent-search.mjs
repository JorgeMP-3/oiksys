// The agent of a person finds what that person finds (oiksys.agent-search.v1): the search of the portal (search.mjs) and what each application finds, with
// the permissions of that moment. What is left out for being of a client that they do not see is never said, nor that there is something.
import { foundOf } from "../public/_frame/v1/application-work.js";
import { isCompany } from "../public/_frame/v1/known-topics.js";
import { askedOf } from "../public/_frame/v1/search-asked.js";
import { orderOf, seen } from "../public/_frame/v1/search-words.js";
import { AgentLook, hidden } from "./agent-look.mjs";
import { PORTAL, programs, requireProgram } from "./agent-programs.mjs";
import { answerOf } from "./app-read-schema.mjs";
import { permitted, version } from "./app-reads.mjs";
import { fail, invalid } from "./context.mjs";
import T from "./es.mjs";
import { search, SEARCH_TIMEOUT_MS } from "./search.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";

export const AGENT_SEARCH_SCHEMA = "oiksys.agent-search.v1", SEARCH = PORTAL + ".search@1";
// How long an application has to answer, as the page gives it. How many more searches each person has each second, for all their agents, after ten.
const ANSWERS = 5_000, PER_SECOND = 0.5;
// What of a client goes with «Lo que sabemos»: its texts, who to call there, and its line.
const KNOWN = new Set(["contactos", "respuestas"]);
const KINDS = { cliente: "client", contacto: "contact", respuesta: "known", herramienta: "tool", persona: "person" }, SOURCES = { clientes: "clients", contactos: "contacts", respuestas: "known", herramientas: "tools", personas: "people" };
// Who to call before what is written, and the work between them, as the page puts it.
const FIRST = new Set(["clientes", "contactos"]);

/** What the search of the portal says, for an agent. `ref`, only for the record: which text or contact it is, and its version, that the address of a text says. */
function said({ tipo, id, version, titulo, asunto, contexto, telefono, cliente, anterior, administra, fuera, url }) {
  return { kind: KINDS[tipo], title: asunto ?? titulo, ...(contexto ? { text: contexto } : {}), ...(telefono ? { phone: telefono } : {}), ...(cliente ? { client: { id: cliente.id, name: cliente.nombre } } : {}),
    ...(anterior ? { before: true } : {}), ...(administra ? { administers: true } : {}), ...(fuera ? { left: true } : {}), url,
    ...(tipo === "respuesta" ? { ref: { id, version: Number(new URL(url, "http://portal").searchParams.get("version")) } } : tipo === "contacto" ? { ref: { id, version } } : {}) };
}
/** What an application found, as the page believes it: with one thing that is not right, or of a client that it was not asked for, nothing is believed. */
function foundIn(body, { app }, clients, words) {
  const names = new Map(clients.map(({ id, name }) => [id, name])), { found, more, incomplete } = foundOf(body, app), order = orderOf(seen(words)), by = ({ title, state }) => order(seen(title), seen([title, state].join(" ")));
  if (found.length > 10 || found.some(({ client }) => !names.has(client.id))) fail(503, "unavailable");
  return { more, partial: incomplete, found: found.sort((a, b) => by(b) - by(a)).map(({ title, client: { id }, state, due, shows, href }) => ({ kind: "work", app: app.label, title, client: { id, name: names.get(id) },
    ...(state ? { state } : {}), ...(due ? { for_day: due } : {}), ...(shows.hour ? { time: shows.hour } : {}), ...(shows.asks ? { asks: shows.asks } : {}), url: href })) };
}

export class AgentSearch extends AgentLook {
  /** `adapters()`: the sources of the search of the portal. `waits`: how long a `source` of the portal has, and an `application`. */
  constructor(reads, { adapters, now, waits }) {
    super(reads, { id: SEARCH, dueno: PORTAL, purpose: T.agentSearch.purpose });
    Object.assign(this, { adapters, waits: { source: SEARCH_TIMEOUT_MS, application: ANSWERS, ...waits }, may: searchRateLimit(now, PER_SECOND) });
  }

  /** Everything that decides what is found, and one text that is another when any of it changes. */
  async scope(tx, given, { areas }) {
    const person = given.person_id, { permissions } = this.reads.context, allowed = await this.allowed(tx, given), portal = await requireProgram(tx, PORTAL);
    const effective = await permissions.roles.effective({ id: person, is_guest: false }, tx), clients = await this.clients(tx, person), known = areas.context !== "none";
    const apps = [], disabled = [], closed = [], absent = [];
    for (const op of this.reads.searches.values()) {
      const { why, ...own } = await this.inside(tx, given, allowed, op);
      if (!why) apps.push({ op, ...own });
      else if (why !== "none") (why === "disabled" ? disabled : closed).push(programs.get(op.app.id).label);
    }
    // Its page finds things there, and nobody has told this agent how to look: that is said, or it would be taken for nothing.
    for (const one of this.reads.unsearched) if (permitted(allowed.who, one) && (await this.clients(tx, person, one.dueno)).length) absent.push(one.label);
    // Only where there is something to allow.
    const [read] = await permissions.reaches(person, [["context", "leer"]], tx), texts = new Set(clients.map(({ id }) => id).filter(id => read.has(id)));
    if (!known && texts.size) closed.push(T.agentSearch.known);
    // Where the company keeps how it works itself, only for whoever may read it there. Of two that are called so, nobody can tell which one is.
    const offices = known ? clients.filter(({ id, name }) => isCompany(name) && texts.has(id)) : [], office = offices.length === 1 ? offices[0] : null;
    const { who, grants } = allowed, tools = [...await permissions.allowedTools(person, tx)].sort();
    return { identity: { id: person, is_guest: false, ...effective }, clients, texts, tools: new Set(tools), known, office, apps, disabled, closed, absent,
      mark: version([who.role, who.permisos, effective, grants, portal, known, clients, tools, disabled, closed, absent, apps.map(({ op, clients, programVersion }) => [op.id, op.stamp, clients, programVersion])]) };
  }

  /** What one application finds. That it does not answer, or refuses, is said, and does not touch the rest. */
  async #ask(given, words, { op, clients, programVersion }) {
    const { url, cut } = askedOf(op.url, words, new Map(clients.map(({ id, name }) => [id, name])));
    // It asks the portal who it is for: the same is looked at again then, so what was taken away meanwhile closes it.
    const access = async tx => {
      const allowed = await this.allowed(tx, given);
      await requireProgram(tx, PORTAL);
      return (await this.inside(tx, given, allowed, op)).clients ?? hidden();
    };
    try {
      const { partial, ...found } = await this.reads.ask({ given, op, programVersion, access }, clients, url, null, async response => foundIn(await answerOf(response), op, clients, words), this.waits.application);
      return { label: op.app.label, partial: cut || partial, ...found };
    }
    catch { return { label: op.app.label, failed: true, found: [] }; }
  }

  async find(given) {
    const words = typeof given.words === "string" ? given.words.trim() : "";
    // Neither does an accent without its letter count: with nothing else there is nothing to look for, and the applications refuse it.
    if (seen(words).trim().length < 2 || words.length > 100 || /[\p{Cc}\p{Cf}]/u.test(words)) invalid();
    if (!this.may(given.person_id)) fail(429, "try_later");
    const before = await this.held(given, (_, scope) => scope), sources = this.adapters().filter(({ fuente }) => before.known || !KNOWN.has(fuente));
    const asking = { identity: before.identity, session: { tokens: { provider: "agent" }, planeIdentity: false }, query: words, only: new Set(before.clients.map(({ id }) => id)), texts: before.texts, usable: before.tools, named: !before.known };
    const [{ fuentes }, apps] = await Promise.all([this.turn(() => search(sources, asking, this.waits.source)), Promise.all(before.apps.map(app => this.#ask(given, words, app)))]);
    const rows = first => fuentes.filter(({ fuente }) => FIRST.has(fuente) === first).flatMap(({ resultados }) => resultados);
    const found = [...rows(true).map(said), ...apps.flatMap(one => one.found), ...rows(false).map(said)];
    await this.held(given, async (tx, after) => {
      // What was found is only for whoever may still find it. With anything changed meanwhile, it is asked for again.
      if (after.mark !== before.mark) fail(503, "unavailable");
      this.reads.check({ given });
      await this.record(tx, given, found.map(({ client }) => client?.id), found.filter(({ ref }) => ref).map(({ ref, client }) => ({ ...ref, client: client.id })));
    });
    this.reads.check({ given });
    const names = (state, key) => [...fuentes.filter(({ estado }) => estado === state).map(({ fuente }) => SOURCES[fuente]), ...apps.filter(one => one[key]).map(({ label }) => label)], noun = this.reads.noun();
    return { schema_version: AGENT_SEARCH_SCHEMA, found: found.map(({ ref, ...one }) => one), more: names("parcial", "more"), failed: names("error", "failed"), partial: names(null, "partial"),
      disabled: before.disabled, not_allowed: before.closed, not_offered: before.absent, ...(before.office ? { office: before.office } : {}), ...(noun ? { client_noun: noun } : {}) };
  }
}
