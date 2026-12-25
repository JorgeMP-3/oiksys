import { randomUUID } from "node:crypto";
import { guides, samples } from "./fixtures.mjs";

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
  const { action, to, kind, due } = data;
  switch (action) {
    case "ask":
      only("client_id", "to", "kind", "subject", "text", "due");
      if (!["video", "paid"].includes(to) || !["question", "assignment", "problem"].includes(kind)) invalid();
      if (due !== undefined && (typeof due !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(due)
        || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) invalid();
      return { action, client_id: string(data.client_id, 80), to, kind, due: due ?? null,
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
      only("id", "text", "source");
      return { action, id: id(), ...reply() };
    case "close":
      only("id");
      return { action, id: id() };
    case "approve":
      if (agent) deny();
      only("id", "text", "source");
      return { action, id: id(), ...(data.text === undefined && data.source === undefined ? {} : reply()) };
    default: invalid();
  }
}

const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const latest = row => row.closed_at ?? row.answer?.created_at ?? row.draft?.created_at ?? row.created_at;

function next(row) {
  return { open: "answer", waiting: "approve", answered: "close" }[row.state];
}

function allowed({ actor, grants }, row, action) {
  if (!grants[action]?.includes(row.client_id)) return false;
  switch (action) {
    case "answer": return row.to === actor.area;
    case "approve": return row.to === actor.area && !actor.agent;
    case "close": return row.requester.person_id === actor.person_id;
    default: return false;
  }
}

// Keep the author of the proposal visible even if the reviewer replaces it.
// Never send rejected text to the requester or the next reader.
function view(scope, row) {
  const review = allowed(scope, row, "approve") || scope.actor.id === row.draft?.author.id;
  return { ...row, draft_by: row.draft?.author ?? null, draft: review ? row.draft : null,
    next_action: allowed(scope, row, next(row)) ? next(row) : null };
}

// One demo process, same lifetime as the example database. All transitions
// and charges are synchronous after the live permission read.
export function createBoard(now = Date.now) {
  const rows = new Map(samples(now()).map(row => [row.id, row]));
  const usage = new Map();
  return function run(scope, command) {
    const { actor, clients, grants } = scope;
    const { action, id, client_id } = command;
    const date = now(), today = day.format(date), at = new Date(date).toISOString();
    const used = usage.get(actor.area);
    const limit = 20, remaining = used?.day === today ? used.remaining : limit;
    const quota = { day: today, limit, remaining };
    const result = { actor, quota };
    const visible = row => grants.leer.includes(row.client_id);
    const row = id ? rows.get(id) : null;
    if (id && (!row || !visible(row))) missing();

    if (action === "search" && id) return { ...result, item: view(scope, row) };
    if (["search", "pending", "board"].includes(action)) {
      const match = fields => normalize(fields.join(" ")).includes(normalize(command.q ?? ""));
      const selected = row => visible(row) && (!client_id || row.client_id === client_id);
      let items = [...rows.values()].filter(selected);
      if (action === "search") items = items.filter(r => r.state === "closed"
        && match([r.subject, r.text, r.answer.text, r.answer.source]));
      if (action === "pending") items = items.filter(r => allowed(scope, r, next(r)));
      items.sort((a, b) => latest(b).localeCompare(latest(a)));
      return { ...result, clients, grants, items: items.map(r => view(scope, r)),
        guides: guides.filter(g => selected(g) && match([g.source, g.text])) };
    }

    let updated;
    if (action === "ask") {
      if (!grants.leer.includes(client_id) || !grants.ask.includes(client_id)) missing();
      if (actor.area === command.to) deny();
      const { action: _, ...request } = command;
      updated = { ...request, id: randomUUID(), state: "open", created_at: at, requester: actor,
        draft: null, answer: null, closed_at: null, closed_by: null, simulated: false };
    } else {
      if (!allowed(scope, row, action)) deny();
      if (action !== next(row)) throw new Rejection(409, "conflict");
      const reply = { author: actor, created_at: at, text: command.text ?? row.draft?.text,
        source: command.source ?? row.draft?.source };
      if (action === "answer") updated = { ...row, state: "waiting", draft: reply };
      if (action === "approve") updated = { ...row, state: "answered", answer: reply };
      if (action === "close") updated = { ...row, state: "closed", closed_at: at, closed_by: actor };
    }
    if (actor.agent) {
      if (!remaining) throw new Rejection(429, "daily_limit", { quota });
      quota.remaining--;
      usage.set(actor.area, quota);
    }
    rows.set(updated.id, updated);
    return { ...result, item: view(scope, updated) };
  };
}
