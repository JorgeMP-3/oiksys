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

export function validate(data, agent) {
  if (!data || typeof data !== "object" || Array.isArray(data)) invalid();
  const only = (...keys) => {
    if (Object.keys(data).some(key => key !== "action" && !keys.includes(key))) invalid();
  };
  const id = () => string(data.id, 80);
  const reply = () => ({ text: string(data.text, 4000), source: string(data.source, 300) });
  const replacement = () => {
    if (data.replaces === undefined) return {};
    if (agent) deny();
    return { replaces: string(data.replaces, 80) };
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
      only("id", "text", "source", "replaces");
      return { action, id: id(), ...replacement(), ...reply() };
    case "acknowledge":
      if (agent) deny();
      only("id", "revision");
      if (data.revision !== undefined && !Number.isSafeInteger(data.revision)) invalid();
      return { action, id: id(), revision: data.revision ?? 1 };
    case "close":
      only("id");
      return { action, id: id() };
    case "approve":
      if (agent) deny();
      only("id", "text", "source", "replaces");
      return { action, id: id(), ...replacement(), ...(data.text === undefined && data.source === undefined ? {} : reply()) };
    default: invalid();
  }
}

const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const latest = row => row.updated_at ?? row.closed_at ?? row.answer?.created_at ?? row.draft?.created_at ?? row.created_at;
const needsHuman = row => row.state === "open" && row.agent_rounds >= 2;

function confirmed(reply, revision) {
  return { ...reply, revision, last_confirmed_at: reply.created_at, holds_today: null };
}

function initialThread(row) {
  return { ...row, rounds: [], agent_rounds: row.draft?.author.agent ? 1 : 0,
    answer: row.answer ? confirmed(row.answer, 1) : null };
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
  const readers = new Map(), outstanding = new Map();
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
      outstanding.set(updated.id, new Set(people));
    },
    pending(id, person) { return outstanding.get(id)?.has(person) === true; },
    acknowledge(id, person) {
      if (!outstanding.get(id)?.delete(person)) conflict();
    },
  };
}

// A single example process owns the threads. No awaits between checking
// the current revision, replacing it, issuing notices and charging quota.
export function createBoard({ rows: initial, guides }, areas, now = Date.now) {
  const rows = new Map(initial.map(row => [row.id, initialThread(row)])), notices = receipts();
  const usage = new Map();
  const directory = Object.entries(areas).map(([id, area]) => ({ id, name: area.name }));

  return function run(scope, command) {
    const { actor, clients, grants } = scope;
    const { action, id, client_id } = command;
    const date = now(), today = day.format(date), at = new Date(date).toISOString();
    const used = usage.get(actor.area);
    const limit = 20, remaining = used?.day === today ? used.remaining : limit;
    const quota = { day: today, limit, remaining };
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
      if (old.state !== "closed" || old.replaced_by) conflict();
      return old;
    }
    function actionable(row) {
      return !(actor.agent && needsHuman(row)) && allowed(scope, row, next(row));
    }
    function view(row) {
      const review = allowed(scope, row, "approve") || actor.id === row.draft?.author.id;
      let current = row;
      while (current.replaced_by) current = find(current.replaced_by);
      notices.delivered(current, actor.person_id);
      return { ...row, draft_by: row.draft?.author ?? null, draft: review ? row.draft : null,
        current: current === row ? null : summary(current),
        needs_human: needsHuman(row), next_action: actionable(row) ? next(row) : null,
        rounds: row.rounds.map(round => ({ ...round, draft_by: round.draft?.author ?? null,
          draft: review || round.draft?.author.id === actor.id ? round.draft : null })) };
    }

    const row = id ? find(id) : null;
    if (action === "search" && id) return { ...result, item: view(row) };
    if (["search", "pending", "board"].includes(action)) {
      const match = fields => normalize(fields.join(" ")).includes(normalize(command.q ?? ""));
      const selected = row => visible(row) && (!client_id || row.client_id === client_id);
      const active = [...rows.values()].filter(r => selected(r) && !r.replaced_by);
      active.sort((a, b) => latest(b).localeCompare(latest(a)));
      let items = active;
      // A replacement takes effect on human approval. Closure can come later.
      if (action === "search") items = active.filter(r => (r.state === "closed" || r.replaces)
        && match([r.subject, r.text, r.answer.text, r.answer.source, r.replaces?.subject, r.replaces?.answer.text]));
      if (action === "pending") items = active.filter(actionable);
      // Route incoming evidence with the work. Once a person cites it,
      // every reader of that answer receives the sheet itself.
      const material = action === "pending" ? guides.filter(g => items.some(r =>
        r.client_id === g.client_id && r.to === actor.area && r.to === g.to && ["open", "waiting"].includes(r.state))) : [];
      const changes = action === "search" ? [] : active.filter(r => notices.pending(r.id, actor.person_id)).map(view);
      return { ...result, clients, grants, areas: directory, items: items.map(view), changes,
        guides: material };
    }

    let updated;
    if (action === "ask") {
      if (!grants.ask.includes(client_id)) missing();
      if (actor.area === command.to) deny();
      if (command.previous_id) previous(command.previous_id, client_id, command.to);
      const { action: _, ...request } = command;
      updated = initialThread({ ...request, id: randomUUID(), state: "open", created_at: at, requester: actor,
        draft: null, answer: null, closed_at: null, closed_by: null, sample: false });
    } else if (action === "acknowledge") {
      if (actor.agent) deny();
      if (command.revision !== row.answer?.revision) conflict();
      notices.acknowledge(id, actor.person_id);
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
      if (actor.agent && needsHuman(row) && action === "answer") throw new Rejection(409, "human_required");
      if (action !== next(row)) conflict();
      if (action !== "close" && row.previous_id && !row.replaces) previous(row.previous_id, row.client_id, row.to);
      if (action === "close") updated = { ...row, state: "closed", closed_at: at, closed_by: actor };
      else {
        const reply = { author: actor, created_at: at, text: command.text ?? row.draft.text,
          source: command.source ?? row.draft.source };
        reply.sheet = guides.find(g => g.client_id === row.client_id && g.source === reply.source) ?? null;
        if (actor.agent) updated = { ...row, state: "waiting", draft: reply, agent_rounds: row.agent_rounds + 1 };
        else {
          updated = { ...row, state: "answered", answer: confirmed(reply, row.rounds.length + 1) };
          if (command.replaces) {
            if (row.replaces || (row.previous_id && command.replaces !== row.previous_id)) conflict();
            const old = previous(command.replaces, row.client_id, row.to);
            const historical = { ...old, replaced_by: updated.id, answer: { ...old.answer, holds_today: false } };
            updated.replaces = summary(historical);
            rows.set(old.id, historical);
            notices.replace(old, updated);
          } else if (row.replaces) notices.replace(row, updated);
        }
      }
    }
    if (actor.agent) {
      if (!remaining) throw new Rejection(429, "daily_limit", { quota });
      quota.remaining--;
      usage.set(actor.area, quota);
    }
    updated.updated_at = at;
    rows.set(updated.id, updated);
    return { ...result, item: view(updated) };
  };
}
