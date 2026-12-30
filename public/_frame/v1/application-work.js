// OikSys frame v1 · what an application of the installation shows of a piece of work, in Inicio and in the page of a client: its
// picture, who asks for it, what is asked of whoever looks, since when and at what hour (docs/contracts/oiksys-work-v1.md, «What an
// item can show»). No DOM here. What is not right is left out and the rest stays: an application of before may have sent
// something under one of these names, that nobody read.
import { displayDate } from "../../display-dates.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/, INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/, HOUR = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LONG = { title: 200, alt: 200, asks: 80, state: 40, text: 200 }, SIDE = 20_000, MOST = 60, LATE = 2_000;
// What does not show, or changes how the rest is read, is not taken for words.
const line = (value, most) => {
  const said = typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim() : "";
  return Array.from(said).length > most ? Array.from(said).slice(0, most - 1).join("").trimEnd() + "…" : said;
};
// After the folder, only names and a query: nothing that a server on the way could read as the way out of it, nor a place that
// is not of the application itself (`_key`, `_shell`).
const INSIDE = /^[a-z0-9][\w.-]*(?:\/[a-z0-9][\w.-]*)*(?:\?[\w.~%&=,:+-]*)?$/i;
/**
 * The address of a picture, or null. It is read with the session of the person, so it can only be one of the same folder as
 * `from`, the address that the manifest gives and that the application answers there.
 */
export function pictureAt(address, from) {
  const folder = from.slice(0, from.lastIndexOf("/") + 1);
  return typeof address === "string" && address.length <= 500 && folder.startsWith("/api/") && address.startsWith(folder) && INSIDE.test(address.slice(folder.length)) ? address : null;
}
const side = (value) => Number.isInteger(value) && value > 0 && value <= SIDE;
function pictureOf(value, from) {
  const src = pictureAt(value?.src, from), alt = line(value?.alt, LONG.alt);
  return src && alt && side(value.width) && side(value.height) ? { src, small: pictureAt(value.small, from) ?? src, width: value.width, height: value.height, alt } : null;
}

/**
 * @param {object} item  as the application sends it
 * @param {string} from  the address it was read from
 * @returns {{ name: string, hour: string, picture: { src: string, small: string, width: number, height: number, alt: string } | null,
 *   person: { id: string, name: string } | null, asks: string, since: string | null }}
 *   `name`, the title without its hour. `person.name` is empty until namePeople(), and stays so when nobody may know it
 */
export function shownOf(item, from) {
  const title = line(item.title, LONG.title), hour = HOUR.test(item.time ?? "") ? item.time : "", { since } = item;
  return { name: (hour && title.startsWith(hour + " · ") && title.slice(hour.length + 3).trim()) || title, hour, picture: pictureOf(item.picture, from),
    person: PERSON.test(item.person?.id ?? "") ? { id: item.person.id, name: "" } : null, asks: line(item.asks, LONG.asks),
    since: INSTANT.test(since ?? "") && displayDate(since) ? since : null };
}

/**
 * The pieces of a client, in the block of an application: what each one shows and how it is. Empty when one of them is not right,
 * and then the lines of the block say it, as before.
 * @param {{ endpoint: string, href: string }} block
 */
export function worksOf(body, { endpoint, href }) {
  const all = Array.isArray(body.work) ? body.work : [], seen = new Set();
  const right = (item) => typeof item?.id === "string" && item.id.trim() && !seen.has(item.id) && seen.add(item.id) && line(item.title, LONG.title) && line(item.state, LONG.state);
  if (!all.every(right)) return { work: [], more: 0 };
  return { more: Number.isSafeInteger(body.more) && body.more > 0 ? body.more : 0, work: all.map((item) => ({ id: item.id, ...shownOf(item, endpoint), state: line(item.state, LONG.state), done: item.done === true,
    due: DAY.test(item.due ?? "") && displayDate(item.due) ? item.due : null, text: line(item.text, LONG.text), href: `${href}?item=${encodeURIComponent(item.id)}` })) };
}

/**
 * Writes the name of each person in what is shown (docs/contracts/oiksys-bff-people-v1.md). What waits for it does not wait long:
 * without the names it says what is asked, and not who.
 * @param {(url: string, o?: object) => Promise<any>} read
 * @param {{ person: { id: string, name: string } | null }[]} shown
 */
export async function namePeople(read, shown) {
  const people = shown.flatMap(({ person }) => person ?? []), ids = [...new Set(people.map(({ id }) => id))].sort(), asked = [];
  for (let from = 0; from < ids.length; from += MOST) asked.push(read("/api/bff/v1/people?ids=" + ids.slice(from, from + MOST).join(), { timeout: LATE }).then((body) => (Array.isArray(body?.people) ? body.people : []), () => []));
  const names = new Map((await Promise.all(asked)).flat().map((one) => [one?.id, line(one?.name, LONG.title)]));
  for (const person of people) person.name = names.get(person.id) ?? "";
}
