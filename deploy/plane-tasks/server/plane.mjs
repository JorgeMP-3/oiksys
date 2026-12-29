// Reads from Plane the open tasks of one person («Seeing», docs/contracts/oiksys-plane-tasks-v1.md), and changes one («Finishing»). The list of Plane 1.5.1
// has no filter by person, so the open tasks of each project are read, whoever has them. What could not be read is said, never left out.
export class Refused extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }

const FIELDS = "id,name,target_date,priority,state,assignees,updated_at", QUERY = `expand=state&fields=${FIELDS}`;
const CLOSED = new Set(["completed", "cancelled"]), DAY = /^\d{4}-\d\d-\d\d$/;
const PAGE = 250, AT_ONCE = 6, MOST = 40, TIME = 8000, KEEP = 30_000;
// After a change that nobody knows whether it was saved, how long nothing of that project is kept: Plane may still save it.
const LATE = 30_000;

/** `why` something did not come: `unread`, nobody knows what it has; `outside`, this person is not in that project; `no_key`, theirs no longer works; `forbidden`, the way out says that they may not. */
class Missing extends Error { constructor(why) { super(why); this.why = why; } }
const missing = (why) => { throw new Missing(why); };

/** So many at a time; the rest wait in the order they came. Whoever ends gives their place to the next one. */
function gate(most) {
  let busy = 0;
  const line = [];
  return async (work) => {
    if (busy < most) busy++; else await new Promise((go) => line.push(go));
    try { return await work(); } finally { line.length ? line.shift()() : busy--; }
  };
}

/** A task as it is shown, or null if it is not one of this account. One that cannot be understood is not taken for somebody else's. */
function taskOf(one, project, account) {
  if (typeof one?.id !== "string" || !Array.isArray(one.assignees) || (one.state !== null && typeof one.state?.group !== "string")) missing("unread");
  if (!one.assignees.includes(account)) return null;
  return { id: `${project}.${one.id}`, title: String(one.name ?? "").trim(), due: DAY.test(one.target_date) ? one.target_date : null, state: one.state?.name ?? "",
    priority: one.priority ?? "none", open: !CLOSED.has(one.state?.group), shared: one.assignees.length > 1, revision: one.updated_at };
}

/** What Plane answered, once it is known that it was Plane. `code`, only when the way out answered instead of it. */
function bodyOf({ status, code, body }) {
  if (code) missing(["no_key", "forbidden"].includes(code) ? code : "unread");
  if ([401, 403, 404].includes(status)) missing("outside");
  if (status !== 200) missing("unread");
  return body;
}

/** @param {{ now?: () => number, time?: number }} [o]  `time`: how long a whole list may take, in milliseconds */
export function planeReader({ now = Date.now, time = TIME } = {}) {
  // What each person had in each project. Permissions are not here: whoever asks for it has just been looked at.
  const kept = new Map(), keyOf = ({ person, account }, project) => [person, account, project].join(" ");
  // When what is kept of somebody in a project was last taken away: what they began to read before is not kept either.
  const forgotten = new Map();
  // What is being changed from here, by project. `n` moves when a change goes out and when its answer comes.
  const moves = new Map(), turnOf = (project) => moves.get(project)?.n ?? 0, quiet = (project) => { const one = moves.get(project); return !one || (!one.open && one.until <= now()); };
  /** A change of a project goes out: what was read of it before is of no use to anybody. What it gives says when it is over and whether it is known what became of it. */
  function changing(project) {
    const one = moves.get(project) ?? { n: 0, open: 0, until: 0 }, moved = () => { one.n++; for (const key of kept.keys()) if (key.endsWith(" " + project)) kept.delete(key); };
    moves.set(project, one); one.open++; moved();
    return (known) => { one.open--; if (!known) one.until = now() + LATE; moved(); };
  }
  /** Reads something of a project, and again if a change of it went out or was answered meanwhile. */
  async function settled(project, work) { for (;;) { const turn = turnOf(project), read = await work(); if (turnOf(project) === turn) return read; } }

  /**
   * @param {{ person: string, account: string, fresh?: boolean, projects: Map<string, string>, ask: (path: string, signal: AbortSignal) => Promise<{ status: number, code?: string, body?: any }> }} o
   *   `projects`, the project of each client; `ask`, a GET inside the projects of the workspace, with the key of this person
   * @returns {Promise<{ client: string, tasks: object[], why: null | "unread" | "outside", some: boolean }[]>}  `some`: something of it was read
   */
  async function list({ person, account, projects, ask, fresh = false }) {
    const limit = gate(AT_ONCE), end = AbortSignal.timeout(time), began = now();
    let asked = 0, stopped = false;
    for (const [key, { at }] of kept) if (began - at >= KEEP) kept.delete(key);
    const page = (project, cursor) => limit(async () => {
      if (stopped || end.aborted || asked >= MOST) missing("unread");
      asked++;
      const answer = await ask(`${project}/work-items/?per_page=${PAGE}&order_by=state__group&${QUERY}${cursor ? "&cursor=" + cursor : ""}`, end).catch(() => missing("unread"));
      // Plane counts what is asked with a key: asking more only makes it last longer.
      if (answer.status === 429) stopped = true;
      const body = bodyOf(answer);
      return Array.isArray(body?.results) && Number.isSafeInteger(body.total_count) ? body : missing("unread");
    });
    /** The open tasks of a project. They come first, so nothing is asked for after a closed one: Plane goes to its database once for each
     * task, and an old project is mostly closed. It is whole when none came twice and Plane counted the same every time. One that is
     * closed after it was read, with more pages to come, moves another one out of sight until the next reading (the gap of «Seeing», in the contract). */
    async function pass(project) {
      const ids = new Set(), counts = new Set(), tasks = [];
      let rows = 0, closed = false;
      const take = ({ total_count, results }) => {
        counts.add(total_count);
        for (const one of results) {
          const task = taskOf(one, project, account), over = CLOSED.has(one.state?.group);
          if (closed && !over) missing("unread");
          if (task?.open && !ids.has(one.id)) tasks.push(task);
          closed = over; rows++; ids.add(one.id);
        }
      };
      for (let n = 0, cursor = ""; ; cursor = `${PAGE}:${++n}:0`) {
        let body;
        try { take(body = await page(project, cursor)); }
        catch (error) { if (!n || !(error instanceof Missing)) throw error; return { tasks, failed: error.why }; }
        if (closed || !body.next_page_results) return { tasks, whole: counts.size === 1 && ids.size === rows && (closed || counts.has(rows)) };
        if (!body.results.length) return { tasks, failed: "unread" };
      }
    }
    async function read([client, project]) {
      const key = keyOf({ person, account }, project), before = !fresh && kept.get(key), last = forgotten.get(key);
      if (before) return { client, tasks: before.tasks, why: null, some: true };
      try {
        const one = await settled(project, async () => {
          const first = await pass(project);
          // What came the first time is still what was read, if the second one does not come.
          return first.whole || first.failed ? first : pass(project).catch((error) => { if (error.why === "no_key" || !(error instanceof Missing)) throw error; return first; });
        });
        if (one.failed === "no_key") missing("no_key");
        if (!fresh && one.whole && quiet(project) && forgotten.get(key) === last) kept.set(key, { at: began, tasks: one.tasks });
        return { client, tasks: one.tasks, why: one.whole ? null : "unread", some: true };
      } catch (error) {
        if (!(error instanceof Missing) || error.why === "no_key") throw error;
        return { client, tasks: [], why: error.why === "outside" ? "outside" : "unread", some: false };
      }
    }
    try { return (await Promise.all([...projects].map(read))).map((one) => ({ ...one, tasks: one.tasks.map((task) => ({ ...task, client: one.client })) })); }
    catch (error) { throw error instanceof Missing ? new Refused(409, "no_key") : error; }
  }

  /** What did not come of one task, as it is answered. */
  function refusal(error) {
    if (!(error instanceof Missing)) return error;
    return error.why === "no_key" ? new Refused(409, "no_key") : error.why === "forbidden" ? new Refused(403, "forbidden") : new Refused(503, "unavailable");
  }
  /** One task, as it is in Plane at this moment, or null: it is not there, or not of this account. `end`, until when it is waited for. */
  async function one({ account, client, project, id, ask, end = AbortSignal.timeout(time) }) {
    try {
      const task = await settled(project, async () => taskOf(bodyOf(await ask(`${project}/work-items/${id}/?${QUERY}`, end).catch(() => missing("unread"))), project, account));
      return task && { ...task, client };
    } catch (error) {
      if (error.why === "outside") return null;
      throw refusal(error);
    }
  }
  /** The states of a project in which a task is finished. */
  async function endings({ project, ask, end }) {
    try {
      const { results, next_page_results: more } = bodyOf(await ask(`${project}/states/`, end).catch(() => missing("unread"))) ?? {};
      if (!Array.isArray(results) || more || !results.every((one) => typeof one?.id === "string" && typeof one.group === "string")) missing("unread");
      return results.filter(({ group }) => group === "completed").map(({ id }) => id);
    } catch (error) { throw refusal(error); }
  }
  /** Who may have a task of a project in Plane, by account, with the name they have there. Plane also lists who is no longer in it, with `is_active`. */
  async function members({ project, ask, end }) {
    try {
      const { results, next_page_results: more } = bodyOf(await ask(`${project}/project-members-lite/?per_page=1000`, end).catch(() => missing("unread"))) ?? {};
      if (!Array.isArray(results) || more || !results.every((one) => typeof one?.id === "string")) missing("unread");
      return new Map(results.filter((one) => one.is_active === true && one.is_bot === false && one.role >= 15).map((one) => [one.id, String(one.display_name ?? "").trim()]));
    } catch (error) { throw refusal(error); }
  }
  /**
   * Sends a change of a task, once, and says what became of it: `done`, `unknown`, or the refusal: nothing was saved. `is(task)`: whether the task,
   * as Plane has it afterwards, is as it was asked. What Plane answers to the change is not enough, and nor is that nothing came: it is looked at.
   */
  async function change({ project, id, body, ask, is, times }) {
    const over = changing(project), path = `${project}/work-items/${id}/`;
    let known = false;
    try {
      const { status, code } = await ask(path, AbortSignal.timeout(times.change), body).catch(() => ({}));
      // The way out says these before the change leaves, or once Plane has refused the key. With 502 and 504 nobody knows.
      const refused = code ? ![502, 504].includes(status) && (["no_key", "forbidden"].includes(code) ? code : "unread") : status >= 400 && status < 500 && (status === 403 ? "forbidden" : "unread");
      if (refused) { known = true; return refusal(new Missing(refused)); }
      const after = await ask(path + "?fields=state,assignees", AbortSignal.timeout(times.after)).then(bodyOf).catch(() => null);
      known = Boolean(after) && is(after);
      return known ? "done" : "unknown";
    } finally { over(known); }
  }
  /** What this person had read of a project is no longer so. Of the others nothing is touched: nobody has asked yet whether this one may change anything. */
  function forget(who, project) { const key = keyOf(who, project); kept.delete(key); forgotten.set(key, {}); }
  return { list, one, endings, members, change, forget };
}
