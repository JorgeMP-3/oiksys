// OikSys frame v1 · what the buttons of Inicio do: what each one asks the server for, and each way it can fail. The same
// failures are the ones of Clientes. No DOM and no React here
// (tests/home-state.test.mjs). A request is sent once: when nobody knows whether it was saved, it says so and the
// person checks; it is never sent again by itself.
import { ask } from "./session.js";
import T from "./es-work.js";

// Each source answers when it can. What arrives in this time is shown at once, so that nothing moves under a finger, and
// nobody waits longer: what comes later says that it is there, or takes the place that it had.
export const TOGETHER = 2000;

/**
 * Two questions cross, and the first may be answered the last. `last(what)`: whether nobody has asked for it again since.
 * `track(work)`: the same work, noted while it lasts. `ended()`: when all that was on its way has its answer.
 */
export function onTheWay() {
  const going = new Set(), turns = new Map();
  return {
    last(what) { const mine = (turns.get(what) ?? 0) + 1; turns.set(what, mine); return () => turns.get(what) === mine; },
    track: (work) => (...asked) => { const doing = work(...asked); going.add(doing); const over = () => { going.delete(doing); }; doing.then(over, over); return doing; },
    ended: () => Promise.allSettled([...going]),
  };
}

/** The request of each action: where, and what. */
const REQUESTS = {
  // The module of the agents and the problems have their own route for this, and it cannot be taken back. Of a problem, up to
  // the message that was seen: one that has come since is still new.
  seen: (row) => (row.source === "problems" ? [`/api/problems/v1/${encodeURIComponent(row.id)}/seen`, { last: row.last }] : [`/api/agentes/v2/notices/${encodeURIComponent(row.id)}/read`, {}]),
  approve: (row, { request }) => ["/api/sections/studio/format-approvals", { request_id: request, items: [row.approval] }],
  // To the application of the row, where its rows are read (oiksys-work.v1, «Finishing a row of an application»).
  finish: (row) => [row.finish.url, { id: row.id, revision: row.finish.revision, done: true }],
};

/** Which ones take the row off the list it is in: what has been seen goes with the ones already read. */
export const LEAVES = new Set(["seen", "approve", "finish"]);

/**
 * Why it was not done, from the status and the code of the answer. Whoever sends has already asked whether the session is
 * open (`send` in work-frame.js): a 401 that arrives here is of that application alone, and it was not saved.
 */
export function problemOf(status, body) {
  const code = body?.error?.code;
  if (status === 409) return { kind: code === "only_inside" ? "inside" : "changed" };
  if (status === 404) return { kind: "gone" };
  if (status === 403) return { kind: "denied" };
  if (code === "result_unknown") return { kind: "unknown" };
  return { kind: "down" };
}
/**
 * The same of a change that the portal itself saves. It signs its failures with a code: one that nobody signed is of what is
 * between, a proxy for one, and it may have been saved. `answer`: null when none came.
 */
export const changeProblem = (answer) => (!answer || (answer.status >= 500 && typeof answer.body?.error?.code !== "string") ? { kind: "unknown" } : problemOf(answer.status, answer.body));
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
  return result.status === "approved" ? null : { kind: APPROVAL[result.error?.code] ?? "changed" };
}

/** What a yes has to say to be one. Of an application, that it is done: any other 2xx is not its answer, and nobody knows. */
const SAID = {
  approve: ({ body }, request) => approvalProblem(body, request),
  finish: ({ status, body }) => (status === 200 && body?.done === true ? null : { kind: "unknown" }),
};
/**
 * @param {(url: string, body: object) => Promise<{ status: number, body: any }>} send  rejects when no answer came
 * @returns {Promise<{ ok: true, body: any } | { ok: false, problem: { kind: string } }>}
 */
export async function perform(send, action, row, { uuid = () => crypto.randomUUID() } = {}) {
  const request = action === "approve" ? uuid() : undefined, [url, body] = REQUESTS[action](row, { request });
  let answer;
  try { answer = await send(url, body); } catch { return { ok: false, problem: { kind: "unknown" } }; }
  const problem = answer.status >= 200 && answer.status < 300 ? (SAID[action]?.(answer, request) ?? null) : unsure(action, answer) ? { kind: "unknown" } : changeProblem(answer);
  return problem ? { ok: false, problem } : { ok: true, body: answer.body };
}

/** What the problem offers next: trying again, reading again, or nothing. */
export const wayOut = (problem) => ({ down: "retry", notSaved: "retry", unknown: "check", notYet: "check" }[problem.kind] ?? null);
export const problemText = (problem) => problem.text ?? T.problems[problem.kind] ?? T.problems.down;

/** A write of the browser: the session's token, JSON both ways, and an answer that is not JSON is an empty one. */
export const sender = (csrf, { timeout = 15_000 } = {}) => async (url, body, method = "POST", { timeout: own = timeout } = {}) => {
  const response = await ask(url, { method, signal: AbortSignal.timeout(own),
    headers: { "content-type": "application/json", "x-csrf-token": await csrf() }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
};
