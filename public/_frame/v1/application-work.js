// OikSys frame v1 · what an application of the installation shows of a piece of work, in Inicio and in the page of a client: its
// picture, who asks for it, what is asked of whoever looks, since when and at what hour, what this person can answer, the version
// before and what was done lately (docs/contracts/oiksys-work-v1.md, «What an item can show»). No DOM here. What is not right is left out and the rest stays: an application of before may have sent
// something under one of these names, that nobody read.
import { displayDate } from "../../display-dates.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/, INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/, HOUR = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const PERSON = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LONG = { title: 200, alt: 200, asks: 80, state: 40, text: 200, words: 2000 }, SIDE = 20_000, MOST = 60, LATE = 2_000, ANSWERS = 3, RECENT = 20;
// What does not show, or changes how the rest is read, is not taken for words. What joins two drawings into one, as in a family
// of a phone, stays between them. With nothing to see in it there is nothing said, and of the marks over a letter, the first ones.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, DRAWN = /\p{Extended_Pictographic}/u, SEEN = /[^\p{Cc}\p{Cf}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u;
const joins = (text, at) => text[at] === "\u200d" && /\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*$/u.test(text.slice(Math.max(0, at - 8), at)) && DRAWN.test(String.fromCodePoint(text.codePointAt(at + 1) ?? 32));
const line = (value, most) => {
  const said = typeof value === "string" ? value.replace(HIDDEN, (one, at) => (joins(value, at) ? one : " ")).replace(/(\p{M}{4})\p{M}+/gu, "$1").trim() : "";
  return !SEEN.test(said) ? "" : Array.from(said).length > most ? Array.from(said).slice(0, most - 1).join("").trimEnd() + "…" : said;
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
// What somebody wrote keeps its lines.
const lines = (value, most) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").split("\n").map((one) => line(one, most)).join("\n").trim().slice(0, most) : "");
const side = (value) => Number.isInteger(value) && value > 0 && value <= SIDE;
function pictureOf(value, from) {
  const src = pictureAt(value?.src, from), alt = line(value?.alt, LONG.alt);
  return src && alt && side(value.width) && side(value.height) ? { src, small: pictureAt(value.small, from) ?? src, width: value.width, height: value.height, alt } : null;
}

const personOf = (value) => (PERSON.test(value?.id ?? "") ? { id: value.id, name: "" } : null), instant = (value) => (INSTANT.test(value ?? "") && displayDate(value) ? value : null);
/** The version before of a piece that comes back: its picture, and the words of whoever asked for the change. Without words there is nothing to compare with. */
function beforeOf(value, from) {
  const text = lines(value?.text, LONG.words);
  return text ? { picture: pictureOf(value.picture, from), person: personOf(value.person), text, at: instant(value.at) } : null;
}
const short = (value, most) => typeof value === "string" && line(value, most + 1) === value && value.length > 0 && Array.from(value).length <= most;
/**
 * What this person can answer to an item without leaving Inicio («Answering a row of an application»). One that is not right and
 * none is offered: with a button missing, the ones that are left would say something else.
 * @returns {{ id: string, label: string, past: string, about: string, words: { label: string, most: number } | null }[]}
 */
export function answersOf({ answers, revision }) {
  const seen = new Set(), known = Number.isSafeInteger(revision) || (typeof revision === "string" && revision.trim() && Array.from(revision).length <= 200);
  const right = (one) => typeof one?.id === "string" && /^[a-z0-9_-]{1,40}$/i.test(one.id) && !seen.has(one.id) && seen.add(one.id) && short(one.label, 40) && short(one.past, 60) && (one.about == null || short(one.about, 160))
    && (one.words == null || (short(one.words.label, 60) && Number.isSafeInteger(one.words.most) && one.words.most > 0 && one.words.most <= LONG.words));
  if (!known || !Array.isArray(answers) || !answers.length || answers.length > ANSWERS || !answers.every(right)) return [];
  return answers.map(({ id, label, past, about, words }) => ({ id, label, past, about: about ?? "", words: words ? { label: words.label, most: words.most } : null }));
}

/** Who did the last thing with it, what, as it is said before their name, and when. All of it, or nothing. */
function lastOf(value) {
  const person = personOf(value?.person), did = line(value?.did, LONG.state), at = instant(value?.at);
  return person && did && at ? { person, did, at } : null;
}

/**
 * @param {object} item  as the application sends it
 * @param {string} from  the address it was read from
 * @returns {{ name: string, hour: string, picture: { src: string, small: string, width: number, height: number, alt: string } | null,
 *   person: { id: string, name: string } | null, asks: string, since: string | null, before: { picture: object | null, person: object | null, text: string, at: string | null } | null }}
 *   `last`, the last thing that somebody did with it. `name`, the title without its hour. `person.name` is empty until namePeople(), and stays so when nobody may know it
 */
export function shownOf(item, from) {
  const title = line(item.title, LONG.title), hour = HOUR.test(item.time ?? "") ? item.time : "";
  const last = lastOf(item.last);
  // Somebody asks for something and there is nothing to answer: their words are what has to be done, as in a piece that comes back with a change.
  const back = !hour && line(item.asks, LONG.asks) && item.answers == null && item.completion == null ? lines(item.text, LONG.words) : "";
  return { name: (hour && title.startsWith(hour + " · ") && title.slice(hour.length + 3).trim()) || title, hour, picture: pictureOf(item.picture, from),
    person: personOf(item.person), asks: line(item.asks, LONG.asks), since: instant(item.since), before: beforeOf(item.before, from), ...(last ? { last } : {}), ...(back ? { back } : {}) };
}

/**
 * What was done since yesterday, beside the rows of an application and never among them: nobody has to do anything with it. The
 * last one goes first. One that is not right is left out: this list does not say that it is whole.
 * @param {{ home: string, href: string, id: string, label: string }} app
 */
export function recentOf(body, { id: app, label, home, href }) {
  const seen = new Set(), text = (value) => (typeof value === "string" ? value.trim() : "");
  const right = (item) => typeof item?.id === "string" && item.id.trim() && !seen.has(item.id) && line(item.title, LONG.title) && line(item.state, LONG.state) && instant(item.at) && seen.add(item.id);
  return (Array.isArray(body.recent) ? body.recent : []).filter(right).map((item) => ({ key: `app:${app}:${item.id}`, app: label, name: line(item.title, LONG.title), client: text(item.client?.id) ? { id: text(item.client.id), name: line(item.client.name, LONG.title) } : null,
    picture: pictureOf(item.picture, home), person: personOf(item.person), state: line(item.state, LONG.state), at: item.at, href: `${href}?item=${encodeURIComponent(item.id)}` }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, RECENT);
}

/**
 * What waited for this person and somebody withdrew («What was withdrawn today»): which one it was, where it was in the list, and
 * who withdrew it and when. One that is not right is left out, and so is one that waits again.
 * @param {Set<string>} waiting  the ones that wait
 */
export function withdrawnOf(body, waiting) {
  const seen = new Set(waiting), text = (value) => (typeof value === "string" ? value.trim() : "");
  const right = (item) => typeof item?.id === "string" && item.id.trim() && !seen.has(item.id) && line(item.title, LONG.title) && instant(item.at) && seen.add(item.id);
  return (Array.isArray(body.withdrawn) ? body.withdrawn : []).filter(right).slice(0, RECENT).map((item) => ({ id: item.id, title: line(item.title, LONG.title), at: item.at, due: DAY.test(item.due ?? "") && displayDate(item.due) ? item.due : null,
    client: text(item.client?.id) ? { id: text(item.client.id), name: line(item.client.name, LONG.title) } : null, shows: { person: personOf(item.person), since: instant(item.since) } }));
}

/**
 * The pieces of a client, in the block of an application: what each one shows and how it is. One that is not right is left out,
 * and the rest stay.
 * @param {{ endpoint: string, href: string }} block
 */
export function worksOf(body, { endpoint, href }) {
  const all = Array.isArray(body.work) ? body.work : [], seen = new Set();
  const right = (item) => typeof item?.id === "string" && item.id.trim() && !seen.has(item.id) && line(item.title, LONG.title) && line(item.state, LONG.state) && seen.add(item.id);
  return { more: Number.isSafeInteger(body.more) && body.more > 0 ? body.more : 0, work: all.filter(right).map((item) => ({ id: item.id, ...shownOf(item, endpoint), state: line(item.state, LONG.state), done: item.done === true,
    due: DAY.test(item.due ?? "") && displayDate(item.due) ? item.due : null, text: line(item.text, LONG.text), href: `${href}?item=${encodeURIComponent(item.id)}` })) };
}

/** Only Campañas can say there are no pieces. Having no picture, or only an answer from Citas, is not enough. */
export const noPieces = (block, client, body) => block.id === "app:campaigns" && body?.schema_version === "oiksys-work.v1" && body.client_id === client &&
  Array.isArray(body.items) && !body.items.length && (body.work === undefined || (Array.isArray(body.work) && !body.work.length)) && !body.more;

/**
 * What an application finds of what somebody looks for («What an application finds»), whether it waits for them or not, each one as a
 * row of Inicio. An answer that is not right is not believed by halves.
 * @param {{ id: string, label: string, icon: string, search: string, home?: string, href: string }} app
 */
export function foundOf(body, { id: app, label, icon, search, home, href }) {
  const all = body?.schema_version === "oiksys-work.v1" && Array.isArray(body.found) ? body.found : [null], seen = new Set();
  const right = (item) => typeof item?.id === "string" && item.id.trim() && !seen.has(item.id) && seen.add(item.id) && line(item.title, LONG.title);
  if (!all.every(right)) throw new Error("invalid_application");
  return { more: body.more === true, incomplete: body.incomplete === true, found: all.map((item) => {
    const answers = home ? answersOf(item) : [];
    return { source: "app:" + app, key: `app:${app}:${item.id}`, id: item.id, title: line(item.title, LONG.title), label, icon, client: { id: typeof item.client?.id === "string" ? item.client.id : null, name: "" }, state: line(item.state, LONG.state), done: item.done === true,
      due: DAY.test(item.due ?? "") && displayDate(item.due) ? item.due : null, body: lines(item.text, LONG.words), shows: shownOf(item, search), href: `${href}?item=${encodeURIComponent(item.id)}`,
      ...(answers.length ? { answering: { url: home, revision: item.revision, answers } } : {}) };
  }) };
}

/**
 * Writes the name and the photo of each person in what is shown (docs/contracts/oiksys-bff-people-v1.md). What waits for it does not wait long:
 * without the names it says what is asked, and not who.
 * @param {(url: string, o?: object) => Promise<any>} read
 * @param {{ person: { id: string, name: string, photo?: object | null } | null, before?: { person: { id: string, name: string } | null } | null, last?: { person: { id: string, name: string } } | null }[]} shown
 */
export async function namePeople(read, shown) {
  const people = shown.flatMap(({ person, before, last }) => [person ?? [], before?.person ?? [], last?.person ?? []].flat()), ids = [...new Set(people.map(({ id }) => id))].sort(), asked = [];
  for (let from = 0; from < ids.length; from += MOST) asked.push(read("/api/bff/v1/people?ids=" + ids.slice(from, from + MOST).join(), { timeout: LATE }).then((body) => (Array.isArray(body?.people) ? body.people : []), () => []));
  const known = new Map((await Promise.all(asked)).flat().map((one) => [one?.id, one]));
  for (const person of people) { const one = known.get(person.id); person.name = line(one?.name, LONG.title); person.photo = photoOf(one?.photo, person.id); }
}
/** The photo that a read of the portal gives beside a name, or null: only its own address (oiksys-photos-v1.md). */
export const photoOf = (photo, id) => (typeof photo?.src === "string" && photo.src.startsWith(`/api/bff/v1/people/${id}/photo/`) && side(photo.width) && side(photo.height) ? { src: photo.src, width: photo.width, height: photo.height } : null);
