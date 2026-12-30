// Finishing tasks and handing them over, when an agent leaves them prepared and its person says yes once to the list
// (docs/contracts/oiksys-proposals-v1.md). Each task is a part of its own: one that has changed since then stops alone.
import t from "./es.mjs";
import { Refused } from "./plane.mjs";

export const FINISH = "plane-tasks.finish@2", HAND = "plane-tasks.handover@2";
/** Which permission each one needs, and what has to be asked of Plane once for each project. */
const ACTIONS = { [FINISH]: "terminar", [HAND]: "pasar" };
// A change leaves in the first six seconds of a request, or in the next one: what became of it has to be known.
const LAST = 6000;
const no = (status, code) => { throw new Refused(status, code); };
const same = (some, those) => some.length === those.length && some.every((one) => those.includes(one));

/**
 * @param {{ reader: object, record: object, may: (person: string, action: string, place: { client: string, project: string }, end: AbortSignal) => Promise<boolean>,
 *   endOf: (task: object, states: object[]) => string | undefined, times: object }} o
 *   `may`, whether that person may do that in that project now; `endOf`, in which state a task ends, or undefined when only a person can say it
 */
export function changes({ reader, record, may, endOf, times }) {
  /** What the list would do, one part for each task, with what each one has to be for it to be done. It changes nothing. */
  async function planned(operation, input, { person, account, accounts, taskNamed, ask, end }) {
    const { tasks, ...more } = input ?? {};
    if (Object.keys(more).length || !Array.isArray(tasks) || !tasks.length || tasks.some((one) => typeof one?.item !== "string")) no(422, "invalid_request");
    if (new Set(tasks.map(({ item }) => item)).size !== tasks.length) no(409, "repeated");
    const named = tasks.map(({ item, to }) => ({ item, to, ...taskNamed(item) })), places = new Map(named.map(({ client, project }) => [project, { client, project }]));
    // The members of a project are asked for only by whoever may hand over there: they say who could receive.
    if (!(await Promise.all([...places.values()].map((place) => may(person, ACTIONS[operation], place, end)))).every(Boolean)) no(404, "not_found");
    const about = new Map(await Promise.all([...places.keys()].map(async (project) => [project, await (operation === FINISH ? reader.endings : reader.members)({ project, ask, end })])));
    const all = await Promise.all(named.map(async ({ item, to, client, project, id }) => {
      const task = await reader.current({ project, id, ask, end });
      // The person has that client. Whether it is of somebody else or it is not there is not said.
      if (!task?.people.includes(account)) no(409, "not_theirs");
      if (!task.open) no(409, "is_over");
      const { title, due, revision, state, people } = task, part = (who, change, more = {}) => ({ client: { id: client }, do: { item }, text: null, without: [],
        items: [{ title: title || t.untitled, who, due, labels: [], seal: { task: id, revision, state, people: [...people].sort(), change, ...more } }] });
      if (operation === FINISH) {
        const last = endOf({ step: task.step }, about.get(project)) ?? no(409, "only_inside");
        return part([], { state: last });
      }
      if (people.length > 1) no(409, "shared");
      const receiver = accounts.find((one) => one.user_id === to);
      if (!receiver || !about.get(project).has(receiver.account) || receiver.account === account || !await may(to, "leer", { client, project }, end)) no(409, "cannot_receive");
      return { ...part([{ name: receiver.name || about.get(project).get(receiver.account).name || t.nameless, person: to }], { assignees: [receiver.account] }, { to }), people: [to] };
    }));
    // The ones of a client go together, in the order in which they were asked for.
    const order = [...new Set(all.map(({ client }) => client.id))], parts = order.flatMap((id) => all.filter(({ client }) => client.id === id));
    return { operation, subject: parts[0].items[0].title, parts };
  }

  /** One task of an approved list, once. Asked again it goes on: what is as it was going to be is done, and what is no longer as it was seen is not touched. */
  async function fulfil(part, { item }, { operation, seal, person, accounts, taskNamed, ask, since }) {
    if (record.became(person, part)?.[0] === "done") return { done: true, items: ["done"] };
    const [seen, ...rest] = seal ?? [], { client, project, id } = taskNamed(item), end = AbortSignal.timeout(Math.max(1, Math.round(LAST - since())));
    if (rest.length || !seen?.change || seen.task !== id) no(422, "invalid_request");
    const { change, to } = seen, is = ({ state, people, assignees = people }) => (operation === FINISH ? state === change.state : same(assignees, change.assignees)), task = await reader.current({ project, id, ask, end });
    if (task && is(task)) { record.settled(person, part); return { done: true, items: ["done"] }; }
    if (!task?.open || task.revision !== seen.revision || task.state !== seen.state || !same(task.people, seen.people)) no(409, "changed");
    const [mine, theirs, known] = await Promise.all([may(person, ACTIONS[operation], { client, project }, end), operation === HAND ? may(to, "leer", { client, project }, end) : true, operation === HAND ? accounts() : null]);
    if (!mine) no(403, "forbidden");
    if (!theirs || known && !known.some((one) => one.user_id === to && change.assignees[0] === one.account)) no(409, "cannot_receive");
    if (since() > LAST) return { done: false, wait: 0, items: ["none"] };
    const ended = record.sent({ person, action: ACTIONS[operation], client, project, task: id, receiver: to, part }), said = await reader.change({ project, id, body: change, ask, times, is });
    ended(said instanceof Refused ? "refused" : said);
    if (said instanceof Refused) throw said;
    // Nobody knows whether it was saved. The next request looks at the task before anything else.
    return said === "done" ? { done: true, items: ["done"] } : { done: false, wait: 3, items: ["unknown"] };
  }
  return { planned, fulfil };
}
