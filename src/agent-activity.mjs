// What was done, for an agent of whoever administers (oiksys.agent-activity.v1). Read the same records as the pages.
// Nothing from a personal feed, no proposal bodies, no messages, and no people totals.
import { clientPageOf } from "../public/_frame/v1/client-id.js";
import { activityVerb } from "../public/_frame/v1/es-client-readers.js";
import { sentenceOf } from "../public/_frame/v1/admin-record.js";
import { readsOf } from "../public/_frame/v1/agent-reads.js";
import { whatOf } from "../public/_frame/v1/agent-record.js";
import PAGES from "../public/_frame/v1/pages.js";
import { AgentLook, hidden } from "./agent-look.mjs";
import { ACTIVITY, programState, requireProgram } from "./agent-programs.mjs";
import { answerOf, clientCalled, exact, realDay } from "./app-read-schema.mjs";
import { version } from "./app-reads.mjs";
import { auditLog } from "./audit-log.mjs";
import { fail, invalid, iso } from "./context.mjs";
import { APPS, INSTALLED } from "./modules.mjs";
import { peopleOf } from "./people.mjs";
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
    !["period", "from_date", "to_date", "client", "other_agents", "limit"].includes(key))) invalid();
  const { period, from_date: from, to_date: to, client, other_agents: others = false, limit = 25 } = filter;
  if (typeof others !== "boolean" || !Number.isInteger(limit) || limit < 1 || limit > MAX ||
      client !== undefined && (!text(client, 200) || /[\p{Cc}\p{Cf}]/u.test(client))) invalid();
  if (from !== undefined || to !== undefined) {
    if (period !== undefined || !day(from) || !day(to) || from > to) invalid();
    return { from, to, others, limit };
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
  return { more: Boolean(page.next), lines: page.entries.map(one => {
    const { text: action } = sentenceOf(one.kind === "permiso" ? { ...one, before: null, after: null } : one, labels);
    return { at: one.at, action, ...(one.client && { client: one.client }), url: LOG };
  }) };
}

/** A consultation is evidence of asking, never that the agent found anything. A yes and the outcome are separate events. */
function agentsOf(page, person, others, range, first) {
  const all = readsOf({ status: 200, body: page });
  if (all.kind !== "ready" || page.personal) bad();
  const lines = [];
  function add(row, clients, at, action, title) {
    if (others && row.person.id === person || !within(range, Date.parse(at))) return;
    for (const { id, name } of clients) lines.push({ at: Date.parse(at), client: { id, name }, action, ...(title && { title }),
      by: row.person.name || null, agent: row.agent.program, url: LOG + "&abre=agentes:" + encodeURIComponent(row.agent.id) });
  }
  if (others) {
    for (const row of all.lines) add(row, [row.client], row.at, [row.known && words.read, row.questions && words.questions].filter(Boolean).join(" · "));
    for (const row of all.asked.lines) add(row, row.clients, row.at, words.consulted, row.app.name);
  }
  for (const row of all.changes.lines) {
    const title = whatOf(row);
    add(row, row.clients, row.prepared, row.changed ? words.changed : words.prepared, title);
    if (row.yes) add(row, row.clients, row.yes, words.approved, title);
    if (words.result[row.state]) for (const client of row.clients) {
      // A list may have gone through for one client and failed for another.
      const state = row.state !== "partly" ? row.state : client.made === client.things ? "done" : client.made ? "partly" : client.unknown ? "unknown" : "refused";
      add(row, [client], row.at, words.result[state], title);
    }
  }
  const short = list => list.total > list.lines.length;
  return { lines, partial: range.from < first || short(all.changes) || others && (short(all) || short(all.asked)) };
}

function requestsOf(body, range) {
  const lines = [];
  for (const row of [...body.mine, ...body.to_answer]) {
    const add = (action, at, person) => {
      if (within(range, Date.parse(at))) lines.push({ at: Date.parse(at), action, by: person.display_name || null, client: row.client,
        title: row.area.name, url: clientPageOf(row.client.id, PAGES.clients) });
    };
    add(words.asked, row.asked_at, row.asked_by);
    if (row.last) add(words.said, row.last.at, row.last.by);
    if (row.answered) add(words.answered, row.answered.at, row.answered.by);
  }
  return { lines, partial: Boolean(body.more_mine || body.more_to_answer) };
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
    return { ...line, action, author: row.by, ...(visits && { for_day: row.due }), url: "/" + op.app.path + "/?item=" + encodeURIComponent(row.id) };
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
    return { clients, client, identity, apps, gate, known, disabled, absent, mark: version([gate, who.role, who.permisos, grants, clients, known,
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

  async look(given) {
    const { context } = this.reads, now = context.now(), dates = activityDates(given.filter, context.day(now));
    if (!this.may(given.person_id)) fail(429, "try_later");
    const before = await this.held(given, async (tx, scope) => ({ ...scope, range: { ...dates, ...await midnights(tx, dates, this.timeZone) } }));
    const { identity, client, clients, range, known, disabled, absent } = before, only = client?.id ?? null;
    const failed = [], partial = [], closed = [], work = [], lines = [];
    let more = false;
    const source = (name, read) => work.push((async () => {
      try {
        const result = await read();
        if (result.partial) partial.push(result.unread?.length ? name + " · " + result.unread.join(", ") : name);
        if (result.more) more = true;
        for (const row of result.lines) lines.push({ source: name, ...row });
      } catch { failed.push(name); }
    })());
    const snapshot = read => this.turn(() => context.permissions.snapshot(read));
    source(words.agents, async () => agentsOf(await this.turn(() => this.did.everybody(identity, { client: only, agent: null })), identity.id, dates.others, range, this.did.days().first));
    if (!dates.others) {
      source(words.audit, () => snapshot(tx => registry(tx, before, range)));
      if (known) {
        source(words.context, () => snapshot(async tx => {
          const names = new Map(clients.map(one => [one.id, one]));
          const rows = await context.activity(tx, identity.id, [...names.keys()], range, MAX + 1), who = await context.people(tx, rows.map(row => row.author));
          return { lines: rows.map(row => ({ at: row.at, action: row.confirmed ? words.confirmed : words.wrote, title: row.title, client: names.get(row.client_id),
            by: who(row.author).display_name || null, url: clientPageOf(row.client_id, PAGES.clients, row), ref: { client: row.client_id, id: row.id, version: row.version } })) };
        }));
        source(words.requests, async () => requestsOf(await this.turn(() => this.requests.list(identity, { client: only })), range));
      } else if (clients.length) closed.push(words.context, words.requests);
      for (const one of before.apps) source(nameOf(one.op.app), () => this.application(given, before, one, range));
    }
    await Promise.all(work);
    // Give the work room even on a day when somebody set up a whole team at once.
    lines.sort((a, b) => Number(a.source === words.audit) - Number(b.source === words.audit) || newest(a, b));
    const shown = lines.slice(0, dates.limit);
    await this.held(given, async (tx, after) => {
      if (after.mark !== before.mark || shown.some(row => row.client && !clients.some(c => c.id === row.client.id && c.name === row.client.name))) bad();
      this.reads.check({ given });
      await this.record(tx, given, shown.map(row => row.client?.id), shown.flatMap(row => row.ref ?? []));
    });
    this.reads.check({ given });
    const noun = this.reads.noun();
    return { schema_version: "oiksys.agent-activity.v1", from_date: dates.from, to_date: dates.to, time_zone: this.timeZone,
      ...(client && { client }), ...(noun && { client_noun: noun }), more: more || lines.length > shown.length, failed, partial, disabled,
      not_allowed: closed, not_offered: absent, lines: shown.map(({ ref, at, ...line }) => ({ ...line, at: iso(at) })) };
  }
}
