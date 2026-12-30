// OikSys frame v1 · what waits for this person, for the search box on any page: the rows of Inicio, each source with its own
// read and its own permission (home-reads.js). No DOM here (tests/search-waiting.test.mjs).
//
// A key asks nobody for them: they are read once there is something to look for, and again when they are FRESH ms old. Each
// answer of the search brings `permisos`, a mark of what this person may do at that moment (oiksys-busqueda.v1). What was read
// with another mark is dropped before anybody looks through it: of what has been taken from them nothing is found, not even
// its title. Without a mark nobody knows, and nothing is found either: it says that it could not look there.
import { homeReads } from "./home-reads.js";
import { addressOf, flat, isAbsent, listsOf } from "./home-model.js";
import { shortDay } from "./work-dates.js";
import { fold, MOST } from "./search-model.js";
import { visible } from "./typed.js";
import W from "./es-work.js";
import ES from "./es.js";

export const FRESH = 30_000;
// The rows of the portal itself are one group, and those of each application, another.
const OWN = "inicio", t = W.home, s = ES.search;
// As it is read: without what draws nothing, that would keep a word from being found.
const seen = (text) => fold(text.replace(/[\p{Cc}\p{Cf}]/gu, ""));
const groupOf = (source) => (source.startsWith("app:") ? source : OWN);

/**
 * @param {object} o
 * @param {object} o.data  what the server wrote for this person: which sources there are, and the applications
 * @param {(url: string, options?: object) => Promise<any>} o.read  the read of the page: it rejects with `status`
 * @param {Record<string, string>} o.pages  pages.js
 * @param {() => unknown} o.changed  a source has answered
 */
export function createWaiting({ data, read, pages, changed, now = Date.now }) {
  // mark: with which permissions; at: since when; answers: what each source said; asked: the ones that have not answered yet.
  let round = null;
  const labelOf = (source) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === source)?.label;
  const names = (ids) => [...new Set(ids.map((id) => labelOf(id) ?? t.missingNames[id === "signals" ? "ads" : id] ?? s.mine))];
  const groupNames = (ids) => [...new Set(ids.map((id) => labelOf(id) ?? s.mine))];

  /** Reads every source. `before`: what each one said with these same permissions, which counts until it answers again. */
  function begin(mark, before = new Map()) {
    const { sources } = homeReads({ data, read, pages }), mine = round = { mark, at: now(), answers: before, asked: new Set(Object.keys(sources)) };
    for (const [id, ask] of Object.entries(sources)) ask().catch((error) => (isAbsent(error) ? [] : null)).then((rows) => {
      if (round !== mine) return;
      mine.asked.delete(id);
      mine.answers.set(id, rows);
      changed();
    });
  }

  /** What can be read under a row, and so what it is found by: what it is, of which client, and for when. */
  function contextOf(row) {
    const { client, label, source, due, urgency, today } = row, day = due ? shortDay(due, today) : "";
    const whose = client?.name && !row.context.includes(client.name) ? [client.name, row.context] : [row.context];
    return [groupOf(source) === OWN ? label ?? t.sources[source] : "", ...whose, urgency === "late" ? t.late(day) : day].filter(Boolean).join(" · ");
  }
  const itemOf = (row, view) => ({ title: visible(row.title), context: visible(contextOf(row)),
    url: groupOf(row.source) === OWN ? pages.home + addressOf("", { view, open: row.key }) : row.href });

  return {
    /** The person comes to the box: what there is, if it is old, is read again, and meanwhile it counts. */
    refresh() { if (round && !round.asked.size && now() - round.at >= FRESH) begin(round.mark, round.answers); },
    /**
     * What waits for this person and has all the words of `text`.
     * @param {string} text
     * @param {string | null} mark  `permisos` of the answer to this same text
     * @returns {{ groups: { id: string, title: string, items: { title: string, url: string, context: string }[] }[], failed: string[], partial: string[], more: string[], pending: string[] }}
     *   By name: `failed`, where it could not look; `partial`, what was read by halves; `more`, what had more than MOST; `pending`, what has not answered yet.
     */
    find(text, mark) {
      if (!mark) { round = null; return { groups: [], failed: groupNames(data.sources ?? []), partial: [], more: [], pending: [] }; }
      if (round?.mark !== mark) begin(mark);
      const { answers, asked } = round, said = [...answers.values()].filter(Boolean), told = (field) => said.flatMap((rows) => rows[field] ?? []);
      const lists = listsOf(said.flat(), { now: new Date(now()), timeZone: data.time_zone }), words = seen(text).split(/\s+/).filter(Boolean);
      // A group is shown whole: the one of the portal waits for its last source, which are all quick.
      const waits = new Set([...asked].filter((id) => !answers.has(id)).map(groupOf)), found = new Map(), more = [];
      for (const view of ["mine", "coming", "arrived"]) for (const row of flat(lists, view)) {
        // `offers:…` and `ads:…` come from one read, and are of the portal.
        const id = groupOf(row.source), item = itemOf(row, view), title = seen(item.title), all = `${title} ${seen(item.context)}`;
        if (waits.has(id) || !item.url || !words.length || !words.every((word) => all.includes(word))) continue;
        found.set(id, [...found.get(id) ?? [], { item, named: words.every((word) => title.includes(word)) }]);
      }
      const order = [...new Set((data.sources ?? []).map(groupOf))].filter((id) => id !== OWN).concat(OWN).filter((id) => found.has(id));
      const groups = order.map((id) => {
        const hits = found.get(id).sort((a, b) => b.named - a.named);
        if (hits.length > MOST) more.push(id);
        return { id, title: labelOf(id) ?? s.groups[OWN], items: hits.slice(0, MOST).map(({ item }) => item) };
      });
      const down = [...answers].filter(([, rows]) => rows === null).map(([id]) => id);
      return { groups, more: groupNames(more), failed: names([...down, ...told("missing")]), partial: names([...told("partial"), ...told("more").map(({ id }) => id)]),
        pending: groupNames([...waits]) };
    },
  };
}
