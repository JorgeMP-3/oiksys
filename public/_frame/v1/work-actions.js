// OikSys frame v1 · what every button of Inicio and Clientes does: its name, what it asks the server for, what it still
// needs, and each way it can fail. One list for the row, the panel, the menu and, later, ⌘K. No DOM and no React here
// (tests/home-state.test.mjs). A request is sent once: when nobody knows whether it was saved, it says so and the
// person checks; it is never sent again by itself.
import { ask } from "./session.js";
import T from "./es-work.js";

// Each source answers when it can. What arrives in this time is shown at once, so that nothing moves under a finger, and
// nobody waits longer: what comes later says that it is there, or takes the place that it had.
export const TOGETHER = 2000;

/** Two questions cross, and the first may be answered the last. Of each one: whether nobody has asked for it again since. */
export function lastAsked() {
  const turns = new Map();
  return (what) => { const mine = (turns.get(what) ?? 0) + 1; turns.set(what, mine); return () => turns.get(what) === mine; };
}

const own = (row) => `/api/work/v1/${row.source}/${encodeURIComponent(row.id)}`;
const versioned = (row, body) => ({ revision: row.revision ?? null, ...body });

// What each action needs that OikSys does not have today, by the source of the row (es-work.js → needs). None: it works.
const NEEDS = {
  done: { tasks: "plane", todos: "todos" }, assign: { tasks: "plane", todos: "todos" }, seen: { notifications: "plane", agents: "agents", reception: "reception" },
  edit: { any: "todos" }, delete: { any: "todos" }, later: { any: "later" }, back: { any: "later" }, changes: { any: "plane" }, classify: { any: "reception" }, unapprove: { any: "undo" },
};
// What only the examples do says so in its answer (`trial`): with a server that keeps it, there is nothing to say.
export const needsOf = (action, row) => (action === "seen" && row?.trial ? row.source : null) ?? NEEDS[action]?.[row?.source] ?? NEEDS[action]?.any ?? null;

// The fields of a to-do that can be corrected, by the name each one has in the request.
const FIELDS = { title: "title", due: "due", client: "client_id", person: "assignee_id" };
export const fieldsOf = (row) => ({ title: row.title, due: row.due ?? null, client: row.client?.id ?? null, person: row.people[0]?.id ?? null });
/**
 * A correction of a to-do over how it is now: somebody may have changed it while the question was open, and `input.was` is
 * how it was then. What this person has not touched is as it is now. `both`: what the two have changed, each one to
 * something else, which is not saved before saying it. `same`: there is nothing left to change. `lost`: what this person
 * sent before and nobody answered: if it is what there is now, it is theirs, and nobody was first.
 */
export function overNow(row, input, lost = null) {
  const now = fieldsOf(row), was = Object.fromEntries(Object.entries(input.was ?? now).map(([key, value]) => [key, lost && now[key] === lost[key] ? now[key] : value])), mine = Object.keys(FIELDS).filter((key) => input[key] !== was[key]), has = (key) => mine.includes(key);
  const change = { ...input, was: now, title: has("title") ? input.title : now.title, due: has("due") ? input.due : now.due,
    ...(has("client") ? {} : { client: now.client, at: row.client ?? null }), ...(has("person") ? {} : { person: now.person, people: row.people, name: row.people[0]?.name }) };
  return { change, both: mine.filter((key) => now[key] !== was[key] && now[key] !== input[key]), same: Object.keys(FIELDS).every((key) => change[key] === now[key]) };
}
/** The request of each action: where, and what. `input` is what the person chose or wrote. */
const REQUESTS = {
  done: (row, { undo = false } = {}) => row.completion
    ? [row.completion.endpoint, versioned(row, { id: row.id, done: !undo })]
    : [`${own(row)}/done`, versioned(row, { done: !undo })],
  assign: (row, { person }) => [`${own(row)}/assign`, versioned(row, { person_id: person })],
  // Only a to-do of OikSys: its words, its client, its day and whose it is, in one go, and only what is not as it was. Who
  // had it may be out of sight for a while: correcting a word must not take it from them.
  edit: (row, { was = fieldsOf(row), ...now }) => [`${own(row)}/edit`, versioned(row, Object.fromEntries(Object.entries(FIELDS).filter(([key]) => now[key] !== was[key]).map(([key, name]) => [name, now[key]])))],
  delete: (row) => [`${own(row)}/delete`, versioned(row, {})],
  // The module of the agents and the problems have their own route for this, and it cannot be taken back. Of a problem, up to
  // the message that was seen: one that has come since is still new.
  seen: (row, { undo = false } = {}) => (row.source === "problems" ? [`/api/problems/v1/${encodeURIComponent(row.id)}/seen`, { last: row.last }] : row.source === "agents" ? [`/api/agentes/v2/notices/${encodeURIComponent(row.id)}/read`, {}] : [`${own(row)}/seen`, { seen: !undo }]),
  later: (row, { until }) => [`${own(row)}/later`, { until }],
  back: (row) => [`${own(row)}/later`, { until: null }],
  classify: (row, { client }) => [`${own(row)}/classify`, { client_id: client }],
  // `approval`: of what the person had in front, when the row may have been read again meanwhile. The server compares it.
  changes: (row, { text, approval = row.approval }) => [`${own(row)}/changes`, { text, approval }],
  approve: (row, { request, approval = row.approval }) => ["/api/sections/studio/format-approvals", { request_id: request, items: [approval] }],
  unapprove: (row) => [`${own(row)}/undo`, {}],
};
// Which of them take the row off the list, and which can be taken back afterwards.
export const LEAVES = new Set(["done", "seen", "later", "back", "classify", "changes", "approve", "delete"]);
// An approval, only when the server says until when: it may have gone out already.
export const undoable = (action, row, body) => ["done", "later", "edit", "delete"].includes(action) || action === "classify" || (action === "approve" && Boolean(body?.results?.[0]?.undo_until)) || (action === "seen" && !["agents", "problems"].includes(row.source)) || (action === "assign" && row.people.length < 2);
/** The action that takes back another one, as [action, input]. `input`: what that one was done with. `until`: the day it already had. */
export const undoOf = (action, row, input = {}, until = null) => (action === "later" ? (until ? ["later", { until }] : ["back", {}]) : action === "approve" ? ["unapprove", {}] : action === "assign" ? ["assign", { person: row.people[0]?.id ?? null }] : action === "edit" ? ["edit", { ...fieldsOf(row), was: input }] : action === "classify" ? ["classify", { client: null }] : [action, { undo: true }]);

/** What a deleted to-do is written again with: the server keeps nothing of it, so taking it back makes another one like it. */
export const copyOf = (row) => ({ title: row.title, note: row.body ?? "", client_id: row.client?.id ?? null, due: row.due ?? null, assignee_id: row.people[0]?.id ?? null });

/**
 * Why it was not done, from the status and the code of the answer. Whoever sends has already asked whether the session is
 * open (`send` in work-frame.js): a 401 that arrives here is of that application alone, and it was not saved.
 */
export function problemOf(status, body) {
  const code = body?.error?.code;
  if (status === 409) return { kind: "changed", who: typeof body?.error?.by === "string" ? body.error.by : "", item: body?.item ?? null };
  if (status === 404) return { kind: "gone" };
  if (code === "recipient_unavailable") return { kind: "recipient" };
  if (status === 403) return { kind: "denied" };
  if (code === "result_unknown") return { kind: "unknown" };
  return { kind: "down" };
}
/**
 * An approval goes to Plane by way of the portal, and `approval_unavailable` is what the portal says when Plane did not
 * answer it, also after it was approved. The same with an answer that nobody signed, the one of a proxy. It may be saved.
 */
const unsure = (action, { status, body }) => action === "approve" && status >= 500 && [undefined, "approval_unavailable"].includes(body?.error?.code);
const APPROVAL = { author_cannot_approve: "author", unresolved_annotations: "annotations", not_found: "gone", insufficient_scope: "denied", approval_unavailable: "down", source_unavailable: "down" };
/** The answer of an approval says it piece by piece: a 200 can still be a no. Any other code: the piece has changed. */
function approvalProblem(body, request) {
  const result = body?.schema_version === "nexo-format-approvals.v1" && body.request_id === request && Array.isArray(body.results) ? body.results[0] : null;
  if (!result) return { kind: "unknown" };
  return result.status === "approved" ? null : { kind: APPROVAL[result.error?.code] ?? "changed", who: "" };
}

/**
 * An installed application says itself what it did (oiksys-work.v1): `done` as it was asked, and the new version. If it says
 * the opposite, it was not saved. Anything else, a page of a proxy for instance, is not a yes: nobody knows.
 */
const completionProblem = (body, asked) => (body?.done === asked && Number.isSafeInteger(body.revision) && body.revision >= 0 ? null : { kind: body?.done === !asked ? "down" : "unknown" });

/**
 * @param {(url: string, body: object) => Promise<{ status: number, body: any }>} send  rejects when no answer came
 * @returns {Promise<{ ok: true, body: any } | { ok: false, problem: { kind: string, who?: string, item?: object } }>}
 */
export async function perform(send, action, row, input = {}, { uuid = () => crypto.randomUUID() } = {}) {
  const request = action === "approve" ? uuid() : undefined, [url, body] = REQUESTS[action](row, { ...input, request });
  let answer;
  try { answer = await send(url, body); } catch { return { ok: false, problem: { kind: "unknown" } }; }
  const problem = answer.status >= 200 && answer.status < 300 ? (action === "approve" ? approvalProblem(answer.body, request) : row.completion ? completionProblem(answer.body, body.done) : null) : unsure(action, answer) ? { kind: "unknown" } : action === "unapprove" && answer.status === 409 ? { kind: "taken" } : problemOf(answer.status, answer.body);
  return problem ? { ok: false, problem } : { ok: true, body: answer.body };
}

/**
 * Creates to-dos, each one once: `request_id` says that two sends are the same one (oiksys-work.v1). It changes with what
 * is sent, and it is kept until the answer is a yes, so trying again after a lost answer never leaves two.
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} [kept]  survives a refresh
 * @returns {(item: object) => Promise<{ ok: true, item: object } | { ok: false, problem: { kind: string } } | null>}  null: this very one is already on its way
 */
export function todoMaker(send, kept = { get: () => null, set() {} }, { uuid = () => crypto.randomUUID() } = {}) {
  // One for each to-do that nobody knows whether it was saved: another one in between does not make this one forgotten.
  const KEY = "todo-requests", pending = JSON.parse(kept.get(KEY) ?? "{}"), keep = () => kept.set(KEY, Object.keys(pending).length ? JSON.stringify(pending) : null);
  let busy = null;
  return async (item) => {
    const content = JSON.stringify(item);
    if (busy) return busy === content ? null : { ok: false, problem: { kind: "busy" } };
    pending[content] ??= uuid();
    keep();
    busy = content;
    const answer = await send("/api/work/v1/todos", { ...item, request_id: pending[content] }).catch(() => null);
    busy = null;
    if (![200, 201].includes(answer?.status)) return { ok: false, problem: answer ? problemOf(answer.status, answer.body) : { kind: "unknown" } };
    delete pending[content];
    keep();
    return { ok: true, item: answer.body.item };
  };
}

/** What the problem offers next: trying again, reading again, or nothing. */
export const wayOut = (problem) => ({ down: "retry", notSaved: "retry", unknown: "check", busy: "retry" }[problem.kind] ?? null);
export const problemText = (problem) => (problem.kind === "changed" ? T.problems.changed(problem.who) : T.problems[problem.kind] ?? T.problems.down);

/** A write of the browser: the session's token, JSON both ways, and an answer that is not JSON is an empty one. */
export const sender = (csrf, { timeout = 15_000 } = {}) => async (url, body, method = "POST") => {
  const response = await ask(url, { method, signal: AbortSignal.timeout(timeout),
    headers: { "content-type": "application/json", "x-csrf-token": await csrf() }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
};
