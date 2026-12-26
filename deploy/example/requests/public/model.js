// What a list of requests means for whoever looks at it. No screen here, and nothing about permissions: only what came.
import { near, related, same } from "./words.js";
import T from "./texts.js";

const GOING = ["open", "waiting"], first = (name) => String(name ?? "").split(" ")[0];
export const areaOf = (board, id) => board.areas.find((area) => area.id === id) ?? { id, name: "", lead: "", agent: null, clients: [] };
export const clientName = (board, id) => board.clients.find((client) => client.id === id)?.name ?? "";
/** The person behind whoever signs: an agent asks for whoever is responsible for its area. */
export const personOf = (actor, board) => (actor.agent ? areaOf(board, actor.area).lead || actor.name : actor.name);
/** Who has written what an agent signs: a real one, an acted one, or nobody, because it came with the example. */
export const written = (who) => (who?.sample ? "sample" : who?.simulated ? "acted" : "real");
const isMine = (row, board) => row.requester.person_id === board.actor.person_id;

/** «En curso», in the order in which it matters to this person. A request is in one place only. */
export function groups(board) {
  const mine = board.items.filter((row) => row.next_action).sort((a, b) => (a.due ?? "9") < (b.due ?? "9") ? -1 : (a.due ?? "9") > (b.due ?? "9") ? 1 : 0);
  const taken = new Set(mine.map((row) => row.id)), changed = board.changes.filter((row) => !taken.has(row.id));
  for (const row of changed) taken.add(row.id);
  const rest = board.items.filter((row) => row.state !== "closed" && !taken.has(row.id)), waits = (row) => isMine(row, board) && GOING.includes(row.state);
  return [["mine", mine], ["changed", changed], ["waiting", rest.filter(waits)], ["others", rest.filter((row) => !waits(row))]].map(([id, rows]) => ({ id, rows }));
}

/** The answers in force. One that points to another, or that is being asked again, is not a second one. */
export const answers = (board) => board.items.filter((row) => row.answer && !row.reference && !GOING.includes(row.state) && row.answer.holds_today !== false);
const said = (row) => [row.subject, [row.text, row.answer.text, row.answer.source, row.replaces?.answer.text].join(" ")];
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/gu, " ").toLowerCase();
const about = (board, text, rows) => near(text, rows, (row) => { const [title, rest] = said(row); return [title, `${rest} ${clientName(board, row.client_id)}`]; });
/** What was typed, as it is, or else every answer that shares something with it, best first: whoever searches does not know how the other one wrote it. */
export function search(board, q) {
  const all = answers(board), text = plain(q.trim());
  if (!text) return all;
  const exact = all.filter((row) => plain(said(row).join(" ")).includes(text));
  return exact.length ? exact : about(board, q, all);
}
/** Answers of the same client, and of the same area when there is one, that speak about the same thing. */
export const matching = (board, text, { client_id, to }) => about(board, text, answers(board).filter((row) => row.client_id === client_id && (!to || row.to === to))).slice(0, 2);
/** The saved answer that a new one may take the place of, when the request points to none. Only the answer to a question can. */
export function alike(board, one) {
  const text = one.subject + " " + one.text;
  return one.reference || one.cites || one.kind !== "question" ? null : related(text, answers(board).filter((row) => row.client_id === one.client_id && row.to === one.to), said).slice(0, 2).find((other) => other.id !== one.id && same(text, other.subject)) ?? null;
}
/** Whether somebody is already asking if this answer still holds. */
export const asking = (board, id) => board.items.find((row) => GOING.includes(row.state) && row.reference?.id === id) ?? null;

const JUST = 25_000;
/** What the agent of the area that was asked is doing with it: preparing, off, spent, account_limit, human (it no longer answers) or null. */
export function doing(row, mine, now = Date.now()) {
  if (row.state !== "open") return null;
  if (row.needs_human) return "human";
  const agent = mine?.agents.find((one) => one.area === row.to);
  if (!agent) return null;
  if (["off", "spent", "account_limit"].includes(agent.state)) return agent.state;
  // The ones that were already there wake nobody up. A new one takes it some seconds to notice. Once it has ended without a
  // draft it is no longer on it: only its person knows, because what it has done is theirs to read.
  const since = row.updated_at ?? row.created_at, left = mine.turns?.some((turn) => turn.kind === "open" && turn.request_id === row.id && turn.state === "done" && turn.created_at >= since);
  return agent.request_id === row.id || (!left && !row.sample && row.agent_rounds <= row.rounds.length && now - Date.parse(since) < JUST) ? "preparing" : null;
}

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }), HOUR = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
/** When an agent whose account is full comes back, in words. Without an hour, or with one that has passed, none is said. */
export function backWords(at, now = Date.now()) {
  const when = Date.parse(at ?? ""), t = T.agent.back;
  if (!(when > now)) return t.unknown;
  const hour = HOUR.format(when), day = DAY.format(when);
  return day === DAY.format(now) ? t.today(hour) : day === DAY.format(now + 86_400_000) ? t.tomorrow(hour) : t.unknown;
}

/** What a row says besides its subject. */
export function rowWords(row, board, mine) {
  const t = T.row, area = areaOf(board, row.to), what = doing(row, mine);
  if (row.next_action === "approve") return t.mineReview[written(row.draft_by)];
  if (row.next_action === "answer") return what === "preparing" ? t.minePreparing(mine.acted) : row.needs_human ? t.mineTurned : t.mineAnswer(first(personOf(row.requester, board)));
  if (row.next_action === "close") return t.mineClose;
  if (row.state === "waiting") return t.review(first(area.lead));
  if (row.state === "answered") return t.answered(first(personOf(row.requester, board)));
  return what === "preparing" ? t.preparing(area.agent, mine.acted) : t.has(first(area.lead));
}
/** Who has the ball, in one sentence, for whoever is reading. */
export function ballWords(row, board, mine) {
  const t = T.ball, area = areaOf(board, row.to), what = doing(row, mine), lead = first(area.lead), back = backWords(mine?.agents.find((one) => one.area === row.to)?.back_at);
  if (row.next_action === "approve") return t.you.approve[written(row.draft_by)];
  if (row.next_action === "close") return t.you.close;
  if (row.next_action === "answer") return { preparing: t.you.preparing(mine?.acted), off: t.you.answerOff, spent: t.you.answerSpent, account_limit: t.you.answerAccount(back), human: t.you.human }[what] ?? t.you.answer;
  if (row.state === "closed") return t.closed;
  if (row.state === "answered") return t.close(first(personOf(row.requester, board)));
  if (row.state === "waiting") return t.review(lead);
  return { preparing: t.preparing(area.agent, mine?.acted), off: t.off(area.agent, lead), spent: t.spent(area.agent, lead), account_limit: t.account(area.agent, back, lead), human: t.human(lead) }[what] ?? t.has(lead, area.name);
}

/** The thread, in order: who did what, and what they wrote. */
export function events(row) {
  const list = [{ what: "asked", who: row.requester, at: row.created_at, text: row.text }];
  const reply = (draft, by, answer, confirms, replaces) => {
    if (by) list.push({ what: "prepared", who: by, at: draft?.created_at ?? null, text: draft?.text ?? null, source: draft?.source ?? null, sheet: draft?.sheet ?? null, hidden: !draft });
    if (!answer) return;
    if (confirms) return list.push({ what: "confirms", who: answer.confirmed_by ?? answer.author, at: answer.last_confirmed_at });
    list.push({ what: !by ? "answered" : draft && draft.text !== answer.text ? "corrected" : "approved", who: answer.author, at: answer.created_at, text: answer.text, source: answer.source, sheet: answer.sheet, replaces });
  };
  for (const { draft, draft_by, answer, feedback } of row.rounds) {
    reply(draft, draft_by, answer);
    list.push({ what: "back", who: feedback.author, at: feedback.created_at, text: feedback.text });
  }
  const last = row.answer?.revision > row.rounds.length ? row.answer : null;
  reply(row.draft, row.draft_by, last, row.confirms, row.replaces);
  if (row.state === "closed") list.push({ what: "closed", who: row.closed_by, at: row.closed_at });
  return list;
}
/** What the notice is about: the answer this person had, and the one there is. */
export const before = (row) => row.replaces?.answer ?? row.rounds.at(-1)?.answer ?? null;
export { first };
