// Finishing tasks, handing them over and changing their day, when an agent leaves them prepared and its person says yes once to the list
// (docs/contracts/oiksys-proposals-v1.md). Each task is a part of its own: one that has changed since then stops alone.
import t from "./es.mjs";
import { cannotReceive } from "./giving.mjs";
import { stepName } from "./pieces.mjs";
import { Refused } from "./plane.mjs";

export const FINISH = "plane-tasks.finish@2", HAND = "plane-tasks.handover@2", MOVE = "plane-tasks.reschedule@1";
/** Which permission each one needs, and how it is written down. */
const ACTIONS = { [FINISH]: "terminar", [HAND]: "pasar", [MOVE]: "terminar" }, WRITTEN = { ...ACTIONS, [MOVE]: "mover" };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A change leaves in the first six seconds of a request, or in the next one: what became of it has to be known.
const LAST = 6000;
// While nobody knows whether Plane saved it, it is not sent again until this has passed: Plane may still save it, and a second one would close again what somebody opened meanwhile.
const LATE = 30_000;
const no = (status, code) => { throw new Refused(status, code); };
// Of forty steps some are said and the rest are counted.
const few = (names) => (names.length > 6 ? [...names.slice(0, 5), t.more(names.length - 5)] : names);
const same = (some, those) => some.length === those.length && some.every((one) => those.includes(one));

/**
 * @param {{ reader: object, record: object, may: (person: string, action: string, place: { client: string, project: string }, end: AbortSignal) => Promise<boolean>,
 *   endOf: (task: object, states: object[]) => string | undefined, times: object }} o
 *   `may`, whether that person may do that in that project now; `endOf`, in which state a task ends, or undefined when only a person can say it
 */
export function changes({ reader, record, may, endOf, times, now = Date.now }) {
  /** What the list would do, one part for each task, with what each one has to be for it to be done. It changes nothing. */
  async function planned(operation, input, { person, account, accounts, taskNamed, ask, end }) {
    const { tasks, ...more } = input ?? {};
    if (Object.keys(more).length || !Array.isArray(tasks) || !tasks.length || tasks.some((one) => typeof one?.item !== "string")) no(422, "invalid_request");
    if (operation === MOVE && !tasks.every(({ due }) => DAY.test(due))) no(422, "invalid_request");
    if (new Set(tasks.map(({ item }) => item)).size !== tasks.length) no(409, "repeated");
    const named = tasks.map(({ item, to, due }) => ({ item, to, due, ...taskNamed(item) })), places = new Map(named.map(({ client, project }) => [project, { client, project }]));
    // The members of a project are asked for only by whoever may hand over there: they say who could receive.
    if (!(await Promise.all([...places.values()].map((place) => may(person, ACTIONS[operation], place, end)))).every(Boolean)) no(404, "not_found");
    const about = operation === MOVE ? null : new Map(await Promise.all([...places.keys()].map(async (project) => [project, await (operation === FINISH ? reader.endings : reader.members)({ project, ask, end })])));
    // Every task goes before any person: what is said of one is the same whoever was named. The portal gives null for a name of nobody.
    const all = await Promise.all(named.map(async (one) => {
      const task = await reader.current({ project: one.project, id: one.id, ask, end, preparing: true });
      // The person has that client. Whether it is of somebody else or it is not there is not said.
      if (!task?.people.includes(account)) no(409, "not_theirs");
      if (!task.open) no(409, "is_over");
      // A title and a day can describe two tasks. Never offer an indistinguishable choice.
      if (!task.short) no(503, "unavailable");
      if (operation === MOVE) return task.due === one.due ? no(409, "same_day") : { ...one, task };
      if (operation === HAND) return task.people.length > 1 ? no(409, "shared") : { ...one, task };
      return { ...one, task, last: endOf({ step: task.step }, about.get(one.project)) ?? no(409, "only_inside") };
    }));
    // `was`, only when the day is what changes: the one that it has now, beside the new one.
    const part = ({ item, client, id, task }, who, change, more = {}, notes = []) => ({ client: { id: client }, do: { item }, text: null, without: [],
      items: [{ title: task.title || t.untitled, who, due: change.target_date ?? task.due, ...(change.target_date ? { was: task.due } : {}), labels: [],
        notes: [change.target_date && task.people.length > 1 ? t.sharedDay(task.short) : t.inPlane(task.short), ...notes],
        seal: { task: id, revision: task.revision, state: task.state, people: [...task.people].sort(), change, ...more } }] });
    // What the page of Tareas also says of one: that it is of more people, and which steps of a piece are open.
    const pieces = operation === FINISH ? [...new Set(all.filter(({ task }) => !task.step).map(({ project }) => project))] : [], open = new Map(await Promise.all(pieces.map(async (project) => [project, await reader.unfinished({ project, ask, end })])));
    const notes = ({ project, id, task }) => [task.people.length > 1 && t.several, !task.step && open.get(project)?.has(id) && t.left(few(open.get(project).get(id).map((name) => stepName(name, task.title, []) || t.untitled)))].filter(Boolean);
    const lacks = new Map();
    const done = await Promise.all(all.map(async (one) => {
      if (operation === FINISH) return part(one, [], { state: one.last }, {}, notes(one));
      if (operation === MOVE) return part(one, [], { target_date: one.due }, { due: one.task.due });
      const { client, project, to } = one, receiver = to && accounts.find(({ user_id }) => user_id === to), members = about.get(project);
      if (!receiver || !members.has(receiver.account) || receiver.account === account || !await may(to, "leer", { client, project }, end)) return void lacks.set(client, { client, account, accounts, members });
      return { ...part(one, [{ name: receiver.name || members.get(receiver.account).name || t.nameless, person: to }], { assignees: [receiver.account] }, { to }), people: [to] };
    }));
    if (lacks.size) throw cannotReceive([...lacks.values()]);
    // The ones of a client go together, in the order in which they were asked for.
    const order = [...new Set(done.map(({ client }) => client.id))], parts = order.flatMap((id) => done.filter(({ client }) => client.id === id));
    return { operation, subject: parts[0].items[0].title, parts };
  }

  /** One task of an approved list, once. Asked again it goes on: what is as it was going to be is done, and what is no longer as it was seen is not touched. */
  async function fulfil(part, { item }, { operation, seal, person, account, accounts, taskNamed, ask, since }) {
    if (record.became(person, part)?.[0] === "done") return { done: true, items: ["done"] };
    const [seen, ...rest] = seal ?? [], { client, project, id } = taskNamed(item), end = AbortSignal.timeout(Math.max(1, Math.round(LAST - since())));
    if (rest.length || !seen?.change || seen.task !== id) no(422, "invalid_request");
    const { change, to } = seen, is = ({ state, people, assignees = people, due, target_date: day = due }) => (operation === FINISH ? state === change.state : operation === MOVE ? day === change.target_date : same(assignees, change.assignees)), members = operation === HAND ? reader.members({ project, ask, end }) : null;
    // It is asked for at the same time, and what became of it matters only if the change is going to leave.
    members?.catch(() => {});
    const task = await reader.current({ project, id, ask, end });
    if (task && is(task)) { record.settled(person, part); return { done: true, items: ["done"] }; }
    // Its person reads which one was left, and why.
    if (operation === MOVE) {
      if (!task?.people.includes(account)) no(409, "not_theirs");
      if (!task.open) no(409, "is_over");
      if (task.due !== seen.due) no(409, "other_day");
    }
    if (!task?.open || task.revision !== seen.revision || task.state !== seen.state || !same(task.people, seen.people)) no(409, "changed");
    const [mine, theirs, known, inside] = await Promise.all([may(person, ACTIONS[operation], { client, project }, end), operation === HAND ? may(to, "leer", { client, project }, end) : true, operation === HAND ? accounts() : null, members]);
    if (!mine) no(403, "forbidden");
    if (!theirs || known && !known.some((one) => one.user_id === to && change.assignees[0] === one.account) || inside && !inside.has(change.assignees[0])) no(409, "cannot_receive");
    if (record.waits(person, part, now() - LATE)) return { done: false, wait: 3, items: ["unknown"] };
    if (since() > LAST) return { done: false, wait: 0, items: ["none"] };
    const ended = record.sent({ person, action: WRITTEN[operation], client, project, task: id, receiver: to, part }), said = await reader.change({ project, id, body: change, ask, times, is, ...(operation === MOVE ? { read: "target_date" } : {}) });
    ended(said instanceof Refused ? "refused" : said);
    if (said instanceof Refused) throw said;
    // Nobody knows whether it was saved. The next request looks at the task before anything else.
    return said === "done" ? { done: true, items: ["done"] } : { done: false, wait: 3, items: ["unknown"] };
  }
  return { planned, fulfil };
}
