// OikSys frame v1 · what each agent has done, without the DOM: what it read, what it asked each application for and each change that it proposed,
// in one list by days and by agents. What an answer means is in agent-reads.js, how it is drawn in agent-record-view.js.

/**
 * What `readsOf` gives, by days, the last one first, and in each day by agents: `{ days: [{ day, agents: [{ agent, person, changes, reads }] }], cut }`.
 * `cut`: there is more in those thirty days. Where one of the lists ends, the others end too: a day would look as if nothing else had been done.
 */
export function daysOf({ lines, total, asked, changes }) {
  const lists = [[lines, total], [asked.lines, asked.total], [changes.lines, changes.total]], short = lists.filter(([own, all]) => all > own.length);
  const from = Math.max(...short.map(([own]) => Date.parse(own.at(-1)?.at ?? 0)), 0), days = new Map();
  const every = [...lines.map((one) => ({ kind: "texts", one })), ...asked.lines.map((one) => ({ kind: "asked", one })), ...changes.lines.map((one) => ({ kind: "change", one }))]
    .filter(({ one }) => Date.parse(one.at) >= from).sort((a, b) => Date.parse(b.one.at) - Date.parse(a.one.at));
  for (const { kind, one } of every) {
    const agents = days.get(one.day) ?? days.set(one.day, new Map()).get(one.day);
    const own = agents.get(one.agent.id) ?? agents.set(one.agent.id, { agent: one.agent, person: one.person, changes: [], reads: [] }).get(one.agent.id);
    own[kind === "change" ? "changes" : "reads"].push({ kind, ...one });
  }
  return { days: [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, agents]) => ({ day, agents: [...agents.values()] })), cut: short.length > 0 };
}
/** The first days, with at least `enough` things among all of them, and the rest. */
export function firstDays(days, enough) {
  let seen = 0, n = 0;
  while (n < days.length && seen < enough) seen += days[n++].agents.reduce((all, one) => all + one.changes.length + one.reads.length, 0);
  return [days.slice(0, n), days.slice(n)];
}

/**
 * The yes, the doing and what is known of the result are three things, each with its own mark: `yes`, it happened; `no`, it did not; `wait`, it can
 * still happen; `doubt`, nobody knows. A yes that is there with nothing after it did nothing: the company had that program turned off for agents.
 */
export function stepsOf({ state, prepared, yes, at }) {
  const ends = ["waiting", "discarded", "expired", "withdrawn"].includes(state);
  const last = {
    waiting: [["wait", yes ? "again" : "waiting"]], discarded: [["no", "no", at]], expired: [...(yes ? [] : [["no", "nobody"]]), ["no", "expired", at]], withdrawn: [...(yes ? [] : [["no", "nobody"]]), ["no", "withdrawn", at]],
    doing: [["wait", "doing"]], done: [["yes", "done", at]], partly: [["doubt", "partly", at]], refused: [["no", "refused", at]], unknown: [["doubt", "unknown"]],
  }[state];
  return [["yes", "prepared", prepared], ...(yes ? [["yes", "yes", yes]] : []), ...(yes && ends ? [["no", "off"]] : []), ...last].map(([mark, what, when = null]) => ({ mark, what, at: when }));
}
