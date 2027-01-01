// OikSys frame v1 · the work of this person, for the search box on any page: what the applications that look by themselves find,
// and of the rest, the rows of Inicio. No DOM here (tests/search-waiting.test.mjs).
//
// An application with `search` is asked for each text (oiksys-work-v1.md, «What an application finds»): it finds also what waits
// for nobody, and says it with the permissions of that moment. The rows of Inicio have each source with its own read and its own
// permission (home-reads.js).
//
// A key asks nobody for them: they are read once there is something to look for, and again when they are FRESH ms old. Each
// answer of the search brings `permisos`, a mark of what this person may do at that moment (oiksys-busqueda.v1). What was read
// with another mark is dropped before anybody looks through it: of what has been taken from them nothing is found, not even
// its title. Without a mark nobody knows, and nothing is found either: it says that it could not look there.
import { homeReads } from "./home-reads.js";
import { foundOf, namePeople } from "./application-work.js";
import { addressOf, flat, isAbsent, listsOf, localDay } from "./home-model.js";
import { namedDay, shortDay } from "./work-dates.js";
import { askedOf } from "./search-asked.js";
import { fill, MOST } from "./search-model.js";
import { has, orderOf, seen, wordsOf } from "./search-words.js";
import { visible } from "./typed.js";
import W from "./es-work.js";
import ES from "./es.js";

// What was read more than KEPT ago says nothing any more: it is waited for, as the first time.
export const FRESH = 30_000, KEPT = 5 * 60_000;
// The rows of the portal itself are one group, and those of each application, another.
const OWN = "inicio", t = W.home, s = ES.search;
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const pastDay = (day, today) => "el " + new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", day: "numeric", month: "long", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }).format(new Date(day + "T12:00:00Z"));
const groupOf = (source) => (source.startsWith("app:") ? source : OWN);
// How long an application has to answer, in ms.
const ANSWERS = 5_000;

/**
 * @param {object} o
 * @param {object} o.data  what the server wrote for this person: which sources there are, and the applications
 * @param {(url: string, options?: object) => Promise<any>} o.read  the read of the page: it rejects with `status`
 * @param {Record<string, string>} o.pages  pages.js
 * @param {() => unknown} o.changed  a source has answered
 */
export function createWaiting({ data, read, pages, changed, now = Date.now }) {
  // mark: with which permissions; at: since when; answers: what each source said, with the moment it was asked; asked: the ones that have not answered yet.
  let round = null;
  // text: what the applications were asked the last time; answers: what each one found, or null; names: of the clients, with their moment.
  let looked = null, names = null;
  const lookers = (data.catalogue?.find((group) => group.id === "applications")?.items ?? []).filter((one) => one.search), byThemselves = new Set(lookers.map((one) => "app:" + one.id));
  // The rows of those that look by themselves are not read.
  const rest = { ...data, sources: (data.sources ?? []).filter((id) => !byThemselves.has(id)) };
  const labelOf = (source) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === source)?.label;
  const sourceNames = (ids) => [...new Set(ids.map((id) => labelOf(id) ?? t.missingNames[id === "signals" ? "ads" : id] ?? s.groups.inicio))];
  const groupNames = (ids) => [...new Set(ids.map((id) => labelOf(id) ?? s.groups.inicio))];

  /** Reads every source. `before`: what each one said with these same permissions, which counts until it answers again, KEPT at most. */
  function begin(mark, before = new Map()) {
    const { sources } = homeReads({ data: rest, read, pages }), mine = round = { mark, at: now(), answers: before, asked: new Set(Object.keys(sources)) };
    for (const [id, ask] of Object.entries(sources)) ask().catch((error) => (isAbsent(error) ? [] : null)).then((rows) => {
      if (round !== mine) return;
      mine.asked.delete(id);
      mine.answers.set(id, { rows, at: mine.at });
      changed();
    });
  }

  /** The clients of this person, by their identifier. What was not read is asked again. */
  function clients() {
    if (names && now() - names.at < FRESH) return names.read;
    const mine = names = { at: now(), read: read("/api/bff/v1/my-clients").then((body) => new Map(body.clients.map((one) => [one.id, one]))) };
    mine.read.catch(() => { if (names === mine) names = null; });
    return mine.read;
  }
  /** Asks the applications that look by themselves, once for each text. */
  function ask(text) {
    if (looked?.text === text || !lookers.length) return;
    const mine = looked = { text, answers: new Map(), asked: new Set(byThemselves) };
    for (const app of lookers) clients().then(async (theirs) => {
      const { url, cut } = askedOf(app.search, text, new Map([...theirs].map(([id, { name }]) => [id, name]))), { found, more, incomplete } = foundOf(await read(url, { timeout: ANSWERS }), app);
      await namePeople(read, found.map(({ shows }) => shows));
      // Its logo and its colour go with the name: the piece that opens in large shows whose it is, as the list does.
      for (const { client } of found) { const { name = "", logo, colour } = theirs.get(client.id) ?? {}; Object.assign(client, { name, ...(logo && { logo }), ...(colour && { colour }) }); }
      return { cut: cut || incomplete, more, found };
    }).catch((error) => (isAbsent(error) ? { found: [] } : null)).then((answer) => {
      if (looked !== mine) return;
      mine.asked.delete("app:" + app.id);
      mine.answers.set("app:" + app.id, answer);
      changed();
    });
  }
  /** One that an application has found. The day of what is done and has no hour says nothing now. One with its picture opens over the page: `row`. */
  function foundItem(row, today) {
    const day = row.done && !row.shows.hour ? null : row.due, { also, ...item } = itemOf({ ...row, context: row.state, due: day, urgency: day && day < today ? "late" : "", today });
    return row.shows.picture ? { ...item, row: { ...row, today } } : item;
  }

  /** The line under a row: what it is and of whom, what is asked of this person, and for when. */
  function lineOf({ source, client, label, context, due, urgency, today, shows, left, checked }) {
    const app = groupOf(source) === OWN ? null : source.slice(4), name = label ?? t.sources[source] ?? "", whose = client?.name ?? "";
    const [of, alone] = s.said.work[app] ?? [s.said.other, name];
    // Of a request, who makes it says it better than its state.
    const asked = shows?.person?.name && shows.asks ? fill(s.said.asks, { person: shows.person.name.split(" ")[0], asks: shows.asks }) : context.split(" · ").filter((part) => part && part !== whose).join(". ");
    const day = due && (["ayer", "hoy", "mañana"].find((one) => one === shortDay(due, today)) ?? (due < today ? pastDay(due, today) : namedDay(due, today)));
    const when = !day ? "" : shows?.hour ? fill(s.said.at, { day, hour: shows.hour }) : fill(urgency === "late" ? s.said.late : s.said.due, { day });
    return [whose ? fill(of, { name, client: whose }) : alone, left?.check || checked, asked, when].filter(Boolean).map(capital).join(". ");
  }
  /** What is seen of a row; and `also`, what it is found by besides. */
  const itemOf = (row, view) => ({ title: visible(row.shows?.hour ? row.shows.name : row.title), context: visible(lineOf(row)), also: visible([row.title, row.context, row.label ?? t.sources[row.source] ?? ""].join(" ")),
    url: groupOf(row.source) === OWN ? pages.home + addressOf("", { view, open: row.key }) : row.href,
    look: row.shows?.picture ? { picture: row.shows.picture.small } : { icon: row.icon ?? "home" } });

  /** Looks through what waits for this person, and puts what it finds, and what it could not read, in `into`. */
  function waiting(text, mark, by, { found, failed, partial, pending }) {
    if (round?.mark !== mark || (!round.asked.size && now() - round.at >= KEPT)) begin(mark);
    const { asked } = round, answers = new Map([...round.answers].filter(([, { at }]) => now() - at < KEPT).map(([id, { rows }]) => [id, rows])), said = [...answers.values()].filter(Boolean), told = (field) => said.flatMap((rows) => rows[field] ?? []);
    const lists = listsOf(said.flat(), { now: new Date(now()), timeZone: data.time_zone }), words = wordsOf(seen(text));
    // A group is shown whole: the one of the portal waits for its last source, which are all quick.
    const waits = new Set([...asked].filter((id) => !answers.has(id)).map(groupOf));
    for (const view of ["mine", "coming", "past", "arrived"]) for (const row of flat(lists, view)) {
      // `offers:…` and `ads:…` come from one read, and are of the portal.
      const id = groupOf(row.source), { also, ...item } = itemOf(row, view), title = seen(item.title), all = `${title} ${seen(item.context)} ${seen(also)}`;
      if (waits.has(id) || !item.url || !words.length || !words.every((word) => has(all, word))) continue;
      found.set(id, [...found.get(id) ?? [], { item, by: by(title, all) }]);
    }
    failed.push(...sourceNames([...[...answers].filter(([, rows]) => rows === null).map(([id]) => id), ...told("missing")]));
    partial.push(...sourceNames([...told("partial"), ...told("more").map(({ id }) => id), ...[...answers].filter(([, rows]) => rows?.lacking?.length).map(([id]) => id)]));
    pending.push(...groupNames([...waits]));
  }

  return {
    /** The person comes to the box: what there is, if it is old, is read again, and meanwhile it counts. */
    refresh() { looked = null; if (round && !round.asked.size && now() - round.at >= FRESH) begin(round.mark, round.answers); },
    /** What the box is about to look for: the applications are asked while the portal answers. */
    ask,
    /**
     * The work of this person that has all the words of `text` that count.
     * @param {string} text
     * @param {string | null} mark  `permisos` of the answer to this same text
     * @param {(name: string, all: string) => number} [by]  what goes first: `orderOf` or, for the second look, `shareOf` of the whole question
     * @returns {{ groups: { id: string, items: { title: string, url: string, context: string, look: object }[] }[], failed: string[], partial: string[], more: string[], pending: string[] }}
     *   By name: `failed`, where it could not look; `partial`, what was read by halves; `more`, what had more than MOST; `pending`, what has not answered yet.
     */
    find(text, mark, by = orderOf(seen(text))) {
      ask(text);
      const found = new Map(), more = [], failed = [], partial = [], pending = [];
      if (mark) waiting(text, mark, by, { found, failed, partial, pending });
      else { round = null; failed.push(...groupNames(rest.sources)); }
      const today = localDay(new Date(now()), data.time_zone);
      for (const app of lookers) {
        const id = "app:" + app.id, answer = looked.answers.get(id);
        if (!answer) { (looked.asked.has(id) ? pending : failed).push(app.label); continue; }
        if (answer.found.length) found.set(id, answer.found.map((one) => foundItem(one, today)).map((item) => ({ item, by: by(seen(item.title), seen([item.title, item.context, item.also].join(" "))) })));
        if (answer.more) more.push(id);
        if (answer.cut) partial.push(app.label);
      }
      const order = [...new Set([...(data.sources ?? []).map(groupOf), ...byThemselves])].filter((id) => id !== OWN).concat(OWN).filter((id) => found.has(id));
      const groups = order.map((id) => {
        const hits = found.get(id).sort((a, b) => b.by - a.by);
        if (hits.length > MOST) more.push(id);
        return { id, items: hits.slice(0, MOST).map(({ item }) => item) };
      });
      return { groups, more: groupNames(more), failed, partial, pending };
    },
  };
}
