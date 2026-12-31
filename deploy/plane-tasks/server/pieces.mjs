// Creates a piece with its steps, or copies one to another client («Creating» and «Copying», docs/contracts/oiksys-plane-tasks-v1.md).
// One request may not be enough, and it may be cut half way: what was asked is kept until it is whole, and each part is created once.
import { createHash } from "node:crypto";
import t, { onDay } from "./es.mjs";
import { MARK, Refused } from "./plane.mjs";
import { lineOf, nameFor, priceLike, pricesIn, readable, swapping, textFor, told } from "./text.mjs";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, DAY = /^\d{4}-\d\d-\d\d$/;
const NAME = 255, STEPS = 20, LABELS = 50, PEOPLE = 20;
// The way out sends no body larger than this (docs/contracts/oiksys-way-out-v1.md).
const BODY = 16 * 1024;
// A text that is longer than this is not even read: what is taken out of it would have to be nearly all.
const TEXT = 256 * 1024;
// How many people are set at once.
const TOGETHER = 4;
// For how long what was read to fill in the form is of use to create, and to fill in the one of another client. Plane counts what is asked with each key.
const READ = 60_000, SAME = 20_000;
export const BETWEEN = " · ";
const no = (status, code) => { throw new Refused(status, code); };
const real = (day) => DAY.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
const ids = (value, most) => Array.isArray(value) && value.length <= most && value.every((one) => typeof one === "string" && UUID.test(one)) && new Set(value).size === value.length;

/** What a task has to be when it is created, in one short word. The way out works it out again before each one leaves (docs/contracts/oiksys-proposals-v1.md). */
export const sealOf = ({ name, description_html, target_date, labels = [], assignees }) => ({ digest: createHash("sha256").update(JSON.stringify([name, description_html ?? null, target_date ?? null, [...labels].sort()])).digest("hex"), people: [...assignees].sort() });

/** What was asked, with nothing else in it, or 422. */
function asked({ id, client, kind, from, title, due = null, labels = [], steps, ...rest }) {
  const name = typeof title === "string" ? lineOf(title) : "";
  const right = !Object.keys(rest).length && typeof client === "string" && (kind === undefined) !== (from === undefined) && [kind, from].every((one) => one === undefined || typeof one === "string") && name
    && (due === null || (typeof due === "string" && real(due))) && ids(labels, LABELS) && Array.isArray(steps) && steps.length <= STEPS
    && steps.every((one) => one && typeof one === "object" && Object.keys(one).every((key) => ["name", "people"].includes(key)) && typeof one.name === "string" && one.name.trim() && ids(one.people, PEOPLE));
  if (!right) no(422, "invalid_request");
  if ([name, ...steps.map((one) => one.name.trim() + BETWEEN + name)].some((one) => [...one].length > NAME)) no(422, "title_too_long");
  return { client, ...(kind === undefined ? { from } : { kind }), title: name, due, labels: [...labels].sort(), steps: steps.map((one) => ({ name: one.name.trim(), people: one.people })) };
}
/** The name of a step without the one of its piece, so that the copy carries its own. `known`, the steps of the kinds: the piece may have changed its name since. */
export function stepName(name, title, known) {
  if (name.endsWith(BETWEEN + title)) return name.slice(0, -(BETWEEN + title).length);
  return known.find((one) => name.startsWith(one + BETWEEN)) ?? name;
}
/**
 * @param {{ reader: object, record: object, outside: string, kinds: () => object | null, now: () => number, times: { last: number, change: number, after: number } }} o
 *   `times`: when the last part of a request may leave, how long it is waited for, and how long to look for one that nobody knows about
 */
export function pieces({ reader, record, outside, kinds, now, times }) {
  const known = () => { try { return kinds(); } catch { return no(503, "kinds_unreadable"); } };
  // What each person has just read, by what it is. Whoever asks for it has just been looked at.
  const kept = new Map();
  /** Reads something, or gives what this person read of it not long ago. `most`, how long ago; with 0 it is read whatever there is. */
  async function lately(key, work, most) {
    for (const [one, { at }] of kept) if (now() - at >= READ) kept.delete(one);
    if (kept.has(key) && now() - kept.get(key).at < most) return kept.get(key).said;
    const said = await work();
    kept.set(key, { at: now(), said });
    return said;
  }
  /** What a project has for a piece. Whoever asks has to be able to have one: it will be theirs. */
  async function placeOf({ project, ask, end }, account, anew = true) {
    const [labels, people] = await lately(`place ${account} ${project}`, () => Promise.all([reader.labels({ project, ask, end }), reader.members({ project, ask, end })]), anew ? 0 : READ).catch((error) => { throw error.outside ? new Refused(409, "outside") : error; });
    if (!people.has(account)) no(409, "outside");
    return { labels, people };
  }
  /** Two with the same name in Plane also carry the whole one they have there. Never an e-mail. */
  function called(people) {
    const all = [...people].map(([id, { name, whole }]) => ({ id, name: name || whole, whole })), same = (one) => all.filter(({ name }) => name.toLocaleLowerCase("es") === one.toLocaleLowerCase("es")).length;
    return all.map(({ id, name, whole }) => ({ id, name: whole && whole !== name && same(name) > 1 ? `${name} (${whole})` : name })).sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
  }
  const offered = (labels, { choices }, on = new Set()) => choices.map(({ name, prefix }) => ({ name, options: [...labels].filter(([one]) => one.startsWith(prefix)).map(([one, id]) => ({ id, name: one.slice(prefix.length), on: on.has(one) })).sort((a, b) => a.name.localeCompare(b.name, "es")) })).filter(({ options }) => options.length);

  /** What there is to choose for a new one, in one client. `missing`: the labels of a kind that its project does not have, and then it cannot be created. */
  async function form(place, account) {
    const said = known(), { labels, people } = await placeOf(place, account);
    return { client: place.client, people: called(people), choices: offered(labels, said), kinds: said.kinds.map(({ id, name, steps, labels: needs }) => ({ id, name, steps, missing: needs.filter((one) => !labels.has(one)) })) };
  }
  /** Which labels of a piece go to another project: only the ones that the file names. */
  function labelsOf(source, there, { kinds: all, choices, carried }) {
    const kind = new Set(all.flatMap(({ labels }) => labels)), goes = source.labels.filter((one) => kind.has(one) || carried.some((prefix) => one.startsWith(prefix)));
    const chosen = source.labels.filter((one) => choices.some(({ prefix }) => one.startsWith(prefix)));
    return { goes: goes.filter((one) => there.has(one) && !chosen.includes(one)), left: source.labels.filter((one) => !there.has(one) || (!goes.includes(one) && !chosen.includes(one))), chosen: new Set(chosen) };
  }
  /** What a copy would have, to be looked at and changed before it is asked for. */
  async function proposal(from, place, account) {
    const said = known(), [source, steps, { labels, people }] = await Promise.all([sourceOf(from, account), lately(`steps ${account} ${from.project}.${from.id}`, () => reader.steps(from), SAME), placeOf(place, account)]), { left, chosen } = labelsOf(source, labels, said);
    const known_ = said.kinds.flatMap((one) => one.steps), away = steps.some((one) => one.people.some((id) => !people.has(id)));
    // Only when somebody is not in the other project is it asked how they are called here.
    const here = away ? await reader.members(from) : people;
    return { client: place.client, title: nameFor(source.name, { outside }), people: called(people), choices: offered(labels, said, chosen), left,
      steps: steps.map((one) => ({ name: nameFor(stepName(one.name, source.name, known_), { outside }), people: one.people.filter((id) => people.has(id)), away: one.people.filter((id) => !people.has(id)).map((id) => here.get(id)?.name || null) })) };
  }
  /** A piece as it is now with its steps, to copy it to several clients at once. */
  const original = async (from, account) => { const [source, steps] = await Promise.all([sourceOf(from, account), reader.steps(from)]); return { source, steps }; };
  /**
   * One copy, decided before it is asked for: `what`, as it will be asked for; `parts`, each task as its person reads it, with its seal; `text`; `last`, when
   * this piece was last copied there, which its person also reads; and `without`, what does not go. `copy`: the client and, if somebody said so, another `title`, a day and some words for others.
   */
  async function planned({ client, title, due = null, replace: asked_ = [] }, { source, steps }, { from, item, place, account }) {
    // Whoever says «en ese, a 45 €» does not say which price there is now, and their agent does not see it.
    const replace = asked_.map((one) => { if (one.text !== undefined) return one; const price = onlyPrice(source, steps); return { text: price, with: priceLike(price, one.with) }; });
    const said = known(), { labels, people } = await placeOf(place, account), { left } = labelsOf(source, labels, said), names = said.kinds.flatMap((one) => one.steps);
    const words = swapping(replace), tally = {}, on = new Set(offered(labels, said, labelsOf(source, labels, said).chosen).flatMap(({ options }) => options.filter((one) => one.on).map(({ id }) => id)));
    const what = asked({ client, from: item, due, labels: [...on], title: title ?? words.swap(nameFor(source.name, { outside })),
      steps: steps.map((one) => ({ name: words.swap(nameFor(stepName(one.name, source.name, names), { outside })), people: one.people.filter((id) => people.has(id)) })) });
    if (replace.length) what.replace = replace;
    textFor(source.text, { outside, people, tally });
    // Words that are in no place would say nothing of it, and the ones that are half in bold would stay as they were.
    const before = readable(textFor(source.text, { outside, people })), html = textFor(source.text, { outside, people, swap: words.swap }), all_ = [nameFor(source.name, { outside }), ...steps.map((one) => nameFor(one.name, { outside })), before];
    replace.forEach((_, n) => { if (!all_.some((one) => words.found(one)[n])) no(409, "text_missing"); if (words.found(before)[n] !== swapped(source.text, people, replace)[n]) no(409, "text_split"); });
    const { all } = bodiesOf(what, { said, labels, people, source, from, account, external: "0".repeat(32) }), called_ = new Map([...labels].map(([name, id]) => [id, name])), who = new Map(called(people).map(({ id, name }) => [id, name]));
    const absent = steps.flatMap((one, n) => one.people.filter((id) => !people.has(id)).map((id) => ({ id, item: n + 1 }))), here = absent.length ? await reader.members(from) : null, last = record.copied(item, client);
    return { what, last: last?.at ?? 0, subject: nameFor(source.name, { outside }) || t.untitled, text: told(html, (id) => who.get(id) || t.nameless) || null,
      parts: all.map((one, n) => ({ ...(last && !n ? { notes: [t.copied(last, onDay(new Date(now())))] } : {}), title: one.name, who: one.assignees.map((id) => ({ name: who.get(id) || t.nameless, account: id })), due: one.target_date ?? null, labels: (one.labels ?? []).map((id) => called_.get(id)).sort((a, b) => a.localeCompare(b, "es")), seal: sealOf(one) })),
      without: [...absent.map(({ id, item: n }) => ({ kind: "person", ...(here.get(id)?.name ? { name: here.get(id).name } : {}), item: n })), ...left.map((name) => ({ kind: "label", name })), ...["pictures", "mentions", "links"].filter((kind) => tally[kind]).map((kind) => ({ kind, count: tally[kind] }))] };
  }
  function onlyPrice(source, steps) {
    const [price, ...more] = pricesIn([source.name, ...steps.map((one) => one.name), readable(source.text ?? "")]);
    return !price ? no(409, "price_missing") : more.length ? no(409, "price_several") : price;
  }
  /** How many times each of these words is changed in the text of a piece. */
  const swapped = (text, people, replace) => { const words = swapping(replace); textFor(text, { outside, people, swap: words.swap }); return words.count; };
  async function sourceOf(from, account) {
    const source = await reader.piece(from);
    // Somebody else's, or nobody's: the same as if it was not there.
    if (!source?.people.includes(account)) no(404, "not_found");
    if (source.parent) no(409, "is_a_step");
    return source;
  }

  /** The body of each part, whole and looked at, before anything leaves. The piece goes first; its steps still need to know which one it is. */
  async function parts(what, o) {
    // With what was read for the form. If with that it cannot be, it is looked at again before saying so.
    try { return await partsWith(what, o, false); } catch (error) { if (!(error instanceof Refused) || error.status !== 409) throw error; return partsWith(what, o, true); }
  }
  async function partsWith(what, { place, from, account, external }, anew) {
    const said = known(), { labels, people } = await placeOf(place, account, anew), source = from ? await sourceOf(from, account) : null;
    return bodiesOf(what, { said, labels, people, source, from, account, external });
  }
  function bodiesOf(what, { said, labels, people, source, from, account, external }) {
    const kind = from ? null : said.kinds.find(({ id }) => id === what.kind) ?? no(409, "kind_gone");
    if (kind && JSON.stringify(kind.steps) !== JSON.stringify(what.steps.map(({ name }) => name))) no(409, "kind_gone");
    const needs = kind?.labels ?? [];
    if (needs.some((one) => !labels.has(one))) no(409, "label_missing");
    const may = new Set(offered(labels, said).flatMap(({ options }) => options.map(({ id }) => id)));
    if (!what.labels.every((id) => may.has(id))) no(409, "label_gone");
    if (what.steps.some((one) => one.people.some((id) => !people.has(id)))) no(409, "cannot_do_it");
    if (source && Buffer.byteLength(source.text ?? "") > TEXT) no(409, "text_too_long");
    // A copy is of the kind of the first one: what is written of it here or, if it was not made here, the only kind whose labels it has.
    const like = source && said.kinds.filter((one) => one.labels.length && one.labels.every((label) => source.labels.includes(label)));
    const is = kind?.id ?? record.kindOf(from.project, from.id) ?? (like.length === 1 ? like[0].id : null);
    const own = [...needs, ...(source ? labelsOf(source, labels, said).goes : [])].map((one) => labels.get(one));
    const day = what.due ? { target_date: what.due } : {};
    const all = [{ name: titleOf(what), assignees: [account], labels: [...new Set([...what.labels, ...own])], ...day, ...(source ? { description_html: textFor(source.text, { outside, people, swap: swapping(what.replace ?? []).swap }) } : {}) },
      ...what.steps.map((one) => stepBody(one, what))].map((one, n) => ({ ...one, external_source: MARK, external_id: `${external}:${n}` }));
    // The longest identifier that a step will have is known now.
    if (all.some((one) => Buffer.byteLength(JSON.stringify({ ...one, parent: account })) > BODY)) no(409, "text_too_long");
    return { all, kind: is };
  }
  // The names of a copy were written in the project of the first one.
  const titleOf = ({ title, from }) => (from === undefined ? title : nameFor(title, { outside }));
  const stepBody = (one, { due, ...what }) => ({ name: titleOf({ ...what, title: one.name }) + BETWEEN + titleOf(what), assignees: one.people, ...(due ? { target_date: due } : {}) });

  /**
   * Creates what is missing of a piece. `body` has everything, or only the `id` of one that was left half way. `left()`: how long ago the request came.
   * `may(client)`: its project, if they may create there now, or null. What it gives: whether it is whole and, if not, after how many seconds to ask again.
   * With `seal` it is a part of a list that its person approved: each task is as they saw it, or it is not created. `list` says which list.
   * `body()`, for one task that is no piece (giving.mjs): what it has, once whoever gives it has looked at it, or null when it is not known yet whether it can be.
   */
  async function make(body, { person, account, ask, may, hands, taskNamed, since, seal = null, list = null, body: alone = null }) {
    const { id, leave, ...rest } = body;
    if (typeof id !== "string" || !UUID.test(id) || (leave !== undefined && (leave !== true || Object.keys(rest).length))) no(422, "invalid_request");
    let begun = record.creation(person, id), what = !Object.keys(rest).length ? begun?.asked : seal ? rest : asked(body);
    if (!begun && !what || begun && begun.list !== list) no(404, "not_found");
    if (begun && Object.keys(rest).length && begun.digest !== digestOf(what)) no(409, "different");
    const project = await may(begun?.client ?? what.client) ?? no(404, "not_found"), client = begun?.client ?? what.client;
    if (begun && begun.project !== project) no(404, "not_found");
    if (leave) { if (!begun) no(404, "not_found"); record.over(person, id); return { done: true, left: true }; }
    if (begun?.over) { if (!begun.tasks[0]) no(404, "not_found"); return whole(begun, project); }
    const external = externalOf(person, id), end = AbortSignal.timeout(Math.max(1, Math.round(times.last - since()))), place = { client, project, ask, end };
    const source = what.from === undefined ? null : begun?.tasks[0] ? null : { ...taskNamed(what.from), ask, end };
    if (source && source.project === project) no(422, "invalid_request");
    // Nobody knows whether the first one got there. If it did, what there is now of the original does not matter any more.
    if (seal && begun?.sent[0] && !begun.tasks[0]) {
      const found = await reader.find({ project, external_id: `${external}:0`, ask, wait: times.after }).catch((error) => { if (["no_key", "forbidden"].includes(error.code)) throw error; return undefined; });
      if (found === undefined || (found === null && now() - begun.sent[0] < LATE)) return { done: false, wait: 3 };
      if (found) { record.made({ person, id, part: 0, task: found }); return { done: false, wait: 0 }; }
    }
    // Once the piece is there everything had been looked at, and what follows needs nothing of the original.
    const { all, kind } = begun?.tasks[0] ? { all: [null, ...what.steps.map((one, n) => ({ ...stepBody(one, what), external_source: MARK, external_id: `${external}:${n + 1}` }))] } : alone ? { all: [await alone({ external_source: MARK, external_id: `${external}:0`, end })], kind: null } : await parts(what, { place, from: source, account, external });
    if (alone && !all[0] && !begun?.tasks[0]) return { done: false, wait: 3 };
    if (seal && !alone && (all.length !== seal.length || all.some((one, n) => one && JSON.stringify(sealOf(one)) !== JSON.stringify(seal[n])))) no(409, "changed");
    // Asked again when everything else has been looked at. The way out asks once more before each one.
    if (await may(client) !== project) no(403, "forbidden");
    if (!begun) { record.begin({ person, id, client, project, source: what.from ?? null, asked: what, digest: digestOf(what), steps: what.steps.map(({ name }) => name), kind, list, origin: source && (record.origin(source.project, source.id) ?? what.from) }); begun = record.creation(person, id); }
    // Plane tells nobody of what they are given when it is created, only of what they are given afterwards. So whoever may hand over there creates each
    // step without anybody, and sets its people when the piece is whole. Nor does it start as theirs: Plane would also tell the others that they leave it.
    const others = (one) => one.assignees.some((id) => id !== account), after = all.some((one, n) => n && !begun.tasks[n] && others(one)) && await hands(client, project, end), first = new Map();
    // A way out put back from an older copy has forgotten which tasks are of this part, and says no to what comes after them. It learns it again when it is asked for one.
    const reminded = (n) => reader.find({ project, external_id: `${external}:${n}`, ask, wait: times.after }).then((task) => task === begun.tasks[n], () => false);
    const given = [], still = async () => { if (await may(client) !== project) no(403, "forbidden"); }, later = (wait) => ({ done: false, made: begun.tasks.filter(Boolean).length, of: all.length, wait, given });
    for (const [n, one] of all.entries()) {
      if (begun.tasks[n]) continue;
      if (since() > times.last) return later(0);
      // The way out asks for `crear` before each one, and nobody else for `leer`.
      await still();
      const external_id = `${external}:${n}`;
      let made = null;
      // Nobody knows what became of it the last time. Plane looks for another one before it saves, so two that arrive together would be two.
      if (begun.sent[n]) {
        const found = await reader.find({ project, external_id, ask, wait: times.after }).catch((error) => { if (["no_key", "forbidden"].includes(error.code)) throw error; return undefined; });
        if (found === undefined || (found === null && now() - begun.sent[n] < LATE)) return later(3);
        made = found && { task: found };
      }
      if (!made) {
        const alone = Boolean(n) && after && others(one), ended = record.sending({ person, id, part: n, people: alone ? "due" : null });
        begun.people[n] = alone ? "due" : null;
        const create = () => reader.create({ project, body: n ? { ...one, parent: begun.tasks[0], ...(alone ? { assignees: [] } : {}) } : one, ask, times });
        made = await create();
        if (seal && n && made instanceof Refused && made.code === "forbidden" && since() <= times.last && await reminded(0)) made = await create();
        // Whoever was chosen may have left the project since then, and with the same people it would never end.
        if (!seal && n && made instanceof Refused && made.code === "refused" && !alone && one.assignees.length) {
          const people = await reader.members({ project, ask, end: AbortSignal.timeout(times.after) }).catch(() => null), stay = one.assignees.filter((id) => people?.has(id));
          if (people && stay.length < one.assignees.length) {
            record.sending({ person, id, part: n, people: "kept" });
            made = await reader.create({ project, body: { ...one, parent: begun.tasks[0], assignees: stay }, ask, times });
          }
        }
        if (made.task) first.set(n, made.people ?? []);
        if (made instanceof Refused) {
          ended("refused");
          // Nothing is there and nothing will be: what was written can be changed and asked for again.
          if (!n) record.never(person, id);
          if (made.code === "too_many") { if (!n) throw made; return later(20); }
          throw n && made.code === "refused" ? new Refused(409, "half_refused") : made;
        }
        if (made === "unknown") { ended("unknown"); return later(3); }
      }
      record.made({ person, id, part: n, task: made.task });
      begun.tasks[n] = made.task;
      // Plane gives a step without a person to the one that its project has by default.
      if (n && !one.assignees.length && made.people?.length) { given.push(what.steps[n - 1].name); if (seal) record.people({ person, id, part: n, is: "given" }); }
    }
    const due = all.flatMap((_, n) => (["due", "sent"].includes(begun.people[n]) ? [n] : []));
    for (let i = 0; i < due.length; i += TOGETHER) {
      if (since() > times.last) return later(0);
      await still();
      const said = await Promise.all(due.slice(i, i + TOGETHER).map((n) => handOut({ person, id, part: n, project, task: begun.tasks[n], people: all[n].assignees, ask, first: first.get(n) ?? [], reminded: () => Boolean(seal) && reminded(n) })));
      for (const [k, one] of said.entries()) begun.people[due[i + k]] = one;
      if (said.includes("later")) return later(20);
      if (said.includes("sent")) return later(3);
    }
    record.over(person, id);
    return { ...whole(record.creation(person, id), project), given };
  }
  /** Sets the people of one step. `first`: the ones that Plane gave it when it was created, if that was in this request. `reminded()`: whether it is worth asking again after a no. */
  async function handOut({ person, id, part, project, task, people, ask, first, reminded }) {
    const write = (is) => { record.people({ person, id, part, is }); return is; };
    const now_ = await reader.assigned({ project, id: task, ask, wait: times.after }), are = (these) => now_.length === these.length && these.every((one) => now_.includes(one));
    if (now_ === undefined) return "sent";
    if (now_ === null || are(people)) return write("done");
    // Somebody gave it to another person meanwhile: it is not undone, and it is said.
    if (now_.length && !are(first)) return write("kept");
    write("sent");
    const assign = () => reader.assign({ project, id: task, people, ask, times });
    let said = await assign();
    if (said === "refused" && await reminded()) said = await assign();
    return said === "done" ? write("done") : said === "refused" ? write("kept") : said === "later" ? "later" : "sent";
  }
  /**
   * Does one part of an approved list, or goes on with it. `copy`: what was asked for. What was seen is worked out again from what there is now, and only
   * if it gives the same is anything created. `last`: when its person read that the piece had last been copied there. The same copy made since then, by another
   * list or by hand, is one that nobody read about. And it is done by the account that its person had when they read it, or it is not done.
   */
  async function fulfil(id, { item, last, ...copy }, o) {
    const { person, account, ask, may, taskNamed, seal, since } = o;
    if (!record.creation(person, id)?.over && !seal[0]?.people.includes(account)) no(409, "changed");
    if (!record.creation(person, id)) try {
      const project = await may(copy.client) ?? no(404, "not_found"), end = AbortSignal.timeout(Math.max(1, Math.round(times.last - since()))), from = { ...taskNamed(item), ask, end };
      const { what, parts: now_ } = await planned(copy, await original(from, account), { from, item, account, place: { client: copy.client, project, ask, end } }).catch((error) => { throw error.status === 422 || ["text_missing", "text_split"].includes(error.code) ? new Refused(409, "changed") : error; });
      if (JSON.stringify(now_.map((one) => one.seal)) !== JSON.stringify(seal)) no(409, "changed");
      if (record.copied(item, copy.client, digestOf(what))?.at > last) no(409, "already_copied");
      return outcome(await make({ id, ...what }, o), person, id);
    } catch (error) {
      if (!(error instanceof Refused) || ![404, 409].includes(error.status) || error.code === "no_key" || record.creation(person, id) || !await recovered(id, item, copy.client, o)) throw error;
    }
    const { over, tasks } = record.creation(person, id);
    if (over && !tasks.every(Boolean)) no(409, "changed");
    return outcome(await make({ id }, o), person, id);
  }
  /**
   * Whether something of a part is in Plane that is not written down here, because this application was put back from an older copy. It is written down again, so
   * that what is said of it is true, and nothing else is created of it: what its person saw is no longer what there would be. Whoever is out of that project cannot look.
   */
  async function recovered(id, item, client, { person, ask, may, seal, list, since }) {
    const project = await may(client), [from, source] = item.split("."), wait = () => Math.max(1, Math.round(times.last + times.change - since()));
    const find = (n) => reader.find({ project, external_id: `${externalOf(person, id)}:${n}`, ask, wait: wait() }), first = project && await find(0).catch((error) => { if (error.outside) return null; throw error; });
    if (!first) return false;
    const tasks = [first, ...await Promise.all(seal.slice(1).map((_, n) => find(n + 1)))];
    const people = await Promise.all(tasks.map(async (task, n) => {
      const now_ = n && task ? await reader.assigned({ project, id: task, ask, wait: wait() }) : null;
      if (now_ === undefined) no(503, "unavailable");
      return now_ && JSON.stringify([...now_].sort()) !== JSON.stringify(seal[n].people) ? "kept" : null;
    }));
    record.recovered({ person, id, client, project, source: item, kind: record.kindOf(from, source), origin: record.origin(from, source) ?? item, list, tasks, people });
    return true;
  }
  /** One task that is no piece, once: what became of it, and whether to ask again. */
  const once = async (body, o) => outcome(await make(body, o), o.person, body.id);
  const outcome = ({ done, wait = 0 }, person, id) => ({ done, ...(done ? {} : { wait }), items: became(person, id) });
  /** What became of each task of a creation: `done`; `differs`, it is there and not with the people that it was going to have; `unknown`; or `none`. Nothing, if it was not begun. */
  function became(person, id) {
    const begun = record.creation(person, id);
    return begun ? begun.tasks.map((task, n) => (!task ? (begun.sent[n] ? "unknown" : "none") : ["due", "sent", "kept", "given"].includes(begun.people[n]) ? "differs" : "done")) : [];
  }
  const externalOf = (person, id) => createHash("sha256").update(`${person} ${id}`).digest("hex").slice(0, 32);
  const digestOf = (what) => createHash("sha256").update(JSON.stringify(what)).digest("hex");
  const whole = ({ tasks, kept }, project) => ({ done: true, item: `${project}.${tasks[0]}`, made: tasks.filter(Boolean).length, of: tasks.length, given: [], kept });
  /** What this person left half way, of the clients where they may still create. */
  const unfinished = (person, clients) => record.unfinished(person).filter(({ client, project }) => clients.get(client) === project).map(({ id, client, asked: { title }, tasks }) => ({ id, client, title, made: tasks.filter(Boolean).length, of: tasks.length }));
  return { form, proposal, original, planned, make, once, externalOf, fulfil, became, unfinished, ready: () => Boolean(known()) };
}
/** How long a part that nobody knows about may still be saved by Plane. */
export const LATE = 30_000;
