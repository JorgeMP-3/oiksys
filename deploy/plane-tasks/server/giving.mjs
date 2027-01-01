// One new task for somebody else or for oneself, when an agent leaves it prepared and its person says yes once («Giving somebody a task»,
// docs/contracts/oiksys-proposals-v1.md). Its title and its text are in the seal as they are read: the person may correct them with their yes, and
// what is made is what the seal says. It is created once and gone on with after a cut as each part of a piece (pieces.mjs).
import t from "./es.mjs";
import { Refused } from "./plane.mjs";

export const GIVE = "plane-tasks.give@1";
const DAY = /^\d{4}-\d\d-\d\d$/, TITLE = 255, TEXT = 500;
// Of more open ones with the same name than these, the rest count as new: then nothing is made.
const KNOWN = 50;
// In a project with more people than these, the rest are not told to the portal.
const ABLE = 500;
const no = (status, code) => { throw new Refused(status, code); };
const words = (value, most) => typeof value === "string" && value.trim() !== "" && value.length <= most;
/** Two names that a person would read as the same one: accents, capitals, spaces, what is not seen and the signs at the end do not count. */
const plain = (name) => name.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").replace(/\s+/gu, " ").replace(/[\s\p{P}]+$/u, "").trim().toLowerCase();
const short = (id) => id.slice(0, 8);
/** Whoever asks is not in that project of Plane: to ask again is of no use. */
const left = (error) => { throw error.outside ? new Refused(409, "outside") : error; };
/** The refusal of a person when a change is prepared. `able`: who has connected an account and is in that project of Plane, by their identifier here. Only the portal knows
 * which of them see that client, and which of those can be named to whoever asks. */
export const cannotReceive = (places) => new Refused(409, "cannot_receive", { able: places.map(({ client, account, accounts, members }) =>
  ({ client: { id: client }, people: accounts.filter((one) => members.has(one.account) && one.account !== account).map((one) => one.user_id).slice(0, ABLE) })) });
/** A text without any format as Plane keeps it: one paragraph for each line. The way out works it out again from the seal (deploy/server/way-out/way-out.mjs). */
export const paragraphs = (text) => text.split("\n").map((line) => `<p>${line.replace(/[&<>]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[sign])}</p>`).join("");

/**
 * @param {{ reader: object, record: object, making: object, may: (person: string, action: string, place: { client: string, project: string }, end: AbortSignal) => Promise<boolean>, late: number, times: { last: number, after: number }, now?: () => number }} o
 *   `making`, what creates each thing once (pieces.mjs); `may`, whether that person may do that in that project now; `late`, for how long one that nobody knows about may still be saved
 */
export function giving({ reader, record, making, may, late, times, now = Date.now }) {
  /** Who may have a task there, and which ones are open with this name, as the key of whoever asks sees them. */
  async function around({ project, ask, end }, account, title) {
    const [members, open] = await Promise.all([reader.members({ project, ask, end }), reader.open({ project, ask, end })]).catch(left);
    if (!members.has(account)) no(409, "outside");
    return { members, same: open.filter(({ name }) => plain(name) === plain(title)).map(({ id }) => short(id)) };
  }
  /** Whoever was named, or null if they cannot be given a task there. Whoever asks can have their own: `around` has looked at their place in that project. */
  async function receiverOf(to, { person, place, account, accounts, members, end }) {
    if (to === person) return { account, name: accounts.find(({ user_id }) => user_id === person)?.name };
    const one = to && accounts.find(({ user_id }) => user_id === to);
    return one && members.has(one.account) && one.account !== account && await may(to, "leer", place, end) ? one : null;
  }

  /** What would be made, for whoever reads it before their yes. It changes nothing. Without `to` it is for themselves. A person is said last: what is said of the rest is the same whoever was named. */
  async function planned(input, { person, account, accounts, projects, ask, end }) {
    const { client, to = person, title, due = null, text = null, same_title: again = null, ...more } = input ?? {}, project = projects.get(client), place = { client, project };
    if (Object.keys(more).length || !project || to !== null && typeof to !== "string" || !words(title, TITLE) || due !== null && !DAY.test(due) || text !== null && !words(text, TEXT) || again !== null && typeof again !== "string") no(422, "invalid_request");
    if (!await may(person, "crear", place, end)) no(404, "not_found");
    const { members, same } = await around({ project, ask, end }, account, title);
    // Whose it is is not said. Only a person can want another one with that name.
    if (same.length && (again === null || plain(again) !== plain(title))) no(409, "same_title");
    const receiver = await receiverOf(to, { person, place, account, accounts, members, end });
    if (!receiver) throw cannotReceive([{ client, account, accounts, members }]);
    return { operation: GIVE, subject: title, parts: [{ client: { id: client }, do: {}, text, without: [], ...(to === person ? {} : { people: [to] }),
      items: [{ title, who: [{ name: receiver.name || members.get(receiver.account).name || t.nameless, person: to }], due, labels: [], ...(same.length ? { notes: [t.another] } : {}),
        seal: { title, text, due, to, by: account, people: [receiver.account], same: same.slice(0, KNOWN) } }] }] };
  }

  /** Makes the task of a yes, or goes on with it. What stops it is looked at just before it leaves: another one with that name that nobody had read about, or somebody who cannot have it any more. */
  async function fulfil(id, { client, project, seal, ...o }) {
    const { person, account, ask, list, since } = o, [seen, ...rest] = seal ?? [], begun = record.creation(person, id);
    if (rest.length || !words(seen?.title, TITLE) || typeof seen.to !== "string" || !Array.isArray(seen.same)) no(422, "invalid_request");
    const { title, text, due, to } = seen, place = { client, project }, what = { client, to, title, text, due, steps: [] };
    if (!begun) {
      // Put back from an older copy, nothing is written down here of what was made.
      const there = await reader.find({ project, external_id: making.externalOf(person, id) + ":0", ask, wait: times.after }).catch(left);
      if (there) { record.recovered({ person, id, client, project, source: null, kind: null, origin: null, list, tasks: [there], people: [null] }); return { done: true, items: ["done"] }; }
    }
    const body = async ({ external_source, external_id, end }) => {
      if (account !== seen.by) no(409, "changed");
      // Of one with this name that is on its way nobody knows yet whether there will be two.
      if (record.going(project, now() - late, person, id).some((one) => plain(one) === plain(title))) return null;
      const [{ members, same }, accounts] = await Promise.all([around({ project, ask, end }, account, title), o.accounts()]), receiver = await receiverOf(to, { person, place, account, accounts, members, end });
      if (receiver?.account !== seen.people[0]) no(409, "cannot_receive");
      if (same.some((one) => !seen.same.includes(one))) no(409, "same_title");
      return { name: title, assignees: [receiver.account], ...(due ? { target_date: due } : {}), ...(text ? { description_html: paragraphs(text) } : {}), external_source, external_id };
    };
    return making.once(begun ? { id } : { id, ...what }, { ...o, seal, since, list, body });
  }
  return { planned, fulfil };
}
