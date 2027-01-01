// OikSys frame v1 · what the buttons of Inicio do: what each one asks the server for, and each way it can fail. The same
// failures are the ones of Clientes. No DOM and no React here
// (tests/home-state.test.mjs). A request is sent once: when nobody knows whether it was saved, it says so and the
// person checks; it is never sent again by itself.
import { ask } from "./session.js";
import { LEFT } from "./left-home.js";
import T from "./es-work.js";

// Each source answers when it can. What arrives in this time is shown at once, so that nothing moves under a finger, and
// nobody waits longer: what comes later says that it is there, or takes the place that it had.
export const TOGETHER = 2000;
// How long after a source did not answer it is asked again, once, before the page says that it could not be read.
export const AGAIN = 4000;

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
  seen: (row) => (row.source === "problems" ? [`/api/problems/v1/${encodeURIComponent(row.id)}/seen`, { last: row.last }] : row.source === "left" ? [LEFT, { id: row.id, done: true }] : [`/api/agentes/v2/notices/${encodeURIComponent(row.id)}/read`, {}]),
  // To the application of the row, where its rows are read (oiksys-work.v1, «Finishing a row of an application»).
  finish: (row) => [row.finish.url, { id: row.id, revision: row.finish.revision, done: true }],
  // To the same place, one of the answers that it offers («Answering a row of an application»). `press`: pressOf().
  answer: ({ id, press }) => [press.url, { id, revision: press.revision, answer: press.answer, key: press.key, ...(press.words ? { words: press.words } : {}) }],
};

/**
 * What is sent when this person gives an answer: about the revision that they had in front, and with a `key` that says which press
 * it was. The same answer about the same thing has the same one: sent again because nobody knows whether it arrived, it is one.
 * @param {object} row  as it was when they pressed
 * @param {{ words?: string, seen?: string | null, last?: object | null, uuid?: () => string }} o  `words`, what they wrote; `seen`, the
 *   address of the picture that has loaded in front of them; `last`, the press before of this row
 * @returns {{ press: object } | { lacks: "row" | "picture" | "words" }}  what is missing before it can be sent. `row`: it is not here any more, or it does not take that answer
 */
export function pressOf(row, answer, { words = "", seen = null, last = null, uuid = () => crypto.randomUUID() } = {}) {
  const { url, revision, answers = [] } = row?.answering ?? {}, one = answers.find(({ id }) => id === answer), said = one?.words ? words.trim() : "";
  if (!one) return { lacks: "row" };
  // Nobody decides about what they have not seen: if the list was read again and it is another one, neither is it that one.
  if (row.shows?.picture && seen !== row.shows.picture.src) return { lacks: "picture" };
  if (one.words && (!said || said.length > one.words.most)) return { lacks: "words" };
  const same = last && last.answer === answer && last.revision === revision && last.words === said;
  return { press: { url, revision, answer, words: said, past: one.past, key: same ? last.key : uuid() } };
}

/** Which ones take the row off the list it is in: what has been seen goes with the ones already read. */
export const LEAVES = new Set(["seen", "finish", "answer"]);

/**
 * Why it was not done, from the status and the code of the answer. Whoever sends has already asked whether the session is
 * open (`send` in work-frame.js): a 401 that arrives here is of that application alone, and it was not saved.
 */
export function problemOf(status, body) {
  const code = body?.error?.code;
  if (status === 409) return { kind: { only_inside: "inside", newer_version: "newer", already_answered: "answered", withdrawn: "withdrawn" }[code] ?? "changed" };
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

/** What a yes has to say to be one. Of an application, that it is done: any other 2xx is not its answer, and nobody knows. */
const isDone = ({ status, body }) => (status === 200 && body?.done === true ? null : { kind: "unknown" });
const SAID = { finish: isDone, answer: isDone };
/**
 * @param {(url: string, body: object) => Promise<{ status: number, body: any }>} send  rejects when no answer came
 * @returns {Promise<{ ok: true, body: any } | { ok: false, problem: { kind: string } }>}
 */
export async function perform(send, action, row) {
  const [url, body] = REQUESTS[action](row);
  let answer;
  // What somebody decided a moment ago arrives also when they leave the page before it has answered.
  try { answer = await send(url, body, "POST", ...(SAID[action] ? [{ keepalive: true }] : [])); } catch { return { ok: false, problem: { kind: "unknown" } }; }
  const problem = answer.status >= 200 && answer.status < 300 ? (SAID[action]?.(answer) ?? null) : changeProblem(answer);
  return problem ? { ok: false, problem } : { ok: true, body: answer.body };
}

/** What the problem offers next: trying again, reading again, or nothing. */
export const wayOut = (problem) => ({ down: "retry", notSaved: "retry", unknown: "check", notYet: "check" }[problem.kind] ?? null);
export const problemText = (problem) => problem.text ?? T.problems[problem.kind] ?? T.problems.down;

/** A write of the browser: the session's token, JSON both ways, and an answer that is not JSON is an empty one. `keepalive`: it goes on when the page is left. */
export const sender = (csrf, { timeout = 15_000 } = {}) => async (url, body, method = "POST", { timeout: own = timeout, keepalive = false } = {}) => {
  const response = await ask(url, { method, keepalive, signal: AbortSignal.timeout(own),
    headers: { "content-type": "application/json", "x-csrf-token": await csrf() }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => null) };
};
