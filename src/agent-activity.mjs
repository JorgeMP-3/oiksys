// What was done, for an agent of whoever administers (oiksys.agent-activity.v1). Read the same records as the pages.
// Nothing from a personal feed, no proposal bodies, no messages, and no people totals.
import { clientPageOf } from "../public/_frame/v1/client-id.js";
import { activityVerb, awaitingApproval } from "../public/_frame/v1/es-client-readers.js";
import { sentenceOf } from "../public/_frame/v1/admin-record.js";
import { readsOf } from "../public/_frame/v1/agent-reads.js";
import { fold } from "../public/_frame/v1/search-words.js";
import { told, whatOf } from "../public/_frame/v1/agent-record.js";
import PAGES from "../public/_frame/v1/pages.js";
import { AgentLook, hidden } from "./agent-look.mjs";
import { ACTIVITY, programState, requireProgram } from "./agent-programs.mjs";
import { answerOf, clientCalled, exact, realDay } from "./app-read-schema.mjs";
import { version } from "./app-reads.mjs";
import { auditLog } from "./audit-log.mjs";
import { fail, invalid, iso } from "./context.mjs";
import { APPS, INSTALLED } from "./modules.mjs";
import { peopleOf } from "./people.mjs";
import { KIND } from "./requests.mjs";
import { UUID } from "./roles.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";
import T from "./es.mjs";

const words = T.activity, DAY = 86400_000, MAX = 50, WAIT = 9_000, LOG = "/equipo/?ver=registro";
const SOURCES = ["campaigns", "appointments", "plane-tasks"];
const nameOf = app => app.id === "plane-tasks" ? words.tasks : app.label;
const bad = () => fail(503, "unavailable");
const day = value => realDay(value) && value.startsWith("20");
const text = (value, max) => typeof value === "string" && value.trim() && value.length <= max;
const within = ({ start, end }, at) => at >= start && at < end;
const newest = (a, b) => b.at - a.at;

/** Both dates are inclusive. Move by calendar days here, and let the database convert each midnight separately. */
export function activityDates(filter, today) {
  if (!filter || typeof filter !== "object" || Array.isArray(filter) || Object.keys(filter).some(key =>
    !["period", "from_date", "to_date", "client", "other_agents", "limit", "request_words"].includes(key))) invalid();
  const { period, from_date: from, to_date: to, client, other_agents: others = false, limit = MAX } = filter;
  if (filter.request_words !== undefined && typeof filter.request_words !== "boolean" || typeof others !== "boolean" || !Number.isInteger(limit) || limit < 1 || limit > MAX ||
      client !== undefined && (!text(client, 200) || /[\p{Cc}\p{Cf}]/u.test(client))) invalid();
  if (from !== undefined || to !== undefined) {
    if (period !== undefined || !day(from) || !day(to) || from > to) invalid();
    return { from, to, others, limit };
  }
  if (period === "yesterday") {
    const yesterday = iso(Date.parse(today) - DAY).slice(0, 10);
    return { from: yesterday, to: yesterday, others, limit };
  }
  if (period === "week") {
    const monday = Date.parse(today) - (new Date(today).getUTCDay() + 6) % 7 * DAY;
    return { from: iso(monday).slice(0, 10), to: iso(monday + 6 * DAY).slice(0, 10), others, limit };
  }
  if (period !== undefined && period !== "today") invalid();
  return { from: today, to: today, others, limit };
}

async function midnights(tx, { from, to }, zone) {
  const [row] = await tx.query(`SELECT (extract(epoch FROM ($1::date::timestamp AT TIME ZONE $3)) * 1000)::bigint AS start,
    (extract(epoch FROM (($2::date + 1)::timestamp AT TIME ZONE $3)) * 1000)::bigint AS ending`, [from, to, zone]);
  return { start: row.start, end: row.ending };
}

// The register's words, without the detail of a setting or permission, a list of clients or any count of people.
const labels = { who: (person, unknown = words.unknown) => person?.display_name || unknown, permits: { apps: APPS, tools: [], agentList: [] },
  roleName: role => role || "", verb: (_, action) => action, scope: () => "" };
async function registry(tx, { clients, client }, range) {
  const page = await auditLog(tx, { limit: MAX, activity: { ...range, clients: clients.map(one => one.id), only: Boolean(client) } });
  return { omitted: page.total - page.entries.reduce((sum, one) => sum + one.entries, 0), lines: page.entries.map(one => {
    if (one.entries > 1) return { section: "administration", at: one.at, action: words.register[one.kind] ?? words.audit, count: one.entries, url: LOG };
    const { text: action } = sentenceOf(one.kind === "permiso" ? { ...one, before: null, after: null } : one, labels);
    return { section: "administration", at: one.at, action, ...(one.client && { client: one.client }), url: LOG };
  }) };
}

/** Registration times belong to one proposal. A later result must not turn yesterday's preparation into yesterday's delivery. */
function outcome(row, range) {
  const inside = time => time && within(range, Date.parse(time));
  const last = inside(row.at), yes = inside(row.yes), prepared = inside(row.prepared);
  if (!last && !yes && !prepared) return null;
  const state = last ? row.state : yes ? "doing" : "waiting";
  if (state === "discarded") return { discarded: true };
  const section = state === "waiting" || state === "doing" ? "waiting" : ["done", "partly"].includes(state) ? "work" : "unfulfilled";
  let action = words.result[state];
  if (state === "waiting") action = last && row.yes ? words.again : row.changed ? words.changed : words.prepared;
  if (state === "withdrawn" && row.taken) action = words.taken;
  if (!last && yes) action = words.approved;
  const clients = row.clients.map(({ id, name, things, made, unknown }) => {
    if (row.clients.length === 1 || state !== "partly") return { id, name };
    const part = made === things ? "done" : made ? "partly" : unknown ? "unknown" : "refused";
    return { id, name, action: words.result[part] };
  });
  return { section, at: Date.parse(last ? row.at : yes ? row.yes : row.prepared),
    ...(clients.length === 1 ? { client: clients[0] } : { clients }), title: whatOf(row), action,
    ...(prepared && { prepared_at: row.prepared }), ...(yes && { approved_at: row.yes }),
    ...(last && told(row).result.what === "off" && { reason: words.off }) };
}

/** Registro already joins by proposal ID and limits the title and outcome to visible parts. Keep that unit of work. */
function agentsOf(page, person, others, range, first) {
  const all = readsOf({ status: 200, body: page });
  if (all.kind !== "ready" || page.personal) bad();
  const lines = [];
  let discarded = 0;
  const agent = row => ({ by: row.person.name || null, agent: row.agent.program, url: LOG + "&abre=agentes:" + encodeURIComponent(row.agent.id) });
  function consultation(row, clients, action, title) {
    if (row.person.id === person || !within(range, Date.parse(row.at))) return;
    for (const { id, name } of clients) lines.push({ section: "consultations", at: Date.parse(row.at), client: { id, name },
      action, ...(title && { title }), ...agent(row) });
  }
  if (others) {
    for (const row of all.lines) consultation(row, [row.client], [row.known && words.read, row.questions && words.questions].filter(Boolean).join(" · "));
    for (const row of all.asked.lines) consultation(row, row.clients, words.consulted, row.app.name);
  }
  for (const row of all.changes.lines) {
    if (others && row.person.id === person) continue;
    const line = outcome(row, range);
    if (line?.discarded) discarded++;
    else if (line) lines.push({ ...agent(row), ...line });
  }
  const short = list => list.total > list.lines.length;
  return { lines, discarded, partial: range.from < first || short(all.changes) || others && (short(all) || short(all.asked)) };
}

function requestsOf(body, range) {
  const lines = [];
  for (const row of [...body.mine, ...body.to_answer]) {
    const inside = event => event && within(range, Date.parse(event.at));
    const answered = inside(row.answered), said = inside(row.last);
    const latest = answered ? row.answered : said ? row.last : { at: row.asked_at, by: row.asked_by };
    if (!inside(latest)) continue;
    const reply = answered && row.answered.text_id ? { client: row.client.id, id: row.answered.text_id, version: row.answered.version } : null;
    lines.push({ section: answered ? "work" : "waiting", at: Date.parse(latest.at), action: answered ? words.answered : said ? words.said : words.asked,
      by: latest.by.display_name || null, client: row.client, area: row.area.name, asked_by: row.asked_by.display_name || null,
      url: clientPageOf(row.client.id, PAGES.clients), request: row.id, reply });
  }
  return { lines, partial: Boolean(body.more_mine || body.more_to_answer) };
}

/** Exclude just the versions that answered listed requests before counting or cutting the page. */
async function textsOf(tx, context, person, clients, range, answers) {
  const names = new Map(clients.map(one => [one.id, one]));
  const rows = await context.activity(tx, person, [...names.keys()], range, MAX, answers);
  const who = await context.people(tx, rows.flatMap(row => [row.author, row.writer]));
  return { omitted: (rows[0]?.total ?? 0) - rows.length, lines: rows.map(row => ({
    section: row.confirmed ? "work" : "waiting", at: row.at, action: row.confirmed ? words.confirmed : words.wrote,
    title: row.title, client: names.get(row.client_id), ...(row.writer && { written_by: who(row.writer).display_name || null }),
    by: who(row.author).display_name || null, url: clientPageOf(row.client_id, PAGES.clients, row),
    ref: { client: row.client_id, id: row.id, version: row.version } })) };
}

const sections = ["work", "waiting", "unfulfilled", "consultations", "administration"];
const order = (a, b) => sections.indexOf(a.section) - sections.indexOf(b.section) || newest(a, b);

/** Never reprint a reference to a hidden client, even when it occurs in the middle of a visible question. Test before clipping. */
async function excerpts(tx, readable) {
  const hidden = await tx.query("SELECT id, name FROM oiksys_clients WHERE state <> 'active' OR NOT (id = ANY($1))", [readable]);
  const normalized = value => " " + fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const names = hidden.flatMap(one => [normalized(one.id), normalized(one.name)]);
  return value => {
    const whole = normalized(value);
    if (names.some(name => whole.includes(name))) return null;
    const chars = Array.from(value.replace(/\s+/gu, " ").trim());
    return chars.length > 180 ? chars.slice(0, 179).join("") + "…" : chars.join("");
  };
}

/** Accept only the fields of the requested program, clients and window. Build every link here. */
function applicationLines({ op, clients }, body, range) {
  const tasks = op.dueno === "plane-tasks", visits = op.dueno === "appointments", allowed = new Map(clients.map(one => [one.id, one]));
  if (!exact(body, ["operation", "items", "more", "partial", ...tasks ? ["unread"] : []]) || body.operation !== op.id ||
      !Array.isArray(body.items) || body.items.length > 100 || typeof body.more !== "boolean" || typeof body.partial !== "boolean") bad();
  if (tasks && (!Array.isArray(body.unread) || body.partial !== Boolean(body.unread.length) || body.unread.some(id => !allowed.has(id)))) bad();
  const lines = body.items.map(row => {
    if (!exact(row, ["id", "title", "client", "at", ...tasks ? ["assignees", "short"] : visits ? ["by", "action", "due"] : ["by", "action"]])
        || !allowed.has(row.client) || !Number.isSafeInteger(row.at) || !within(range, row.at) || !text(row.title, 2048)) bad();
    const { id, name, project } = allowed.get(row.client), line = { at: row.at, title: row.title, client: { id, name } };
    if (tasks) {
      if (!project || !text(row.id, 80) || !row.id.startsWith(project + ".") || !UUID.test(row.id.slice(project.length + 1)) ||
          !text(row.short, 200) || !Array.isArray(row.assignees) || row.assignees.some(value => !text(value, 300))) bad();
      return { ...line, action: words.finished, assigned_to: row.assignees, url: op.app.outside + "/browse/" + encodeURIComponent(row.short) + "/" };
    }
    const action = activityVerb(row.action, visits);
    if (!UUID.test(row.id) || !UUID.test(row.by) || !action || visits && !realDay(row.due)) bad();
    return { ...line, action, author: row.by, ...(visits && { for_day: row.due }), ...(awaitingApproval(row.action) && { section: "waiting" }),
      url: "/" + op.app.path + "/?item=" + encodeURIComponent(row.id) };
  });
  return { lines, more: body.more, partial: body.partial, unread: body.unread?.map(id => allowed.get(id).name) };
}

export class AgentActivity extends AgentLook {
  constructor(reads, { did, requests, membership, timeZone }) {
    super(reads, { id: ACTIVITY + ".read@1", dueno: ACTIVITY, purpose: words.purpose });
    Object.assign(this, { did, requests, membership, timeZone, may: searchRateLimit(reads.context.now, 0.5) });
  }

  async scope(tx, given, { areas }) {
    const person = given.person_id;
    if (!await this.administers(tx, person)) fail(403, "admin_required");
    const { who, grants } = await this.allowed(tx, given), gate = await requireProgram(tx, ACTIVITY);
    const all = await this.clients(tx, person), name = given.filter.client;
    const client = name === undefined ? null : clientCalled(all, name, { part: true }) ?? fail(404, "not_found", { reason: "no_client" });
    const clients = client ? [client] : all, known = ["read", "write"].includes(areas.context), apps = [], disabled = [], absent = [];
    if (!given.filter.other_agents) for (const id of SOURCES) {
      const app = INSTALLED.get(id);
      if (!app || !who.permisos[id]?.leer) continue;
      const visible = (await this.clients(tx, person, id)).filter(one => !client || one.id === client.id);
      if (!visible.length) continue;
      const op = this.reads.activitySources.get(id), state = await programState(tx, id);
      if (!op) absent.push(nameOf(app));
      else if (!state.enabled) disabled.push(nameOf(app));
      else apps.push({ op, clients: visible, programVersion: state.version });
    }
    const identity = { id: person, is_guest: false, can_manage_roles: true };
    // The connector checks effective permission for my_requests. Independently require both consents on this live connection.
    const requestWords = given.filter.request_words === true && areas.context === "write" && areas.mcp === "write";
    return { clients, client, identity, apps, gate, known, requestWords, disabled, absent, mark: version([gate, who.role, who.permisos, grants, clients, known, requestWords,
      disabled, absent, apps.map(({ op, clients, programVersion }) => [op.stamp, clients, programVersion])]) };
  }

  async application(given, before, one, range) {
    const { op, programVersion, clients } = one;
    const access = async tx => {
      if (!await this.administers(tx, given.person_id)) hidden();
      await this.allowed(tx, given);
      await requireProgram(tx, ACTIVITY, before.gate);
      // AppReads.current checks the signed client and project set and the application's switch.
      const current = await this.clients(tx, given.person_id, op.dueno);
      return before.client ? current.filter(row => row.id === before.client.id) : current;
    };
    const call = { given, op, programVersion, access, asks: { start: range.start, end: range.end } };
    const result = await this.reads.ask(call, clients, op.url, null, async response => applicationLines(one, await answerOf(response), range), WAIT);
    const ids = [...new Set(result.lines.map(row => row.author).filter(Boolean))];
    if (ids.length) {
      const { people } = await this.turn(() => peopleOf(this.reads.context.db, this.membership, ids));
      const names = new Map(people.map(one => [one.id, one.name]));
      result.lines = result.lines.map(({ author, ...line }) => ({ ...line, by: names.get(author) ?? null }));
    }
    return result;
  }

  /** Reopen just the requests that made the cut, with the same checks and read records as my_requests(id). Never use a later edit as the answer. */
  async quote(tx, given, lines) {
    if (!lines.length) return;
    const { context } = this.reads, me = { id: given.person_id, owner: false, agent: given };
    const brief = await excerpts(tx, await context.reads(tx, me.id));
    for (const line of lines) {
      const { row } = await this.requests.open(tx, me, line.request);
      if (row.kind !== KIND || row.client_id !== line.client.id) bad();
      const question = brief(row.question);
      if (question) line.question = question;
      const ref = line.reply;
      if (ref && ref.id === row.text_id && ref.version === row.text_version) {
        const [text] = await context.texts(tx, ref.client, ref.id);
        const same = [text?.view, text?.view.last_confirmed].find(version => version?.version === ref.version);
        const answer = same && brief(same.text);
        if (answer) Object.assign(line, { answer, ref, url: clientPageOf(ref.client, PAGES.clients, ref) });
      }
      if (line.question || line.answer) await this.requests.log(tx, me, line.request, "read");
    }
  }

  async look(given) {
    const { context } = this.reads, now = context.now(), dates = activityDates(given.filter, context.day(now));
    if (!this.may(given.person_id)) fail(429, "try_later");
    const before = await this.held(given, async (tx, scope) => ({ ...scope, range: { ...dates, ...await midnights(tx, dates, this.timeZone) } }));
    const { identity, client, clients, range, known, disabled, absent } = before, only = client?.id ?? null;
    const failed = [], partial = [], closed = [], work = [], lines = [];
    const omitted = new Map(), incomplete = new Set();
    let discarded;
    const skip = (name, count) => omitted.set(name, (omitted.get(name) ?? 0) + count);
    const readSource = async (name, read) => {
      try {
        const result = await read();
        if (result.partial) partial.push(result.unread?.length ? name + " · " + result.unread.join(", ") : name);
        if (result.discarded !== undefined) discarded = result.discarded;
        if (result.omitted) skip(name, result.omitted);
        if (result.more) { incomplete.add(name); skip(name, 1); }
        for (const row of result.lines) lines.push({ section: "work", source: name, ...row });
        return result.lines;
      } catch { failed.push(name); return []; }
    };
    const source = (name, read) => {
      const task = readSource(name, read);
      work.push(task);
      return task;
    };
    const snapshot = read => this.turn(() => context.permissions.snapshot(read));
    source(words.agents, async () => agentsOf(await this.turn(() => this.did.everybody(identity, { client: only, agent: null })), identity.id, dates.others, range, this.did.days().first));
    if (!dates.others) {
      source(words.audit, () => snapshot(tx => registry(tx, before, range)));
      if (known) {
        const questions = source(words.requests, async () => requestsOf(await this.turn(() => this.requests.list(identity, { client: only }, { answerVersion: true })), range));
        source(words.context, async () => {
          const answers = (await questions).flatMap(row => row.reply ?? []);
          return snapshot(tx => textsOf(tx, context, identity.id, clients, range, answers));
        });
      } else if (clients.length) closed.push(words.context, words.requests);
      for (const one of before.apps) source(nameOf(one.op.app), () => this.application(given, before, one, range));
    }
    await Promise.all(work);
    const ordered = lines.sort(order);
    const shown = ordered.slice(0, dates.limit);
    for (const row of ordered.slice(dates.limit)) skip(row.source, row.count ?? 1);
    const included = shown.flatMap(row => row.clients ?? (row.client ? [row.client] : []));
    await this.held(given, async (tx, after) => {
      if (after.mark !== before.mark || included.some(row => !clients.some(c => c.id === row.id && c.name === row.name))) bad();
      this.reads.check({ given });
      if (after.requestWords) await this.quote(tx, given, shown.filter(row => row.request));
      await this.record(tx, given, included.map(row => row.id), shown.flatMap(row => row.ref ?? []));
    });
    this.reads.check({ given });
    const noun = this.reads.noun();
    return { schema_version: "oiksys.agent-activity.v1", from_date: dates.from, to_date: dates.to, time_zone: this.timeZone,
      ...(client && { client }), ...(noun && { client_noun: noun }), more: omitted.size > 0, failed, partial, disabled,
      ...(discarded && { discarded: { count: discarded, url: LOG } }),
      omitted: Array.from(omitted, ([source, count]) => ({ source, count, ...(incomplete.has(source) && { at_least: true }) })),
      not_allowed: closed, not_offered: absent, lines: shown.map(({ ref, request, reply, at, ...line }) => ({ ...line, at: iso(at) })) };
  }
}
