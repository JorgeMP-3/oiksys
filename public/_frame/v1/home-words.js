// OikSys frame v1 · what each thing of Inicio says: the line under its name, what was said of it, and how what could not be read is called.
// **It is the only place for the page and for the agent of its person** (home-view.js; src/agent-home.mjs, docs/contracts/oiksys-agent-home-v1.md),
// as home-model.js is of which rows there are and in which order. No DOM here (tests/home-words.test.mjs).
import T from "./es-work.js";
import I from "./es-home.js";
import { notedBy } from "./home-model.js";
import { lineOfLeft, talkOfLeft } from "./left-home.js";
import { agoMoment, forDay, namedDay } from "./work-dates.js";

const t = T.home;
const daysTo = (row) => Math.round((Date.parse(row.due + "T12:00:00Z") - Date.parse(row.today + "T12:00:00Z")) / 86_400_000);
export const nameOf = (row) => row.shows?.name || row.title;
/** What a row is, in a word: the name of its application, or the one of its source. */
export const labelOf = (row) => row.label ?? t.sources[row.source];
export const dayOf = (row) => (row.due ? forDay(row.due, row.today) : "");
/** Whether it was withdrawn: it is told once, and nobody has to do anything with it. */
export const isGone = (row) => row.kind === "withdrawn";
/** Its hour, with the day: «Hoy, a las 12:30». Once it is past, «Era hoy, a las 12:30». */
const hourOf = (row, past = false) => (past ? I.wasAt : I.at)(I.for(namedDay(row.due, row.today) || dayOf(row)), row.shows.hour);

/**
 * The words of a person's Inicio.
 * @param {{ data: { person?: { id: string, name?: string }, time_zone?: string, catalogue?: object[] }, timeZone?: string, now?: () => Date }} o
 *   `timeZone`: where whoever reads is, for the moments. Without it, where this browser is
 */
export function homeWords({ data, timeZone, now = () => new Date() }) {
  const clock = new Intl.DateTimeFormat("es-ES", { timeZone: data.time_zone, hour: "numeric", minute: "2-digit" }), ago = (at) => agoMoment(at, now(), timeZone);
  /** Whose an appointment is, when it is not of whoever looks. */
  const noted = (row) => { const name = notedBy(row, data.person)?.name; return name ? I.noted(I.given(name)) : ""; };
  /** Who withdrew what waited for them, and at what time of today, where the company is. */
  const withdrew = (row, name) => I.withdrew(name, clock.format(new Date(row.at)));
  // Its client is beside it already, with its logo and its name in words.
  const besides = ({ context, client }) => (client?.name ? context.split(" · ").filter((part) => part !== client.name).join(" · ") : context);
  const plain = (text) => (text ? [{ text }] : []);
  /**
   * The line under its name: who is waiting and for when, or what is known of it. In pieces, one after the other as they are, and nothing if there is
   * nothing to say. `mark`: the ones that stand out, `late` or `warn`. `quote`: what somebody wrote, that is not ours: an agent has it apart, in `talkOf`.
   * @returns {{ text: string, mark?: "late" | "warn", quote?: true }[]}
   */
  function lineOf(row) {
    if (isGone(row)) return plain(withdrew(row, row.shows.person?.name && I.given(row.shows.person.name)));
    if (row.left) return [{ text: lineOfLeft(row) }, ...(row.urgency === "late" ? [{ text: " · " }, { text: dayOf(row), mark: "late" }] : [])];
    const { person, asks, hour, back } = row.shows ?? {}, day = dayOf(row), late = row.urgency === "late", app = row.out ? t.sources.notifications : "";
    if (hour && day) return plain([hourOf(row, row.urgency === "past"), noted(row)].filter(Boolean).join(" · "));
    // What has to be changed, and not only that something has.
    if (back) return [{ text: I.asks(person?.name ? I.given(person.name) : "", asks) }, { text: I.words(back), quote: true }];
    if (person?.name && asks) return plain(row.due ? I.needs(I.given(person.name), daysTo(row), day) : I.asks(I.given(person.name), asks));
    if (late) return [{ text: I.expired(day), mark: "late" }, ...plain(app && `, en ${app}`)];
    const said = [day && row.source !== "handed" ? I.for(day) : "", row.kind === "work" ? "" : besides(row), row.kind === "notice" ? ago(row.at) : "", row.shared ? t.team : ""].filter(Boolean).join(" · ");
    return row.urgent ? [{ text: I.urgent, mark: "warn" }, ...plain(said && " · " + said)] : plain(said);
  }
  /** The same line for the agent of its person, without what somebody wrote, that goes apart. What goes to one person or place has its own (`toldOf` of proposals-model.js). */
  const toldOf = (row) => lineOf(row).filter(({ quote }) => !quote).map(({ text }) => text).join("");
  /**
   * Who has said what of it, as a person would tell it: the words of the time before, the change that somebody asks for, and since when.
   * @returns {{ person: object | null, quote?: string, text?: string, small: string, paper?: true }[]}  `quote`: what that person wrote, as they did. `paper`: the page has it on its paper
   */
  function talkOf(row) {
    const { person, asks, since, before, back } = row.shows ?? {}, out = [];
    if (isGone(row)) out.push({ person, text: withdrew(row, person?.name), small: "" });
    if (before) out.push({ person: before.person ?? null, quote: before.text, small: before.person?.id === data.person?.id ? I.yourWords(ago(before.at)) : I.theirWords(before.person?.name, ago(before.at)) });
    if (back) out.push({ person, quote: back, small: [I.asks(person?.name ?? "", asks), ago(since)].filter(Boolean).join(" · ") });
    else if (person?.name && asks) out.push({ person, text: I.asks(person.name, asks), small: since ? I.since(ago(since)) : "" });
    if (row.left) out.push(...talkOfLeft(row, ago));
    if (noted(row)) out.push({ person, text: I.noted(person.name), small: "" });
    return out;
  }
  // A source that is an application of the installation is said by the name that the company reads in the menu.
  const appOf = (id) => data.catalogue?.flatMap((group) => group.items).find((item) => "app:" + item.id === id);
  /** How each source is called when something of it could not be read, once each. */
  const sourceNames = (ids) => [...new Set(ids.map((id) => t.missingNames[id === "signals" ? "ads" : id] ?? appOf(id)?.label))];
  return { lineOf, toldOf, talkOf, noted, sourceNames, since: (at) => I.since(ago(at)) };
}
