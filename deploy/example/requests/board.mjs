import { randomUUID } from "node:crypto";

export class Rejection extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.body = { error: { code }, ...extra };
  }
}
function invalid() { throw new Rejection(400, "invalid_request"); }
export function deny() { throw new Rejection(403, "forbidden"); }
export function missing() { throw new Rejection(404, "not_found"); }

function string(value, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || value.includes("\0")) invalid();
  return value.trim();
}

const CHOICES = ["replaces", "confirms", "separate"];
export function validate(data, agent) {
  if (!data || typeof data !== "object" || Array.isArray(data)) invalid();
  const only = (...keys) => {
    if (Object.keys(data).some(key => key !== "action" && !keys.includes(key))) invalid();
  };
  const id = () => string(data.id, 80);
  const reply = () => ({ text: string(data.text, 4000), source: string(data.source, 300) });
  // What happens to the saved answer that the question cites: one of the three, and only a person says it.
  const replacement = () => {
    const [choice, second] = CHOICES.filter(key => data[key] !== undefined);
    if (!choice) return {};
    if (agent) deny();
    if (second || choice === "confirms" && (data.text !== undefined || data.source !== undefined)) invalid();
    return { [choice]: string(data[choice], 80) };
  };
  const { action, to, kind, due } = data;
  switch (action) {
    case "ask":
      only("client_id", "to", "kind", "subject", "text", "due", "previous_id");
      if (!["question", "assignment", "problem"].includes(kind)) invalid();
      if (due !== undefined && (typeof due !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(due)
        || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) invalid();
      return { action, client_id: string(data.client_id, 80), to: string(to, 80), kind, due: due ?? null,
        previous_id: data.previous_id === undefined ? null : string(data.previous_id, 80),
        subject: string(data.subject, 160), text: string(data.text, 4000) };
    case "search":
      if (data.id !== undefined) { only("id"); return { action, id: id() }; }
      only("q", "client_id");
      return { action, q: data.q === undefined || data.q === "" ? "" : string(data.q, 160),
        client_id: data.client_id === undefined ? null : string(data.client_id, 80) };
    case "pending":
      only();
      return { action };
    case "answer":
      if (data.feedback !== undefined) {
        only("id", "feedback");
        return { action, id: id(), feedback: string(data.feedback, 4000) };
      }
      only("id", "text", "source", ...CHOICES);
      return { action, id: id(), ...replacement(), ...(data.confirms === undefined ? reply() : {}) };
    case "acknowledge":
      if (agent) deny();
      only("id", "revision", "undo");
      if (data.revision !== undefined && !Number.isSafeInteger(data.revision)) invalid();
      if (data.undo !== undefined && typeof data.undo !== "boolean") invalid();
      return { action, id: id(), revision: data.revision ?? 1, undo: data.undo ?? false };
    case "close":
      only("id");
      return { action, id: id() };
    case "approve":
      if (agent) deny();
      only("id", "draft_id", "text", "source", ...CHOICES);
      return { action, id: id(), draft_id: string(data.draft_id, 80), ...replacement(), ...(data.text === undefined && data.source === undefined ? {} : reply()) };
    default: invalid();
  }
}

const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const latest = row => row.updated_at ?? row.closed_at ?? row.answer?.decision.created_at ?? row.draft?.created_at ?? row.created_at;
const needsHuman = row => row.rounds.length >= 2 && row.state !== "closed";
function requireHuman(row) {
  throw new Rejection(409, "human_required", { request_id: row.id });
}

// Revision numbers belong to a thread. Every reaffirmation of the same
// decision shares the decision object, even across threads and past rounds.
function confirmed(reply, revision) {
  return { revision, decision: { ...reply, last_confirmed_at: reply.created_at } };
}

// A thread that has already come back brings its rounds. Its last answer is the one still in force.
function initialThread(row) {
  const draft = reply => reply ? { ...reply, id: randomUUID() } : null;
  const rounds = (row.rounds ?? []).map((round, i) => ({ ...round, draft: draft(round.draft), answer: confirmed(round.answer, i + 1) }));
  return { ...row, draft: draft(row.draft), rounds, agent_rounds: rounds.length + (row.draft?.author.agent ? 1 : 0),
    answer: rounds.at(-1)?.answer ?? (row.answer ? confirmed(row.answer, 1) : null) };
}

function next(row) {
  return { open: "answer", waiting: "approve", answered: "close" }[row.state];
}

function allowed({ actor, grants }, row, action) {
  if (!grants[action]?.includes(row.client_id)) return false;
  switch (action) {
    case "answer": return row.to === actor.area && (actor.agent || grants.approve.includes(row.client_id));
    case "approve": return row.to === actor.area && !actor.agent;
    case "close": return row.requester.person_id === actor.person_id;
    default: return false;
  }
}

const summary = row => ({ id: row.id, subject: row.subject, answer: row.answer });
function conflict() { throw new Rejection(409, "conflict"); }

// A receipt is per person, including deliveries to their agent. Keep that
// audience across revisions, even after they acknowledge an earlier change.
function receipts() {
  const readers = new Map(), outstanding = new Map(), seen = new Map();
  return {
    delivered(row, person) {
      if (!row.answer || row.replaced_by) return;
      if (!readers.has(row.id)) readers.set(row.id, new Set());
      readers.get(row.id).add(person);
    },
    replace(old, updated) {
      const people = new Set(readers.get(old.id));
      people.add(old.requester.person_id);
      readers.set(updated.id, people);
      outstanding.delete(old.id);
      seen.delete(old.id);
      seen.set(updated.id, new Set());
      outstanding.set(updated.id, new Set(people));
      outstanding.get(updated.id).delete(updated.answer.decision.author.person_id);
    },
    pending(id, person) { return outstanding.get(id)?.has(person) === true; },
    acknowledge(id, person, undo) {
      const [from, to] = undo ? [seen, outstanding] : [outstanding, seen];
      if (!from.get(id)?.delete(person)) conflict();
      to.get(id).add(person);
    },
  };
}

// A single example process owns the threads. No awaits between checking
// the current revision, replacing it, issuing notices and charging quota.
export function createBoard({ rows: initial, guides, leads = {} }, areas, now = Date.now, spent = () => false) {
  const rows = new Map(initial.map(row => [row.id, initialThread(row)])), notices = receipts();
  // A decision has a single current answer, independent of how many
  // requesters are still waiting for a reply or have closed their threads.
  // Only questions about it are in its lineage: an order or a problem cites
  // an answer and is another matter, and so is a question once a person says so.
  const lineage = new Map(), currentIds = new Map();
  for (const row of rows.values()) if (row.answer) {
    lineage.set(row.id, row.id);
    currentIds.set(row.id, row.id);
  }
  const currentOf = row => rows.get(currentIds.get(lineage.get(row.id)));
  // A reaffirmed answer can be read in a thread that is no longer of its lineage.
  const inForce = decision => [...currentIds.values()].some(id => rows.get(id).answer?.decision === decision);
  const usage = new Map();
  const directory = Object.entries(areas).map(([id, area]) => ({ id, name: area.name }));

  // Whoever tells the story of the example follows its threads without being anybody. Never for an answer about a person.
  run.follow = (id, also = () => false) => [...rows.values()].filter(row => !row.sample
    && (lineage.has(id) && lineage.get(row.id) === lineage.get(id) || !row.answer && also(row))).at(-1) ?? null;
  run.notified = (id, person) => notices.pending(id, person);
  return run;

  function run(scope, command) {
    const { actor, clients, grants } = scope;
    const { action, id, client_id } = command;
    const date = now(), today = day.format(date), at = new Date(date).toISOString();
    const used = usage.get(actor.area);
    const limit = 20, remaining = used?.day === today ? used.remaining : limit;
    const quota = { day: today, limit, remaining: spent(actor.area) ? 0 : remaining };
    const result = { actor, quota };
    const visible = row => grants.leer.includes(row.client_id);
    function find(key) {
      const row = rows.get(key);
      if (!row || !visible(row)) missing();
      return row;
    }
    function previous(key, client, to) {
      const old = find(key);
      if (old.client_id !== client || old.to !== to) missing();
      if (!old.answer || currentOf(old)?.id !== key) conflict();
      return old;
    }
    function actionable(row) {
      return !(actor.agent && needsHuman(row)) && allowed(scope, row, next(row));
    }
    function view(row) {
      const review = allowed(scope, row, "approve") || actor.id === row.draft?.author.id;
      const current = currentOf(row);
      function validity(answer) {
        if (!answer) return null;
        const { decision, revision } = answer;
        const confirmedToday = day.format(new Date(decision.last_confirmed_at)) === today;
        const holds_today = inForce(decision) ? confirmedToday || null : false;
        return { ...decision, revision, holds_today };
      }
      // What it cites without being about it, as it is now.
      const old = rows.get(row.previous_id), cited = old && lineage.get(old.id) !== lineage.get(row.id) ? currentOf(old) : null;
      for (const read of [current, cited]) if (read) notices.delivered(read, actor.person_id);
      const about = other => other ? { ...summary(other), answer: validity(other.answer) } : null;
      const reference = about(current?.id === row.id ? null : current);
      return { ...row, answer: validity(row.answer), draft_by: row.draft?.author ?? null, draft: review ? row.draft : null,
        ...(row.replaces && { replaces: { ...row.replaces, answer: validity(row.replaces.answer) } }),
        reference, current: reference, cites: about(cited),
        needs_human: needsHuman(row), next_action: actionable(row) ? next(row) : null,
        rounds: row.rounds.map(round => ({ ...round, answer: validity(round.answer), draft_by: round.draft?.author ?? null,
          draft: review || round.draft?.author.id === actor.id ? round.draft : null })) };
    }

    function compose(row, command) {
      const source = command.source ?? row.draft.source;
      const sheet = guides.find(g => g.client_id === row.client_id && g.to === row.to && g.source === source) ?? null;
      return { author: actor, created_at: at, text: command.text ?? row.draft.text, source, sheet };
    }

    function decide(row, command) {
      const current = currentOf(row), { separate } = command;
      const target = command.confirms ?? command.replaces ?? separate;
      // Only the answer to a question can take the place of a saved one.
      if (target && row.kind !== "question") invalid();
      // Concurrent questions keep their own draft. Only the person can
      // resolve it against the decision now in force, after seeing its ID.
      if (current && current.id !== row.id && target !== current.id) conflict();
      const old = target ? previous(target, row.client_id, row.to) : current;
      if (current && old.id !== current.id) conflict();
      if (separate && (!current || current.id === row.id)) conflict();
      const group = old && !separate ? lineage.get(old.id) : row.id;
      const result = { ...row, state: "answered" };
      if (command.confirms) {
        if (old.id === row.id) conflict();
        const { decision } = old.answer;
        decision.last_confirmed_at = at;
        decision.confirmed_by = actor;
        rows.set(old.id, { ...old, updated_at: at });
        result.answer = { decision, revision: row.rounds.length + 1 };
        result.confirms = old.id;
        notices.delivered(old, row.requester.person_id);
      } else {
        result.answer = confirmed(compose(row, command), row.rounds.length + 1);
        delete result.confirms;
        delete result.replaced_by;
        if (separate) delete result.replaces;
        else if (old && old.id !== row.id) {
          const historical = { ...old, replaced_by: row.id };
          result.replaces = summary(historical);
          rows.set(old.id, historical);
        }
        if (old && !separate) notices.replace(old, result);
        currentIds.set(group, row.id);
      }
      lineage.set(row.id, group);
      return result;
    }

    const row = id ? find(id) : null;
    if (action === "search" && id) return { ...result, item: view(row) };
    if (["search", "pending", "board"].includes(action)) {
      const match = fields => normalize(fields.join(" ")).includes(normalize(command.q ?? ""));
      const selected = row => visible(row) && (!client_id || row.client_id === client_id);
      const active = [...rows.values()].filter(r => selected(r)
        && (r.state !== "closed" || currentOf(r)?.id === r.id));
      active.sort((a, b) => latest(b).localeCompare(latest(a)));
      let items = active;
      if (action === "search") items = active.filter(r => currentOf(r)?.id === r.id
        && match([r.subject, r.text, r.answer.decision.text, r.answer.decision.source,
          r.replaces?.subject, r.replaces?.answer.decision.text]));
      if (action === "pending") items = active.filter(actionable);
      // Route incoming evidence with the work. Once a person cites it,
      // every reader of that answer receives the sheet itself.
      const material = action === "pending" ? guides.filter(g => items.some(r =>
        r.client_id === g.client_id && r.to === actor.area && r.to === g.to && ["open", "waiting"].includes(r.state))) : [];
      const changes = action === "search" ? [] : active.filter(r => notices.pending(r.id, actor.person_id)).map(view);
      // Only the page says who is responsible for each area. The adapters keep the two fields they were tried with.
      // Of the clients an area works for, only the ones this person also may read.
      const listed = actor.agent ? directory : directory.map(area => ({ ...area, ...leads[area.id], clients: (leads[area.id]?.clients ?? []).filter(id => grants.leer.includes(id)) }));
      return { ...result, clients, grants, areas: listed, items: items.map(view), changes,
        guides: material };
    }

    if (actor.agent && row && needsHuman(row)) requireHuman(row);
    let updated;
    if (action === "ask") {
      if (!grants.ask.includes(client_id)) missing();
      if (actor.area === command.to) deny();
      if (actor.agent) {
        for (const waiting of rows.values()) {
          if (waiting.client_id === client_id && waiting.to === command.to && waiting.requester.agent
            && waiting.requester.id === actor.id && needsHuman(waiting)) requireHuman(waiting);
        }
      }
      if (command.previous_id) previous(command.previous_id, client_id, command.to);
      const { action: _, ...request } = command;
      updated = initialThread({ ...request, id: randomUUID(), state: "open", created_at: at, requester: actor,
        draft: null, answer: null, closed_at: null, closed_by: null, sample: false });
    } else if (action === "acknowledge") {
      if (actor.agent) deny();
      if (command.revision !== row.answer?.revision) conflict();
      notices.acknowledge(id, actor.person_id, command.undo);
      return { ...result, item: view(row) };
    } else if (command.feedback) {
      if (actor.person_id !== row.requester.person_id || !grants.ask.includes(row.client_id)) deny();
      if (row.state !== "answered") conflict();
      const feedback = { text: command.feedback, author: actor, created_at: at };
      const round = { draft: row.draft, answer: row.answer, feedback };
      // The requester can ask for more detail but cannot retract a lead's
      // published change. The last confirmed answer stands until re-confirmed.
      updated = { ...row, state: "open", draft: null, rounds: [...row.rounds, round] };
    } else {
      if (!allowed(scope, row, action)) deny();
      if (action !== next(row)) conflict();
      if (action === "close") updated = { ...row, state: "closed", closed_at: at, closed_by: actor };
      else if (actor.agent) {
        const draft = { ...compose(row, command), id: randomUUID() };
        updated = { ...row, state: "waiting", draft, agent_rounds: row.agent_rounds + 1 };
      } else {
        if (action === "approve" && command.draft_id !== row.draft.id) conflict();
        updated = decide(row, command);
      }
    }
    if (actor.agent) {
      if (!quota.remaining) throw new Rejection(429, "daily_limit", { quota });
      quota.remaining--;
      usage.set(actor.area, quota);
    }
    if (action === "ask" && command.previous_id && command.kind === "question") lineage.set(updated.id, lineage.get(command.previous_id));
    updated.updated_at = at;
    rows.set(updated.id, updated);
    return { ...result, item: view(updated) };
  }
}
