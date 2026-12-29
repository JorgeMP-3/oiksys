// Which step waits for which («Waiting for another step», docs/contracts/oiksys-plane-tasks-v1.md). The file of kinds says it (`waits`); Plane says
// how the others are. Whatever is not known for certain is not said: that task stays as if its kind said nothing.
import { BETWEEN } from "./pieces.mjs";

// What is read of one task apart from the list, and for how long it is of use. A step that is opened again is seen in the list, that goes first.
const MOST = 20, KEEP = 10 * 60_000;
const stepOf = (name) => name.split(BETWEEN)[0].trim();

/** @param {{ reader: object, record: object, kinds: () => object | null, now?: () => number }} o */
export function waits({ reader, record, kinds, now = Date.now }) {
  const kept = new Map();
  const known = (key) => { const one = kept.get(key); return one && now() - one.at < KEEP ? one : null; };
  /** Looks at the tasks, once each and no more than there is room for, and says what is known of each one. */
  function looking({ ask, end }) {
    let room = MOST;
    const going = new Map();
    for (const [key, { at }] of kept) if (now() - at >= KEEP) kept.delete(key);
    return (what, project, id) => {
      const key = `${what} ${project}.${id}`, before = known(key);
      if (before) return before.said;
      if (!going.has(key)) going.set(key, room-- > 0 ? reader[what]({ project, id, ask, end }).then((said) => { if (said) kept.set(key, { at: now(), said }); return said; }, () => null) : null);
      return going.get(key);
    };
  }
  /** For which steps this one waits, by its name: null, if its kind is not known, or more than one has it and they do not agree. */
  function awaited(all, kind, step) {
    const some = kind ? all.filter(({ id }) => id === kind) : all.filter(({ steps }) => steps.includes(step)), said = some.map((one) => one.waits[step] ?? []);
    return said.length && said.every((one) => String([...one].sort()) === String([...said[0]].sort())) ? said[0] : null;
  }

  /**
   * What there is to say of each open task, that `reader.list` gave with `around`: `waits`, the steps it waits for; `ready`, since when it
   * waits for this person (`since`) and the labels of choice of its piece (`where`); `left`, the steps of a piece that are open. At most one of the three.
   * @param {object[]} tasks  @param {{ ask: Function, end: AbortSignal }} o
   */
  return async function said(tasks, { ask, end }) {
    let file = null;
    // Of a file that cannot be read it is told when something is created. Seeing does not depend on it.
    try { file = kinds(); } catch { /* as if there were none */ }
    const every = file?.kinds ?? [], look = looking({ ask, end });
    if (!every.some((one) => Object.keys(one.waits).length)) return tasks.map(({ around, ...task }) => task);
    const orders = new Set(every.filter((one) => Object.keys(one.waits).length).flatMap(({ steps }) => steps));
    return Promise.all(tasks.map(async ({ around, ...task }) => {
      const [project, id] = task.id.split(".");
      if (!task.step) {
        const open = new Set(around.filter(({ over }) => !over).map(({ name }) => stepOf(name))), left = [...orders].filter((name) => open.has(name));
        return left.length ? { ...task, left } : task;
      }
      const mine = record?.stepOf(project, id), names = awaited(every, mine?.kind, mine?.step ?? stepOf(task.title));
      if (!names?.length) return task;
      const found = await Promise.all(names.map(async (name) => {
        const ids = mine ? mine.others.filter(({ step }) => step === name).map(({ task: one }) => one) : [], seen = around.filter((one) => (ids.length ? ids.includes(one.id) : stepOf(one.name) === name));
        const rest = await Promise.all(ids.filter((one) => !seen.some((other) => other.id === one)).map((one) => look("ended", project, one)));
        const all = [...seen, ...rest];
        return { name, open: all.some((one) => one && !one.over), done: all.length > 0 && all.every((one) => one?.over && one.at), at: all.map((one) => one?.at ?? "").sort().at(-1) };
      }));
      const open = found.filter((one) => one.open).map(({ name }) => name);
      if (open.length) return { ...task, waits: open };
      if (!found.every(({ done }) => done)) return task;
      const labels = await look("marks", project, task.parent) ?? [], where = (file.choices ?? []).flatMap(({ prefix }) => labels.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length).trim())).filter(Boolean);
      return { ...task, ready: { since: found.map(({ at }) => at).sort().at(-1), where: [...new Set(where)] } };
    }));
  };
}
