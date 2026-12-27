// Webs: only the catalogue tells us which sites we can ask about. A version is identified by its web and label,
// never by its position in that catalogue.
//
// Several reads and saves can be on their way at once, and their answers come in any order. Each one is joined to what is
// known (webs-model.js) and takes nothing from it. What a list or a permission says has no order of its own: if what was known
// was learnt after asking for it, either of the two may be the older. When they do not agree, less is offered and it is asked for again.
import { TOGETHER } from "./work-actions.js";
import { addressOf, placeOf, problemOf, joinDecisions, joinVersions, laterSettings, SLUG, LABEL, STATES, DECISIONS, COMMENT_MAX } from "./webs-model.js";

export const api = (web, version) => "/api/webs" + (web ? "/" + web.slug : "") + (version ? "/versions/" + version.label : "");
const CAPS = ["can_add", "can_admin", "can_decide", "can_upload", "can_publish"];
const allowed = (caps) => Object.fromEntries(CAPS.map((key) => [key, caps?.can_read === true && caps[key] === true]));
const unavailable = (error) => [401, 403, 404].includes(error.status);
const versionOf = (v) => LABEL.test(v?.label ?? "") && STATES.includes(v.state);

/** `together`: how long the list waits for all of its webs before it is shown. */
export function createWebs({ read, send, session, ingest, address, together = TOGETHER }) {
  // Of the space and of the clients of the person: `undefined` until they come, and `null` if they could not be read.
  const state = { kind: "loading", place: placeOf(address.search()), webs: [], caps: {}, filter: "", done: null, projects: undefined, admin: undefined, renewing: false };
  const listeners = new Set(), draw = () => listeners.forEach((f) => f());
  const current = () => state.webs.find((w) => w.slug === state.place.web);
  const chosen = (web = current()) => web?.versions?.find((v) => v.label === state.place.version) ?? web?.versions?.[0];
  const href = (where) => addressOf(address.search(), where);
  let generation = 0, page = 0, asked = 0, clients = 0, settings = null;

  // ── What is known ──
  /** Every web there has been in the list. An answer finds its own here, also when the list has been read again meanwhile. */
  const known = new Map();
  /** It goes up each time something is learnt. With what it said when something was asked for (`began`), what has been learnt since is known. */
  let clock = 0;

  /**
   * What a person may do in Webs (`state`) or in one web. Only an answer asked for after what is known gives anything: any
   * other can only take it away, and then it is `unsure`. Every no counts from the moment it comes.
   */
  function may(of, caps, began) {
    const crossed = of.permitted > began, had = of.caps, agree = CAPS.every((key) => (had[key] === true) === caps[key]);
    of.caps = crossed ? Object.fromEntries(CAPS.map((key) => [key, caps[key] && had[key] === true])) : caps;
    of.unsure = crossed && (of.unsure || !agree);
    if (!crossed || CAPS.some((key) => !caps[key])) of.permitted = ++clock;
  }
  /** While something is on its way that says what may be done, that is waited for. If the last one leaves it unsure, it is asked for once more. */
  const asking = (of) => { of.waits = (of.waits ?? 0) + 1; };
  const answered = (of, ask) => { if (--of.waits === 0 && of.unsure) ask(); };
  /**
   * What an answer says of a version: its `state`, and its decisions if it brings them. The state is that of the last
   * decision. A list brings the state alone, and only its decisions tell which of two states came after. Until they are
   * read again, the version is in `doubt` and nothing is decided about it.
   */
  function learn(version, { state: said, ...value }, decisions, began) {
    Object.assign(version, value);
    if (decisions) {
      version.decisions = joinDecisions(version.decisions ?? [], decisions);
      if (!(version.doubt > began)) Object.assign(version, { state: version.decisions.at(-1)?.to_state ?? said, doubt: 0 });
    } else if (!version.state) version.state = said;
    // Nothing goes back to «propuesta»: a list that says so is from before the decision.
    else if (said !== version.state && said !== "propuesta") {
      if (version.state === "propuesta" || !(version.learnt > began)) version.state = said;
      version.doubt = ++clock;
    }
    version.learnt = ++clock;
  }
  /** The versions of a web that an answer brings. Those it does not have were uploaded after it. */
  function learnAll(web, versions, began) {
    const since = new Map((web.all ?? []).map((version) => [version.label, version]));
    const said = versions.map((value) => { const version = since.get(value.label) ?? {}; since.delete(value.label); learn(version, value, null, began); return version; });
    web.all = joinVersions([...since.values()], said);
  }
  function uploaded(web, version) {
    if (!web.all?.some(({ label }) => label === version.label)) web.all = joinVersions([{ ...version, learnt: ++clock }], web.all ?? []);
    if (web.versions) web.versions = web.all;
    draw();
  }
  /** A web that has just been created: in the list from now on, also in one that was asked for before. */
  function created(value) {
    const web = known.get(value.slug) ?? {};
    known.set(value.slug, web);
    Object.assign(web, value, { caps: {}, reading: true, late: false, gone: false, created: ++clock });
    state.webs = [web, ...state.webs.filter((one) => one !== web)];
    again(web);
    draw();
  }
  function learnSettings(value) {
    settings = settings ? laterSettings(settings, value) : value;
    if (state.admin) state.admin = settings;
    return settings;
  }

  // ── Reading ──
  /** A no is a no, whatever came before or comes after it: the web is back with a list that was asked for since. */
  function refused(web) {
    web.gone = ++clock;
    state.webs = state.webs.filter((one) => one !== web);
    // What had just been done there has its name in it.
    if (state.done?.web === web) state.done = null;
  }
  /**
   * The versions of a web. What each answer brings is kept, and only the last one asked for says that it has been read or that it cannot be:
   * `web.checking`, from when somebody comes in until then, and `web.reading`, until the first one comes.
   */
  async function versions(web) {
    const mine = web.asked = (web.asked ?? 0) + 1, began = clock, last = () => mine === web.asked;
    asking(web);
    try {
      const body = await read(api(web));
      if (body.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      if (!body.versions.every(versionOf)) throw new Error("invalid_versions");
      learnAll(web, body.versions, began);
      may(web, allowed(body.capabilities), began);
      if (last() || web.checking && web.reading) Object.assign(web, { reading: false, versions: web.all });
      else if (web.versions) web.versions = web.all;
      if (last()) web.checking = null;
      answered(web, () => again(web));
    } catch (error) {
      web.waits--;
      if (unavailable(error)) refused(web);
      else if (last()) Object.assign(web, { reading: false, checking: null, caps: {}, versions: undefined });
    }
  }
  /** Somebody may have uploaded a version since they were read. Until it is known which is the last one, nothing is decided or uploaded. */
  async function again(web) {
    const shown = web === current() && chosen();
    web.checking = true;
    await versions(web);
    draw();
    if (web === current() && (chosen() !== shown || chosen()?.doubt)) details(web);
  }

  async function start() {
    const ticket = ++generation, from = page, began = clock;
    const now = () => ticket === generation;
    Object.assign(state, { kind: "loading", caps: {}, webs: [], admin: undefined, renewing: false, done: null });
    draw();
    try {
      const mine = readProjects(), list = await read(api());
      if (!now()) return;
      if (list.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      may(state, allowed(list.capabilities), began);
      const { caps } = state, rows = list.webs.filter((web) => SLUG.test(web.slug) && typeof web.name === "string").map((value) => {
        const web = known.get(value.slug) ?? {};
        known.set(value.slug, web);
        return Object.assign(web, value, { caps: {}, versions: undefined, reading: true, checking: null, late: false, gone: web.gone > began && web.gone });
      });
      // The API has no summary. Limit concurrent requests, the web of the address first, and isolate a failed read.
      const order = [...rows].sort((a, b) => (b.slug === state.place.web) - (a.slug === state.place.web)).values();
      const worker = async () => {
        for (const web of order) {
          await versions(web);
          if (!now()) return;
          // The list is already on screen: this one stays where it was, and if it is the open one, it opens now.
          if (web.late) web === current() ? moved(true) : draw();
        }
      };
      const admin = caps.can_admin ? readAdmin() : null;
      await atMost(together, Promise.all([mine, admin, ...Array.from({ length: 4 }, worker)]));
      if (!now()) return;
      for (const web of rows) web.late = web.reading;
      const since = [...known.values()].filter((web) => web.created > began && !rows.includes(web));
      Object.assign(state, { kind: "ready", webs: [...since, ...rows].filter((web) => !web.gone) });
      // Whoever has gone to another place while the list was loading comes into it now.
      if (page !== from) state.place = {};
      moved(page === from);
    } catch (error) {
      if (now()) { state.kind = unavailable(error) ? "denied" : "down"; draw(); }
    }
  }
  /** One that fails says nothing of those that came before. */
  async function readProjects() {
    const mine = ++clients, projects = await session().then((one) => one.user.projects ?? []).catch(() => null);
    if (projects ? mine < (state.projects?.asked ?? 0) : state.projects || mine !== clients) return;
    state.projects = projects && Object.assign(projects, { asked: mine });
    if (state.kind === "ready") draw();
  }
  /** The space in use and the permissions. Each upload takes room, and somebody else may have changed who may do what. The last thing known, or null. */
  async function readAdmin() {
    const mine = ++asked, value = await read(api() + "/admin").catch(() => null);
    if (value) learnSettings(value);
    // The last one asked for says whether they can be read.
    if (mine === asked) Object.assign(state, { renewing: false, admin: value && settings });
    if (state.kind === "ready") draw();
    return value && settings;
  }
  const atMost = (ms, work) => { let timer; return Promise.race([work, new Promise((done) => { timer = setTimeout(done, ms); })]).finally(() => clearTimeout(timer)); };

  async function detail(web, version) {
    const began = clock;
    asking(web);
    try {
      const answer = await read(api(web, version));
      if (answer.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      if (!versionOf(answer.version) || answer.version.label !== version.label || !Array.isArray(answer.decisions)) throw new Error("invalid_version");
      learn(version, answer.version, answer.decisions, began);
      version.failed = false;
      may(web, allowed(answer.capabilities), began);
      // Of a web whose versions could not be read, nothing is offered.
      if (!web.versions) web.caps = {};
      if (version.doubt && web === current()) { web.waits--; return detail(web, version); }
      answered(web, () => again(web));
    } catch (error) {
      web.waits--;
      if (unavailable(error)) refused(web);
      // One that fails after a newer one has come takes nothing away.
      else if (version.doubt || !version.decisions || !(version.learnt > began)) version.failed = true;
    }
    draw();
  }

  function details(web) {
    const version = chosen(web);
    if (!version) return;
    detail(web, version);
    const previous = web.versions[web.versions.indexOf(version) + 1];
    if (version.state === "propuesta" && previous && previous.state !== "propuesta") detail(web, previous);
  }

  /** `fresh`: the versions of the open web have just been read. */
  function moved(fresh = false) {
    const before = state.place;
    ++page;
    state.place = placeOf(address.search());
    state.done = null;
    const web = current();
    // Who comes into a web, or asks for its last version, reads its versions again. A read that had already begun may not
    // have what was uploaded since.
    if (web && !fresh && (web.slug !== before.web || !state.place.version || web.checking)) again(web);
    // And who comes into the permissions, the permissions and the space.
    if (state.place.kind === "admin" && before.kind !== "admin" && !fresh && state.caps.can_admin) { state.renewing = true; readAdmin(); }
    draw();
    if (web) details(web);
  }
  function open(where, replace = false) {
    const query = href(where);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    for (const web of state.webs) web.late &&= web.reading;
    moved();
  }
  /** `web`: the one that `title` names. */
  function done(action, title = "", web = null) {
    state.done = { action, title, web };
    draw();
  }
  /** Refused: what the person may do has changed, and it is read again, so that no button stays for it. In doubt, no. */
  async function rights(web) {
    const began = clock, of = (url, no) => read(url).then((body) => allowed(body.capabilities), (error) => { if (unavailable(error)) no?.(); return allowed(); });
    asking(state);
    if (web) asking(web);
    const [all, own] = await Promise.all([of(api()), web && of(api(web), () => refused(web))]);
    may(state, all, began);
    if (web) may(web, own, began);
    draw();
    answered(state, () => rights());
    if (web) answered(web, () => again(web));
  }
  // An absent or unreadable success is uncertain. `web`: whose permission is read again if it is refused (null, that of all). A check reads again, never repeats a write.
  async function write(url, body, method, web) {
    let answer;
    try { answer = await (method === "gzip" ? ingest(url, body) : send(url, body, method)); }
    catch { return { problem: "unknown" }; }
    // A failure without a code is not of the server of Webs, but of what is between: it may have been saved all the same.
    if (answer.status >= 500 && typeof answer.body?.error?.code !== "string") return { problem: "unknown" };
    if (answer.status < 200 || answer.status >= 300) {
      const problem = problemOf(answer.status, answer.body?.error?.code).kind;
      if (problem === "denied" && web !== undefined) await rights(web);
      else if (problem === "gone" && web) { refused(web); draw(); }
      return { problem };
    }
    return answer.body ? { value: answer.body } : { problem: "unknown" };
  }
  /** A web that this person can no longer see: what the page has read of it goes, also from what is open over the page. */
  const lost = (web) => Boolean(web.gone || (state.kind === "ready" && !state.webs.includes(web)));
  /** Until it is known which version is the last one, and what has been decided of this one, nothing can be decided. */
  const settled = (web, version) => !web.checking && Boolean(version.decisions) && !version.doubt;
  async function decide(web, version, action, comment, expected) {
    if (web.gone) return "gone";
    if (!web.caps.can_decide || !settled(web, version) || !DECISIONS.includes(action) || web !== current()) return "denied";
    if (chosen() !== version) return "newer";
    if (!comment.trim() || comment.length > COMMENT_MAX) return "invalid";
    const began = clock, { value, problem } = await write(api(web, version) + "/decisions", { state: action, expected_state: expected, comment: comment.trim() });
    if (problem) {
      if (problem === "changed" || problem === "denied") await detail(web, version);
      else if (problem === "gone") { refused(web); draw(); }
      return problem;
    }
    if (value.version?.label !== version.label || value.version.state !== action || value.decision?.to_state !== action) return "unknown";
    // It may have been read since, with this decision and with a later one: that is what there is, and not this answer.
    learn(version, { state: action }, [value.decision], began);
    const here = web === current() && chosen() === version;
    if (here && version.doubt) await detail(web, version);
    if (here && version.state === action) done(action, web.name + " · " + version.label, web);
    else draw();
  }
  return { state, start, readProjects, readAdmin, learnSettings, created, uploaded, current, chosen, detail, settled, lost, open, moved, href, draw, done, write, decide,
    dismiss() { state.done = null; draw(); }, subscribe(fn) { listeners.add(fn); } };
}
