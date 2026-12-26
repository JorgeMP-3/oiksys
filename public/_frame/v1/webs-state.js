// Webs: only the catalogue tells us which sites we can ask about. A version is identified by its web and label,
// never by its position in that catalogue. Older reads cannot reopen a panel or replace a more recent decision.
import { TOGETHER } from "./work-actions.js";
import { addressOf, placeOf, problemOf, SLUG, LABEL, STATES, DECISIONS, COMMENT_MAX } from "./webs-model.js";

export const api = (web, version) => "/api/webs" + (web ? "/" + web.slug : "") + (version ? "/versions/" + version.label : "");
const allowed = (caps) => Object.fromEntries(["can_add", "can_admin", "can_decide", "can_upload", "can_publish"].map((key) => [key, caps?.can_read === true && caps[key] === true]));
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
  let generation = 0, page = 0, asked = 0, clock = 0;

  // Two reads can be on their way at once, and the one that comes last may be the older. `began` is when it was asked for and
  // `at`, when something was last known. Of what a person may do, only what both say.
  const may = (web, caps, began) => {
    web.caps = web.at > began ? Object.fromEntries(Object.entries(caps).map(([key, can]) => [key, can && web.caps[key] === true])) : caps;
    web.at = ++clock;
  };
  /** False when they say different states of a version: what is on screen stays, and it has to be asked for again. */
  const told = (version, value, began) => {
    if (version.at > began && version.state !== value.state) return false;
    Object.assign(version, value, { at: ++clock });
    return true;
  };

  async function versions(web) {
    try {
      const body = await read(api(web));
      if (body.capabilities?.can_read !== true) return null;
      if (!body.versions.every(versionOf)) throw new Error("invalid_versions");
      return { ...web, caps: allowed(body.capabilities), versions: body.versions };
    } catch (error) { return unavailable(error) ? null : { ...web, caps: {}, versions: undefined }; }
  }

  async function start() {
    const ticket = ++generation, from = page;
    const now = () => ticket === generation;
    Object.assign(state, { kind: "loading", caps: {}, webs: [], admin: undefined, renewing: false, done: null });
    draw();
    try {
      const mine = readProjects(now), list = await read(api());
      if (!now()) return;
      if (list.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      const caps = allowed(list.capabilities);
      let rows = list.webs.filter((web) => SLUG.test(web.slug) && typeof web.name === "string").map((web) => ({ ...web, caps: {}, reading: true }));
      // The API has no summary. Limit concurrent requests, the web of the address first, and isolate a failed read.
      const order = [...rows].sort((a, b) => (b.slug === state.place.web) - (a.slug === state.place.web)).values();
      const worker = async () => {
        for (const web of order) {
          const answer = await versions(web);
          if (!now()) return;
          const { old } = web;
          if (answer) Object.assign(web, answer, { reading: false, old: false });
          else rows = rows.filter((one) => one !== web);
          if (!web.late) continue;
          // The list is already on screen: this one stays where it was, and if it is the open one, it opens now.
          const open = web === current();
          state.webs = state.webs.filter((one) => one !== web || answer);
          if (open && old && answer) again(web);
          open ? moved(true) : draw();
        }
      };
      const admin = caps.can_admin ? readAdmin(now) : null;
      await atMost(together, Promise.all([mine, admin, ...Array.from({ length: 4 }, worker)]));
      if (!now()) return;
      for (const web of rows) web.late = web.reading;
      Object.assign(state, { kind: "ready", caps, webs: rows });
      // Whoever has gone to another place while the list was loading comes into it now.
      if (page !== from) state.place = {};
      moved(page === from);
    } catch (error) {
      if (now()) { state.kind = unavailable(error) ? "denied" : "down"; draw(); }
    }
  }
  async function readProjects(now = () => true) {
    const projects = await session().then((mine) => mine.user.projects ?? []).catch(() => null);
    if (!now()) return;
    state.projects = projects;
    if (state.kind === "ready") draw();
  }
  /** The space in use and the permissions. Each upload takes room, and somebody else may have changed who may do what. */
  async function readAdmin(now = () => true) {
    const mine = ++asked, value = await read(api() + "/admin").catch(() => null);
    if (mine !== asked || !now()) return;
    // Each save adds one to the revision: a read that saw the one before does not take away the answer of the save.
    if (!(state.admin?.revision > value?.revision)) state.admin = value;
    state.renewing = false;
    if (state.kind === "ready") draw();
  }
  const atMost = (ms, work) => { let timer; return Promise.race([work, new Promise((done) => { timer = setTimeout(done, ms); })]).finally(() => clearTimeout(timer)); };

  async function detail(web, version, ticket = page) {
    const began = clock;
    const fresh = () => ticket === page && web === current() && web.versions?.includes(version);
    try {
      const answer = await read(api(web, version));
      if (!fresh()) return;
      if (answer.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      if (!versionOf(answer.version) || answer.version.label !== version.label || !Array.isArray(answer.decisions)) throw new Error("invalid_version");
      if (chosen() === version) may(web, allowed(answer.capabilities), began);
      if (!told(version, { ...answer.version, decisions: answer.decisions, failed: false }, began)) return detail(web, version, ticket);
    } catch (error) {
      if (!fresh()) return;
      if (unavailable(error)) state.webs = state.webs.filter((one) => one !== web);
      else version.failed = true;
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
  /** Somebody may have uploaded a version since they were read. Until it is known which is the last one, nothing is decided or uploaded. */
  async function again(web) {
    const check = web.checking = {}, began = clock, answer = await versions(web);
    if (web.checking !== check || !state.webs.includes(web)) return;
    const shown = web === current() && chosen();
    let sure = true;
    if (!answer) state.webs = state.webs.filter((one) => one !== web);
    else {
      // The one on screen goes on being the same, with the decisions that were read of it.
      const known = new Map(web.versions?.map((version) => [version.label, version]));
      may(web, answer.caps, began);
      Object.assign(web, { checking: null, versions: answer.versions?.map((version) => {
        const one = known.get(version.label) ?? {};
        if (!told(one, version, began)) sure = false;
        return one;
      }) });
    }
    draw();
    if (web === current() && (chosen() !== shown || !sure)) details(web);
  }

  /** `fresh`: the versions of the open web have just been read. */
  function moved(fresh = false) {
    const before = state.place;
    ++page;
    state.place = placeOf(address.search());
    state.done = null;
    const web = current();
    // Who comes into a web, or asks for its last version, reads its versions again. A read that had already begun may not
    // have what was uploaded since: when it comes, another one goes out (`old`).
    if (web && !fresh && (web.slug !== before.web || !state.place.version || web.checking)) web.reading ? web.old = true : again(web);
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
  function done(action, title = "") {
    state.done = { action, title };
    draw();
  }
  /** Refused: what the person may do has changed, and it is read again, so that no button stays for it. In doubt, no. */
  async function rights(web) {
    const of = (url) => read(url).then((body) => allowed(body.capabilities), () => allowed());
    const [all, own] = await Promise.all([of(api()), web && of(api(web))]);
    state.caps = all;
    if (web) Object.assign(web, { caps: own, at: ++clock });
    draw();
  }
  // An absent or unreadable success is uncertain. `web`: whose permission is read again if it is refused (null, that of all). A check reads again, never repeats a write.
  async function write(url, body, method, web) {
    let answer;
    try { answer = await (method === "gzip" ? ingest(url, body) : send(url, body, method)); }
    catch { return { problem: "unknown" }; }
    if (answer.status < 200 || answer.status >= 300) {
      const problem = problemOf(answer.status, answer.body?.error?.code).kind;
      if (problem === "denied" && web !== undefined) await rights(web);
      return { problem };
    }
    return answer.body ? { value: answer.body } : { problem: "unknown" };
  }
  async function decide(web, version, action, comment, expected) {
    if (!web.caps.can_decide || web.checking || !DECISIONS.includes(action) || web !== current() || chosen() !== version) return "denied";
    if (!comment.trim() || comment.length > COMMENT_MAX) return "invalid";
    const began = clock, here = () => web === current() && chosen() === version;
    const { value, problem } = await write(api(web, version) + "/decisions", { state: action, expected_state: expected, comment: comment.trim() });
    if (problem) {
      if (problem === "changed" || problem === "denied") await detail(web, version);
      return problem;
    }
    if (value.version?.label !== version.label || value.version.state !== action || !value.decision) return "unknown";
    // It has been read since, and it already had this decision or a later one: that is what there is, and not this answer.
    if (version.at > began && version.state !== expected) { if (here()) await detail(web, version); }
    else {
      if (here()) ++page;
      Object.assign(version, value.version, { decisions: [...(version.decisions ?? []), value.decision], at: ++clock });
    }
    if (here() && version.state === action) done(action, web.name + " · " + version.label);
    else draw();
  }
  return { state, start, readProjects, readAdmin, current, chosen, detail, open, moved, href, draw, done, write, decide,
    dismiss() { state.done = null; draw(); }, subscribe(fn) { listeners.add(fn); } };
}
