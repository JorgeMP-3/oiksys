// Reads from Plane the open tasks of one person («Seeing», docs/contracts/oiksys-plane-tasks-v1.md), and changes one («Finishing»). The list of Plane 1.5.1
// has no filter by person, so the open tasks of each project are read, whoever has them. What could not be read is said, never left out.
// It also reads what a new piece needs, and creates each of its parts («Creating»).
export class Refused extends Error { constructor(status, code, more = {}) { super(code); Object.assign(this, { status, code, more }); } }

const FIELDS = "id,name,target_date,priority,state,assignees,updated_at", QUERY = `expand=state&fields=${FIELDS}`;
// What the list of a person also reads: of which piece each one is, and since when it is finished. The operation of the agents asks for what its manifest says.
const AROUND = QUERY + ",parent,completed_at";
// One page answers both who has each task and where it opens. Do not fetch a directory of the project.
const TEAM = "expand=state,assignees,project&fields=id,name,target_date,state,assignees,project,sequence_id";
const ACTIVITY = "expand=state,assignees,project&fields=id,name,completed_at,state,assignees,project,sequence_id";
const CLOSED = new Set(["completed", "cancelled"]), DAY = /^\d{4}-\d\d-\d\d$/;
const PAGE = 250, AT_ONCE = 6, MOST = 40, TIME = 8000, KEEP = 30_000;
/** How long what was read is of use to whoever looks for a task: when they open it, it is read from Plane at that moment. */
export const LOOK = 5 * 60_000;
// After a change that nobody knows whether it was saved, how long nothing of that project is kept: Plane may still save it.
const LATE = 30_000;
/** With what it creates, so that Plane says which one it was if the same is asked twice. */
export const MARK = "oiksys";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** `why` something did not come: `unread`, nobody knows what it has; `outside`, this person is not in that project; `no_key`, theirs no longer works; `forbidden`, the way out says that they may not. */
class Missing extends Error { constructor(why) { super(why); this.why = why; } }
/** The short name of a task in Plane, as in «NUBE-12», or null. It is what its own address carries, and asking for it needs no other route. */
const SHORT = "expand=state,project&fields=project,sequence_id,";
const shortOf = ({ project, sequence_id: n }) => (typeof project?.identifier === "string" && project.identifier && Number.isSafeInteger(n) ? `${project.identifier}-${n}` : null);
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
    priority: one.priority ?? "none", open: !CLOSED.has(one.state?.group), ...("parent" in one ? { step: one.parent !== null, parent: one.parent } : {}), shared: one.assignees.length > 1, revision: one.updated_at };
}

/** Only names cross the boundary. An unknown person or date is neither an unassigned task nor a task without a date. */
function teamTask(one, project, completed, partial) {
  if (one?.project?.id !== project || !UUID.test(one.id) || typeof one.state?.group !== "string") missing("unread");
  if (completed ? one.state.group !== "completed" : CLOSED.has(one.state.group)) return null;
  const at = Date.parse(one.completed_at);
  if (completed) {
    // An undated completion could belong to the requested days. Never turn it into a complete, empty answer.
    if (!Number.isFinite(at) || !/(?:Z|[+-]\d\d:\d\d)$/.test(one.completed_at)) { partial.add(project); return null; }
    if (at < completed.start || at >= completed.end) return null;
  }
  const short = shortOf(one), due = completed ? null : one.target_date;
  if (!short || typeof one.name !== "string" || !Array.isArray(one.assignees)
    || due !== null && (!DAY.test(due) || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) missing("unread");
  const assignees = one.assignees.map(person => {
    const name = [person?.first_name, person?.last_name].filter(part => typeof part === "string").join(" ").trim() || person?.display_name;
    return typeof name === "string" && /[\p{L}\p{N}]/u.test(name) && name.length <= 300 ? name.trim() : missing("unread");
  });
  return { id: `${project}.${one.id}`, title: one.name.trim(), due, short, assignees, ...(completed ? { at } : { open: true }) };
}

/** How a step is: `over`, whether it is closed, and `at`, since when it is finished: null if it was cancelled, or Plane does not say it. */
const endOf = ({ id, name, state, completed_at: at }) => ({ id, name: String(name ?? "").trim(), over: CLOSED.has(state?.group), at: state?.group === "completed" && Number.isFinite(Date.parse(at)) ? new Date(at).toISOString() : null });

/** What Plane answered, once it is known that it was Plane. `code`, only when the way out answered instead of it. */
function bodyOf({ status, code, body }) {
  // `busy`: with this key nothing else is admitted for a while, neither by Plane nor by the way out.
  if (status === 429) throw Object.assign(new Missing("unread"), { busy: true });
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
   * @param {{ person: string, account: string, fresh?: boolean, team?: boolean, completed?: { start: number, end: number }, keep?: number, projects: Map<string, string>, ask: (path: string, signal: AbortSignal) => Promise<{ status: number, code?: string, wholeProject?: boolean, body?: any }> }} o
   *   `keep`, how old what is kept may be, that for an agent is nothing if it is not said; `projects`, the project of each client; `ask`, a GET inside the projects of the workspace, with the key of this person
   * @returns {Promise<{ client: string, tasks: object[], why: null | "unread" | "outside", some: boolean }[]>}  `some`: something of it was read.
   *   Each task has `around`, if it is not `fresh`: of what was read, the other steps of its piece or, of a piece, its own ones, whoever has them
   */
  async function list({ person, account, projects, ask, team = false, completed, fresh = false, keep = fresh ? 0 : KEEP }) {
    // The team list must neither take nor leave tasks in the personal page and search cache.
    if (completed) team = true;
    if (team) { fresh = true; keep = 0; }
    const partial = new Set();
    const limit = gate(AT_ONCE), end = AbortSignal.timeout(time), began = now();
    let asked = 0, stopped = false;
    for (const [key, { at }] of kept) if (began - at >= LOOK) kept.delete(key);
    const page = (project, cursor) => limit(async () => {
      if (stopped || end.aborted || asked >= MOST) missing("unread");
      asked++;
      const answer = await ask(`${project}/work-items/?per_page=${PAGE}&order_by=state__group&${completed ? ACTIVITY : team ? TEAM : fresh ? QUERY : AROUND}${cursor ? "&cursor=" + cursor : ""}`, end).catch(() => missing("unread"));
      // The first page carries the way out's check of this key's view, including when Plane sent no rows.
      if (team && !cursor && answer.wholeProject !== true) partial.add(project);
      // Plane counts what is asked with a key: asking more only makes it last longer.
      if (answer.status === 429) {
        stopped = true;
        if (fresh && !team) throw new Refused(429, "try_later");
      }
      let body;
      try { body = bodyOf(answer); } catch (error) {
        // They are no longer in the project, or their key no longer works: what was read before is of no use, to them or to their agent.
        for (const each of error.why === "no_key" ? projects.values() : error.why === "outside" ? [project] : []) forget({ person, account }, each);
        throw error;
      }
      return Array.isArray(body?.results) && Number.isSafeInteger(body.total_count) ? body : missing("unread");
    });
    /** Open tasks come first, so an open list can stop at a closed one. Completed tasks need all the pages.
     * A list is whole when none came twice and Plane counted the same every time. One that is
     * closed after it was read, with more pages to come, moves another one out of sight until the next reading (the gap of «Seeing», in the contract). */
    async function pass(project) {
      const ids = new Set(), counts = new Set(), tasks = [], steps = new Map();
      const said = (more) => ({ tasks: fresh ? tasks : tasks.map((one) => ({ ...one, around: (steps.get(one.parent ?? one.id.split(".")[1]) ?? []).filter(({ id }) => !one.id.endsWith(id)) })), ...more });
      let rows = 0, closed = false;
      const take = ({ total_count, results }) => {
        counts.add(total_count);
        for (const one of results) {
          const task = team ? teamTask(one, project, completed, partial) : taskOf(one, project, account), over = CLOSED.has(one.state?.group);
          if (closed && !over) missing("unread");
          if (task && (completed || task.open) && !ids.has(one.id)) tasks.push(task);
          if (one.parent && !ids.has(one.id)) steps.set(one.parent, [...(steps.get(one.parent) ?? []), endOf(one)]);
          closed = over; rows++; ids.add(one.id);
        }
      };
      for (let n = 0, cursor = ""; ; cursor = `${PAGE}:${++n}:0`) {
        let body;
        try { take(body = await page(project, cursor)); }
        catch (error) { if (!n || !(error instanceof Missing) || team && error.why !== "unread") throw error; return said({ failed: error.why }); }
        // Only open lists may stop at the first page with a closed task.
        const enough = closed && !completed;
        if (enough || !body.next_page_results) return said({ whole: counts.size === 1 && ids.size === rows && (enough || counts.has(rows)) });
        if (!body.results.length) return said({ failed: "unread" });
      }
    }
    async function read([client, project]) {
      const key = keyOf({ person, account }, project), before = kept.get(key), last = forgotten.get(key);
      // What an agent read has nothing around: it is of no use to a page.
      if (!team && before && began - before.at < keep && (fresh || !before.bare)) return { client, tasks: before.tasks, why: null, some: true };
      try {
        const one = await settled(project, async () => {
          const first = await pass(project);
          // What came the first time is still what was read, if the second one does not come.
          return first.whole || first.failed ? first : pass(project).catch((error) => { if (team || error.why === "no_key" || !(error instanceof Missing)) throw error; return first; });
        });
        if (one.failed === "no_key") missing("no_key");
        if (keep && one.whole && quiet(project) && forgotten.get(key) === last && !(fresh && kept.has(key))) kept.set(key, { at: began, tasks: one.tasks, bare: fresh });
        return { client, tasks: one.tasks, why: one.whole && !partial.has(project) ? null : "unread", some: true };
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
    return error.why === "no_key" ? new Refused(409, "no_key") : error.why === "forbidden" ? new Refused(403, "forbidden") : Object.assign(new Refused(503, "unavailable"), { outside: error.why === "outside", busy: error.busy === true });
  }
  /** One task, as it is in Plane at this moment, or null: it is not there, or not of this account. `end`, until when it is waited for. `short`: also its short name. Not before a change: for the one that an agent prepared, the way out only lets the other reading through. */
  async function one({ account, client, project, id, ask, short = false, end = AbortSignal.timeout(time) }) {
    try {
      const task = await settled(project, async () => {
        const body = bodyOf(await ask(`${project}/work-items/${id}/?${short ? SHORT + FIELDS : QUERY},parent`, end).catch(() => missing("unread"))), said = taskOf(body, project, account);
        return said && (short ? { ...said, short: shortOf(body) } : said);
      });
      return task && { ...task, client };
    } catch (error) {
      if (error.why === "outside") return null;
      throw refusal(error);
    }
  }
  /** One task now, whoever has it, or null if absent. Only preparation asks for the number printed on the card. */
  async function current({ project, id, ask, end, preparing = false }) {
    try {
      return await settled(project, async () => {
        const one = bodyOf(await ask(`${project}/work-items/${id}/?${preparing ? SHORT + FIELDS : QUERY},parent`, end).catch(() => missing("unread")));
        if (one?.id !== id || !Array.isArray(one.assignees) || typeof one.state?.id !== "string" || typeof one.state.group !== "string" || typeof one.updated_at !== "string" || one.parent === undefined) missing("unread");
        const code = one.project?.identifier;
        const short = one.project?.id === project && one.sequence_id > 0 && typeof code === "string" && code.trim() && !/[\p{Cc}\p{Cf}]/u.test(code) ? shortOf(one) : null;
        return { title: String(one.name ?? "").trim(), short, due: DAY.test(one.target_date) ? one.target_date : null, state: one.state.id, open: !CLOSED.has(one.state.group), people: one.assignees, revision: one.updated_at, step: one.parent !== null };
      });
    } catch (error) {
      if (error.why === "outside") return null;
      throw refusal(error);
    }
  }
  /** The states of a project in which a task is finished: which one each is, and its name. */
  async function endings({ project, ask, end }) {
    try {
      const { results, next_page_results: more } = bodyOf(await ask(`${project}/states/`, end).catch(() => missing("unread"))) ?? {};
      if (!Array.isArray(results) || more || !results.every((one) => typeof one?.id === "string" && typeof one.group === "string")) missing("unread");
      return results.filter(({ group }) => group === "completed").map(({ id, name }) => ({ id, name: String(name ?? "").trim() }));
    } catch (error) { throw refusal(error); }
  }
  /**
   * The open tasks of a project, whoever has them, in the order in which they were made. Plane gives what is open first, so nothing is asked for
   * after a closed one. If something moved from one page to another while it was read, it is read again.
   */
  async function open({ project, ask, end }) {
    async function read() {
      const found = new Map(), counts = new Set();
      for (let n = 0, rows = 0; n < MOST; n++) {
        const { results, total_count: total, next_page_results: more } = bodyOf(await ask(`${project}/work-items/?per_page=${PAGE}&order_by=state__group&expand=state&fields=id,name,parent,state,sequence_id&cursor=${PAGE}:${n}:0`, end).catch(() => missing("unread"))) ?? {};
        if (!Array.isArray(results) || !Number.isSafeInteger(total) || !results.every((one) => typeof one?.id === "string" && one.parent !== undefined && (one.state === null || typeof one.state?.group === "string"))) missing("unread");
        counts.add(total); rows += results.length;
        for (const one of results) found.set(one.id, one);
        if (!more || results.some(({ state }) => CLOSED.has(state?.group))) return counts.size === 1 && found.size === rows ? [...found.values()] : null;
      }
      return missing("unread");
    }
    try {
      return (await read() ?? await read() ?? missing("unread")).filter(({ state }) => !CLOSED.has(state?.group)).sort((a, b) => a.sequence_id - b.sequence_id).map(({ id, name, parent }) => ({ id, name: String(name ?? "").trim(), parent }));
    } catch (error) { throw refusal(error); }
  }
  /** The names of the open steps of each piece of a project. */
  async function unfinished(where) {
    const steps = new Map();
    for (const { name, parent } of await open(where)) if (parent) steps.set(parent, [...steps.get(parent) ?? [], name]);
    return steps;
  }
  /** Who may have a task of a project in Plane, by account, with the name that is seen there and the whole one. Plane also lists who is no longer in it, with `is_active`. */
  async function members({ project, ask, end }) {
    try {
      const { results, next_page_results: more } = bodyOf(await ask(`${project}/project-members-lite/?per_page=1000`, end).catch(() => missing("unread"))) ?? {};
      if (!Array.isArray(results) || more || !results.every((one) => typeof one?.id === "string")) missing("unread");
      return new Map(results.filter((one) => one.is_active === true && one.is_bot === false && one.role >= 15).map((one) => [one.id, { name: String(one.display_name ?? "").trim(), whole: `${one.first_name ?? ""} ${one.last_name ?? ""}`.trim() }]));
    } catch (error) { throw refusal(error); }
  }
  /** The labels of a project: its name and which one it is. Of two with the same name, the first. */
  async function labels({ project, ask, end }) {
    try {
      const { results, next_page_results: more } = bodyOf(await ask(`${project}/labels/?per_page=1000`, end).catch(() => missing("unread"))) ?? {};
      if (!Array.isArray(results) || more || !results.every((one) => typeof one?.id === "string" && typeof one.name === "string")) missing("unread");
      return new Map(results.toReversed().map((one) => [one.name.trim(), one.id]));
    } catch (error) { throw refusal(error); }
  }
  /** What a copy needs of a piece, or null: it is not there. */
  async function piece({ project, id, ask, end }) {
    try {
      const one = bodyOf(await ask(`${project}/work-items/${id}/?expand=labels&fields=id,name,description_html,labels,assignees,parent`, end).catch(() => missing("unread")));
      if (typeof one?.name !== "string" || !Array.isArray(one.assignees) || !Array.isArray(one.labels) || !one.labels.every((label) => typeof label?.name === "string") || one.parent === undefined) missing("unread");
      return { name: one.name.trim(), text: one.description_html, labels: one.labels.map(({ name }) => name.trim()), people: one.assignees, parent: one.parent };
    } catch (error) {
      if (error.why === "outside") return null;
      throw refusal(error);
    }
  }
  /** The steps of a piece, in the order in which they were made. Plane does not give them by themselves, so its whole project is read: one that is missing would be missing in the copy. */
  async function steps({ project, id, ask, end }) {
    const limit = gate(AT_ONCE), page = (n) => limit(async () => {
      const body = bodyOf(await ask(`${project}/work-items/?per_page=${PAGE}&order_by=sequence_id&fields=id,name,parent,assignees,sequence_id&cursor=${PAGE}:${n}:0`, end).catch(() => missing("unread")));
      if (!Array.isArray(body?.results) || !Number.isSafeInteger(body.total_count) || !body.results.every((one) => typeof one?.id === "string" && Array.isArray(one.assignees) && one.parent !== undefined)) missing("unread");
      return body;
    });
    try {
      const first = await page(0), pages = Math.ceil(first.total_count / PAGE);
      if (pages > MOST) missing("unread");
      const all = [first, ...await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, n) => page(n + 1)))], found = new Map(all.flatMap(({ results }) => results).map((one) => [one.id, one]));
      if (found.size !== first.total_count || all.some(({ total_count }) => total_count !== first.total_count)) missing("unread");
      return [...found.values()].filter(({ parent }) => parent === id).sort((a, b) => a.sequence_id - b.sequence_id).map((one) => ({ name: String(one.name ?? "").trim(), people: one.assignees }));
    } catch (error) { throw refusal(error); }
  }
  /** Which one was created with this identifier, or null if there is none. */
  async function find({ project, external_id, ask, wait }) {
    try {
      const said = await ask(`${project}/work-items/?${new URLSearchParams({ external_source: MARK, external_id, fields: "id" })}`, AbortSignal.timeout(wait)).catch(() => missing("unread"));
      if (said.status === 404 && !said.code) return null;
      const { id } = bodyOf(said) ?? {};
      return UUID.test(id) ? id : missing("unread");
    } catch (error) { throw refusal(error); }
  }
  /** Creates one, once: which one it is and whose, a refusal, when it is known that it was not saved, or `unknown`. Plane answers 409 with the first one to whoever repeats an identifier. */
  async function create({ project, body, ask, times }) {
    const over = changing(project);
    let known = false;
    try {
      const { status, code, body: said } = await ask(`${project}/work-items/`, AbortSignal.timeout(times.change), body, "POST").catch(() => ({}));
      if (!code && [201, 409].includes(status) && UUID.test(said?.id)) { known = true; return { task: said.id, people: status === 201 ? said.assignees : null }; }
      const why = code ? ![502, 504].includes(status) && (["no_key", "forbidden"].includes(code) ? code : "unread") : status >= 400 && status < 500 && (status === 403 ? "forbidden" : status === 429 ? "unread" : "refused");
      if (!why) return "unknown";
      known = true;
      return status === 429 ? new Refused(503, "too_many") : why === "refused" ? new Refused(409, "refused") : refusal(new Missing(why));
    } finally { over(known); }
  }
  /**
   * Sends a change of a task, once, and says what became of it: `done`, `unknown`, or the refusal: nothing was saved. `is(task)`: whether the task,
   * as Plane has it afterwards, is as it was asked. What Plane answers to the change is not enough, and nor is that nothing came: it is looked at.
   */
  /** What a task of any account is called, `title` and `short`, or null: it is not there, or whoever asks may not see it. */
  async function called({ project, id, ask, end }) {
    const { status, code, body } = await ask(`${project}/work-items/${id}/?${SHORT}id,name`, end);
    return !code && status === 200 && typeof body?.name === "string" ? { title: body.name.trim(), short: shortOf(body) } : null;
  }
  /** How another step is, whoever has it, or null: it is not known, or it is not there. */
  async function ended({ project, id, ask, end }) {
    const { status, code, body } = await ask(`${project}/work-items/${id}/?expand=state&fields=id,name,state,completed_at`, end);
    return !code && status === 200 && typeof body?.state?.group === "string" ? endOf(body) : null;
  }
  /** The labels of a piece, or null. */
  async function marks({ project, id, ask, end }) {
    const { status, code, body } = await ask(`${project}/work-items/${id}/?expand=labels&fields=id,labels`, end);
    return !code && status === 200 && Array.isArray(body?.labels) && body.labels.every((one) => typeof one?.name === "string") ? body.labels.map(({ name }) => name.trim()) : null;
  }
  /** Who has a step now, by account. `null`, it is not there any more; `undefined`, it is not known. */
  async function assigned({ project, id, ask, wait }) {
    const { status, code, body } = await ask(`${project}/work-items/${id}/?fields=id,assignees`, AbortSignal.timeout(wait)).catch(() => ({}));
    return code ? undefined : status === 404 ? null : status === 200 && Array.isArray(body?.assignees) ? body.assignees : undefined;
  }
  /** Sets the people of a step that was just created: `done`, `refused`, `later`, when Plane asks to wait, or `unknown`. Asking twice for the same leaves the same. */
  async function assign({ project, id, people, ask, times }) {
    const over = changing(project);
    let known = false;
    try {
      const { status, code } = await ask(`${project}/work-items/${id}/`, AbortSignal.timeout(times.change), { assignees: people }).catch(() => ({}));
      if (code === "no_key") { known = true; throw new Refused(409, "no_key"); }
      const said = code ? (code === "forbidden" ? "refused" : "unknown") : status === 200 ? "done" : status === 429 ? "later" : status >= 400 && status < 500 ? "refused" : "unknown";
      known = said !== "unknown";
      return said;
    } finally { over(known); }
  }
  async function change({ project, id, body, ask, is, times, read = "state,assignees" }) {
    const over = changing(project), path = `${project}/work-items/${id}/`;
    let known = false;
    try {
      const { status, code } = await ask(path, AbortSignal.timeout(times.change), body).catch(() => ({}));
      // The way out says these before the change leaves, or once Plane has refused the key. With 502 and 504 nobody knows.
      const refused = code ? ![502, 504].includes(status) && (["no_key", "forbidden"].includes(code) ? code : "unread") : status >= 400 && status < 500 && (status === 403 ? "forbidden" : "unread");
      if (refused) { known = true; return refusal(new Missing(refused)); }
      const after = await ask(path + "?fields=" + read, AbortSignal.timeout(times.after)).then(bodyOf).catch(() => null);
      known = Boolean(after) && is(after);
      return known ? "done" : "unknown";
    } finally { over(known); }
  }
  /** What this person had read of a project is no longer so. Of the others nothing is touched: nobody has asked yet whether this one may change anything. */
  function forget(who, project) { const key = keyOf(who, project); kept.delete(key); forgotten.set(key, {}); }
  return { list, one, current, endings, open, unfinished, members, labels, piece, steps, find, create, called, ended, marks, assigned, assign, change, forget };
}
