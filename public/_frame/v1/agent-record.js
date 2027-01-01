// OikSys frame v1 · what each agent has done, without the DOM: which clients it consulted each day, and each change that it proposed with its yes and
// its result apart. What an answer means is in agent-reads.js, how it is drawn in agent-record-view.js.
import D from "./es-agent-record.js";
import { fold } from "./search-model.js";

const DAY = 86_400_000, at = (one) => Date.parse(one.at), last = (a, b) => (at(a) >= at(b) ? a.at : b.at);

/**
 * What the agents read and what they asked for, together: `{ days, rows: [{ agent, person, at, days: Map(day → [{ client, at, parts }]) }], cut }`. In a day,
 * each client is there once, with the last time. `parts`: `{ kind: "texts", known, questions, at }`, or `{ kind: "asked", app, times, at }`.
 * What is only of the person has the program in the place of the client, and `read` and `purpose`: which read it was, and what its card calls it.
 * `cut`: there is more in those thirty days. Where one of the two lists ends the other ends too: a day would look as if nothing else had been read.
 */
export function consulted({ lines, total, asked }) {
  const short = [[lines, total], [asked.lines, asked.total]].filter(([own, all]) => all > own.length), from = Math.max(...short.map(([own]) => (own.length ? at(own.at(-1)) : 0)), 0);
  const days = new Set(), rows = new Map();
  const put = (one, client, part) => {
    const row = rows.get(one.agent.id) ?? rows.set(one.agent.id, { agent: one.agent, person: one.person, at: one.at, days: new Map() }).get(one.agent.id);
    const cell = row.days.get(one.day) ?? row.days.set(one.day, new Map()).get(one.day), own = cell.get(client.id) ?? cell.set(client.id, { client, at: one.at, parts: [] }).get(client.id);
    const same = part.app && own.parts.find((other) => other.app?.id === part.app.id && other.read === part.read);
    days.add(one.day);
    row.at = last(row, one); own.at = last(own, one);
    // «My tasks» of one client and of all of them are two lines of the same thing.
    if (same) Object.assign(same, { times: same.times + part.times, at: last(same, part) }); else own.parts.push(part);
  };
  for (const one of lines) if (at(one) >= from) put(one, one.client, { kind: "texts", known: one.known, questions: one.questions, at: one.at });
  for (const one of asked.lines) if (at(one) >= from) for (const client of one.clients) put(one, client, { kind: "asked", app: one.app, ...(client.program ? { read: one.read, purpose: one.purpose } : {}), times: one.times, at: one.at });
  const sorted = [...rows.values()].map((row) => ({ ...row, days: new Map([...row.days].map(([day, cell]) => [day, [...cell.values()].sort((a, b) => at(b) - at(a))])) })).sort((a, b) => at(b) - at(a));
  return { days: [...days].sort(), rows: sorted, cut: short.length > 0 };
}
/** `count` of those days, the last ones, or as many before as `back` says. Today is always the last one, also when nothing was read. */
export function shownDays(days, today, count, back = 0) {
  const all = days.includes(today) ? days : [...days, today].sort(), end = Math.max(all.length - back * count, Math.min(count, all.length));
  return { days: all.slice(Math.max(end - count, 0), end), before: end > count, after: end < all.length };
}

/** How each state is said: who answered, and what is known of the doing. `tone`: open, it is not over or nobody knows; done; no. */
const TONES = { waiting: "open", doing: "open", partly: "open", unknown: "open", done: "done", discarded: "no", expired: "no", withdrawn: "no", refused: "no" };
const sum = (one, key) => one.clients.reduce((all, client) => all + client[key], 0);
export const counted = (one) => ({ things: one.things ?? sum(one, "things"), made: sum(one, "made"), unknown: sum(one, "unknown") });
/** One mark for each thing: `done`, `doubt`, nobody knows, or `none`. */
export const marksOf = ({ things, made, unknown }) => [...Array(made).fill("done"), ...Array(unknown).fill("doubt"), ...Array(things - made - unknown).fill("none")];
/**
 * A change as it is told. `yes`: `{ what, at }`, who answered; and `result`: `{ what, tone }`, apart from it. A yes that is there with nothing after it did
 * nothing: the company had that program turned off for agents (`off`). `closed`: it waits, and its person cannot answer it now. `taken`: the agent itself took it back.
 */
export function told({ state, closed, taken, prepared, yes, at: moment }) {
  const ends = ["waiting", "discarded", "expired", "withdrawn"].includes(state), lapses = new Date(Date.parse(prepared) + DAY).toISOString();
  const answer = state === "waiting" ? { what: closed ? "closed" : yes ? "again" : "waiting", at: lapses } : yes ? { what: "yes", at: yes } : { what: { discarded: "no", withdrawn: taken ? "taken" : "withdrawn" }[state] ?? "expired", at: moment };
  return { yes: answer, result: { what: ends && yes ? "off" : ends && state !== "waiting" ? "refused" : state, tone: TONES[state] } };
}
/** What a change is called: «Pasar 3 tareas a Nora». */
export const whatOf = (one) => D.what({ ...one, app: one.app.name, things: counted(one).things, to: one.to?.name });
/** A change in the words of its row, that are the same for its person and for their agent. `when(iso)`: a moment as it is read. `who`: the name of its person, or null when it is whoever reads.
 * `changed`: when its agent changed it, while it waited. */
export function saidOf(one, when, who = null) {
  const { yes, result } = told(one), at = when(yes.at);
  return { what: whatOf(one), changed: one.changed ? D.changed(who, when(one.prepared)) : null, yes: D.yes[yes.what](who), when: D.when[yes.what]?.(at) ?? at.replace(/^./, (letter) => letter.toUpperCase()), result: D.result[result.what]({ ...counted(one), change: one.change, personal: one.personal, app: one.app.name }) };
}
/** The changes of a tone, or `all`, whose words have each one of those that somebody writes. `words(one)`: what is read in its row. */
export function chosenOf(changes, { tone, text }, words) {
  const wanted = fold(text).split(/\s+/).filter(Boolean);
  return changes.filter((one) => (tone === "all" || TONES[one.state] === tone) && (!wanted.length || wanted.every((word) => fold(words(one)).includes(word))));
}
// Nobody writes in the portal that they have looked: after a week it is no longer news, and it stays in its row.
const NEWS = 7 * DAY;
/** The last change of which nobody knows something, to be said first: `{ one, clients, count }`, only of the clients where it is. Or null. */
export function doubtOf(changes, now = Date.now()) {
  const [one] = changes.filter((change) => ["partly", "unknown"].includes(change.state) && sum(change, "unknown") > 0 && now - at(change) < NEWS).sort((a, b) => at(b) - at(a));
  return one ? { one, clients: one.clients.filter((client) => client.unknown), count: sum(one, "unknown") } : null;
}
/** The agents whose person has another one: only those need their own name to be told apart. */
export function named(agents) {
  const of = new Map();
  for (const { id, person } of agents) of.set(person?.id ?? "", (of.get(person?.id ?? "") ?? new Set()).add(id));
  return new Set([...of.values()].filter((own) => own.size > 1).flatMap((own) => [...own]));
}
/** What there is of one agent alone. */
export function onlyOf({ lines, total, asked, changes, ...rest }, id) {
  const own = (list) => list.filter((one) => one.agent.id === id), some = (all) => ({ ...all, lines: own(all.lines) });
  return { ...rest, lines: own(lines), total, asked: some(asked), changes: some(changes) };
}
