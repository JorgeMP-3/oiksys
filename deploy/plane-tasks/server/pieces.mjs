// Creates a piece with its steps, or copies one to another client («Creating» and «Copying», docs/contracts/oiksys-plane-tasks-v1.md).
// One request may not be enough, and it may be cut half way: what was asked is kept until it is whole, and each part is created once.
import { createHash } from "node:crypto";
import { MARK, Refused } from "./plane.mjs";
import { nameFor, textFor } from "./text.mjs";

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

/** What was asked, with nothing else in it, or 422. */
function asked({ id, client, kind, from, title, due = null, labels = [], steps, ...rest }) {
  const name = typeof title === "string" ? title.trim().replace(/\s+/g, " ") : "";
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
    const all = [{ name: titleOf(what), assignees: [account], labels: [...new Set([...what.labels, ...own])], ...day, ...(source ? { description_html: textFor(source.text, { outside, people }) } : {}) },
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
   */
  async function make(body, { person, account, ask, may, hands, taskNamed, since }) {
    const { id, leave, ...rest } = body;
    if (typeof id !== "string" || !UUID.test(id) || (leave !== undefined && (leave !== true || Object.keys(rest).length))) no(422, "invalid_request");
    let begun = record.creation(person, id), what = Object.keys(rest).length ? asked(body) : begun?.asked;
    if (!begun && !what) no(404, "not_found");
    if (begun && Object.keys(rest).length && begun.digest !== digestOf(what)) no(409, "different");
    const project = await may(begun?.client ?? what.client) ?? no(404, "not_found"), client = begun?.client ?? what.client;
    if (begun && begun.project !== project) no(404, "not_found");
    if (leave) { if (!begun) no(404, "not_found"); record.over(person, id); return { done: true, left: true }; }
    if (begun?.over) { if (!begun.tasks[0]) no(404, "not_found"); return whole(begun, project); }
    const external = createHash("sha256").update(`${person} ${id}`).digest("hex").slice(0, 32), end = AbortSignal.timeout(Math.max(1, Math.round(times.last - since()))), place = { client, project, ask, end };
    const source = what.from === undefined ? null : begun?.tasks[0] ? null : { ...taskNamed(what.from), ask, end };
    if (source && source.project === project) no(422, "invalid_request");
    // Once the piece is there everything had been looked at, and what follows needs nothing of the original.
    const { all, kind } = begun?.tasks[0] ? { all: [null, ...what.steps.map((one, n) => ({ ...stepBody(one, what), external_source: MARK, external_id: `${external}:${n + 1}` }))] } : await parts(what, { place, from: source, account, external });
    // Asked again when everything else has been looked at. The way out asks once more before each one.
    if (await may(client) !== project) no(403, "forbidden");
    if (!begun) { record.begin({ person, id, client, project, source: what.from ?? null, asked: what, digest: digestOf(what), steps: what.steps.map(({ name }) => name), kind, origin: source && (record.origin(source.project, source.id) ?? what.from) }); begun = record.creation(person, id); }
    // Plane tells nobody of what they are given when it is created, only of what they are given afterwards. So whoever may hand over there creates each
    // step without anybody, and sets its people when the piece is whole. Nor does it start as theirs: Plane would also tell the others that they leave it.
    const others = (one) => one.assignees.some((id) => id !== account), after = all.some((one, n) => n && !begun.tasks[n] && others(one)) && await hands(client, project, end), first = new Map();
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
        made = await reader.create({ project, body: n ? { ...one, parent: begun.tasks[0], ...(alone ? { assignees: [] } : {}) } : one, ask, times });
        // Whoever was chosen may have left the project since then, and with the same people it would never end.
        if (n && made instanceof Refused && made.code === "refused" && !alone && one.assignees.length) {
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
      if (n && !one.assignees.length && made.people?.length) given.push(what.steps[n - 1].name);
    }
    const due = all.flatMap((_, n) => (["due", "sent"].includes(begun.people[n]) ? [n] : []));
    for (let i = 0; i < due.length; i += TOGETHER) {
      if (since() > times.last) return later(0);
      await still();
      const said = await Promise.all(due.slice(i, i + TOGETHER).map((n) => handOut({ person, id, part: n, project, task: begun.tasks[n], people: all[n].assignees, ask, first: first.get(n) ?? [] })));
      for (const [k, one] of said.entries()) begun.people[due[i + k]] = one;
      if (said.includes("later")) return later(20);
      if (said.includes("sent")) return later(3);
    }
    record.over(person, id);
    return { ...whole(record.creation(person, id), project), given };
  }
  /** Sets the people of one step. `first`: the ones that Plane gave it when it was created, if that was in this request. */
  async function handOut({ person, id, part, project, task, people, ask, first }) {
    const write = (is) => { record.people({ person, id, part, is }); return is; };
    const now_ = await reader.assigned({ project, id: task, ask, wait: times.after }), are = (these) => now_.length === these.length && these.every((one) => now_.includes(one));
    if (now_ === undefined) return "sent";
    if (now_ === null || are(people)) return write("done");
    // Somebody gave it to another person meanwhile: it is not undone, and it is said.
    if (now_.length && !are(first)) return write("kept");
    write("sent");
    const said = await reader.assign({ project, id: task, people, ask, times });
    return said === "done" ? write("done") : said === "refused" ? write("kept") : said === "later" ? "later" : "sent";
  }
  const digestOf = (what) => createHash("sha256").update(JSON.stringify(what)).digest("hex");
  const whole = ({ tasks, kept }, project) => ({ done: true, item: `${project}.${tasks[0]}`, made: tasks.filter(Boolean).length, of: tasks.length, given: [], kept });
  /** What this person left half way, of the clients where they may still create. */
  const unfinished = (person, clients) => record.unfinished(person).filter(({ client, project }) => clients.get(client) === project).map(({ id, client, asked: { title }, tasks }) => ({ id, client, title, made: tasks.filter(Boolean).length, of: tasks.length }));
  return { form, proposal, make, unfinished, ready: () => Boolean(known()) };
}
/** How long a part that nobody knows about may still be saved by Plane. */
export const LATE = 30_000;
