// Webs: only the catalogue tells us which sites we can ask about. A version is identified by its web and label,
// never by its position in that catalogue.
//
// Several reads and saves can be on their way at once, and their answers come in any order. Each one is joined to what is
// known (webs-model.js) and takes nothing from it. What a list or a permission says has no order of its own: if what was known
// was learnt after asking for it, either of the two may be the older. When they do not agree, less is offered and it is asked for again.
import { TOGETHER } from "./work-actions.js";
import { addressOf, placeOf, problemOf, joinDecisions, joinVersions, laterSettings, uploadQuery, SLUG, LABEL, STATES, DECISIONS, COMMENT_MAX } from "./webs-model.js";

export const api = (web, version) => "/api/webs" + (web ? "/" + web.slug : "") + (version ? "/versions/" + version.label : "");
const CAPS = ["can_add", "can_admin", "can_decide", "can_upload", "can_publish"];
const allowed = (caps) => Object.fromEntries(CAPS.map((key) => [key, caps?.can_read === true && caps[key] === true]));
const unavailable = (error) => [401, 403, 404].includes(error.status);
const versionOf = (v) => LABEL.test(v?.label ?? "") && STATES.includes(v.state);

/** `together`: how long the list waits for all of its webs before it is shown. */
export function createWebs({ read, send, session, ingest, address, together = TOGETHER }) {
  // Of the space and of the clients of the person: `undefined` until they come, and `null` if they could not be read.
  const state = { kind: "loading", place: placeOf(address.search()), webs: [], caps: {}, filter: "", done: null, projects: undefined, admin: undefined, renewing: false, lost: [] };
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
    told(version, decisions, began);
  }
  // ── What was sent and got no answer ──
  // It may have been saved. The page says that nobody knows, also once the form has been closed, until something that was asked
  // for since tells it: what was decided is in `version.sent`, what was uploaded in `web.lost` and the new webs in `state.lost`.
  /** Whether the decision whose answer was lost is among those of the version. */
  const became = ({ sent, decisions, doubt }) => Boolean(sent && !doubt && decisions?.some(({ id, to_state, comment }) => id > sent.last && to_state === sent.action && comment === sent.comment));
  /** `sent.open`, until it is known; `sent.read`, once the state of the version is from after it. One that was not saved is kept: it may still be. */
  function told(version, decisions, began) {
    const { sent } = version;
    if (!sent?.open) return;
    if (decisions && became(version)) delete version.sent;
    else if (sent.at <= began) Object.assign(sent, { read: true, open: !decisions || version.doubt > 0 });
  }
  const unanswered = (lost, began, there) => lost?.filter((one) => one.at > began && !there(one)) ?? [];
  const losing = (lost, one, same) => [...(lost ?? []).filter((other) => !same(other)), { ...one, at: ++clock }];

  /** The versions of a web that an answer brings. Those it does not have were uploaded after it. */
  function learnAll(web, versions, began) {
    const since = new Map((web.all ?? []).map((version) => [version.label, version]));
    const said = versions.map((value) => { const version = since.get(value.label) ?? {}; since.delete(value.label); learn(version, value, null, began); return version; });
    web.all = joinVersions([...since.values()], said);
    web.lost = unanswered(web.lost, began, ({ label }) => web.all.some((version) => version.label === label));
  }
  /**
   * What is known of the versions goes on screen. Whoever was looking at the last one (`web.seen`) goes on looking at it when a
   * newer one comes: its address says from then on which one it is, and the page says that there is a newer one.
   */
  function show(web) {
    const shown = web.seen && web === current() && !state.place.version ? web.versions?.[0] : null;
    web.versions = web.all;
    if (!shown || shown === web.all[0]) return;
    address.replace(href({ web: web.slug, version: shown.label, compare: state.place.compare }));
    state.place = placeOf(address.search());
  }
  function uploaded(web, version) {
    if (!web.all?.some(({ label }) => label === version.label)) web.all = joinVersions([{ ...version, learnt: ++clock }], web.all ?? []);
    web.lost = web.lost?.filter(({ label }) => label !== version.label);
    if (web.versions) show(web);
    draw();
  }
  /** A web that has just been created, or that is in the list since: in it from now on, also in one that was asked for before. `late`: where it waits. */
  function created(value, late = false) {
    const web = known.get(value.slug) ?? {};
    known.set(value.slug, web);
    Object.assign(web, value, { caps: {}, reading: true, late, gone: false, created: ++clock });
    state.webs = [web, ...state.webs.filter((one) => one !== web)];
    state.lost = state.lost.filter(({ slug }) => slug !== value.slug);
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
  /** Every answer with the versions of a web enters here, whoever asks for it: what it brings is joined to what is known. A failure is of whoever asked. */
  async function join(web) {
    const began = clock;
    asking(web);
    try {
      const body = await read(api(web));
      if (body.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      if (!body.versions.every(versionOf)) throw new Error("invalid_versions");
      learnAll(web, body.versions, began);
      may(web, allowed(body.capabilities), began);
      if (web.versions) show(web);
    } catch (error) {
      web.waits--;
      if (unavailable(error)) refused(web);
      throw error;
    }
  }
  /**
   * The versions of a web, to show them. Only the last time they are asked for says that they have been read or that they cannot be:
   * `web.checking`, from when somebody comes in until then, and `web.reading`, until the first ones come.
   */
  async function versions(web) {
    const mine = web.asked = (web.asked ?? 0) + 1, last = () => mine === web.asked;
    try {
      await join(web);
      if (last() || web.checking && web.reading) { web.reading = false; show(web); }
      if (last()) Object.assign(web, { checking: null, seen: true });
      answered(web, () => again(web));
    } catch (error) {
      if (!unavailable(error) && last()) Object.assign(web, { reading: false, checking: null, caps: {}, versions: undefined });
    }
  }
  const unsettled = (version) => Boolean(version?.doubt || version?.sent?.open);
  /** Reads the versions again without covering anything. One that fails takes nothing away: nothing is decided without asking first. */
  async function look(web) {
    const shown = chosen(web);
    await join(web).then(() => answered(web, () => again(web)), () => {});
    draw();
    if (web === current() && web.versions && (chosen() !== shown || unsettled(shown))) details(web);
  }
  /** Somebody may have uploaded a version since they were read. Until it is known which is the last one, nothing is decided or uploaded. */
  async function again(web) {
    const shown = web === current() && chosen();
    web.checking = true;
    await versions(web);
    draw();
    if (web === current() && (chosen() !== shown || unsettled(chosen()))) details(web);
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
      const order = [...rows].sort((a, b) => (b.slug === state.place.web) - (a.slug === state.place.web));
      // The list may be already on screen: this one stays where it was, and if it is the open one, it opens now.
      const all = readAll(order, now, (web) => { if (web.late) web === current() ? moved(true) : draw(); });
      await atMost(together, Promise.all([mine, caps.can_admin ? readAdmin() : null, all]));
      if (!now()) return;
      for (const web of rows) web.late = web.reading;
      const since = [...known.values()].filter((web) => web.created > began && !rows.includes(web));
      Object.assign(state, { kind: "ready", webs: [...since, ...rows].filter((web) => !web.gone) });
      state.lost = unanswered(state.lost, began, ({ slug }) => state.webs.some((web) => web.slug === slug));
      // Whoever has gone to another place while the list was loading comes into it now.
      if (page !== from) state.place = {};
      moved(page === from);
    } catch (error) {
      if (now()) { state.kind = unavailable(error) ? "denied" : "down"; draw(); }
    }
  }
  /** Four at a time, while `now` says that it still counts. */
  function readAll(webs, now, then) {
    const order = webs.values(), worker = async () => { for (const web of order) { await versions(web); if (!now()) return; then(web); } };
    return Promise.all(Array.from({ length: 4 }, worker));
  }
  /** What a list says once there is one on screen: what may be done, and which webs there are. Those of others wait at the end; `mine` was asked for. */
  function learnList(list, began, mine) {
    if (list.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
    may(state, allowed(list.capabilities), began);
    if (state.kind !== "ready") return;
    for (const web of state.webs) if (!(web.created > began) && !list.webs.some(({ slug }) => slug === web.slug)) refused(web);
    for (const value of [...list.webs].reverse()) if (SLUG.test(value.slug) && typeof value.name === "string" && !state.webs.some(({ slug }) => slug === value.slug) && !(known.get(value.slug)?.gone > began)) created(value, value.slug !== mine && "new");
    state.lost = unanswered(state.lost, began, () => false);
  }
  /**
   * Somebody comes back to the page, which may have been open for hours: which webs there are, what may be done and the versions of
   * the open one are read again. With `sure`, after a long while away, all of it, and what cannot be read again does not stay.
   */
  async function fresh(sure = false) {
    if (state.kind !== "ready") return state.kind === "loading" && !sure ? undefined : start();
    const ticket = generation, began = clock, now = () => ticket === generation, web = current();
    const list = async () => {
      try { const list = await read(api()); if (now()) learnList(list, began); } catch (error) {
        if (now() && (sure || unavailable(error))) Object.assign(state, { kind: unavailable(error) ? "denied" : "down", webs: [], caps: {}, done: null });
      }
      draw();
    };
    await atMost(together, Promise.all([list(), web && (sure || !web.versions ? again(web) : look(web)), sure && readAll(state.webs.filter((one) => one !== web), now, draw)]));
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
    for (const one of web.versions) if (one !== version && one.sent?.open) detail(web, one);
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
    if (web && !fresh && (web.slug !== before.web || !state.place.version || web.checking)) { web.seen = false; again(web); }
    // And who comes into the permissions, the permissions and the space.
    if (state.place.kind === "admin" && before.kind !== "admin" && !fresh && state.caps.can_admin) { state.renewing = true; readAdmin(); }
    draw();
    if (web) details(web);
  }
  /** Those that came late, or are new, and have been read go with their own. Only when the person does something: nothing moves under a finger. */
  const settle = () => { for (const web of state.webs) web.late = web.reading && web.late; };
  function open(where, replace = false) {
    const query = href(where);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    settle();
    moved();
  }
  /** `web`: the one that `title` names. */
  function done(action, title = "", web = null) {
    state.done = { action, title, web };
    draw();
  }
  /** Refused: what the person may do has changed, and it is read again, so that no button stays for it. In doubt, no. */
  async function rights(web) {
    const began = clock;
    asking(state);
    await Promise.all([
      read(api()).then((list) => learnList(list, began)).catch(() => may(state, allowed(), began)),
      web && join(web).then(() => answered(web, () => again(web)), () => may(web, allowed(), began)),
    ]);
    draw();
    answered(state, () => rights());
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
  const lost = (web) => Boolean(web.gone || state.kind === "denied" || (state.kind === "ready" && !state.webs.includes(web)));
  /** Until it is known which version is the last one, and what has been decided of this one, nothing can be decided. */
  const settled = (web, version) => !web.checking && Boolean(version?.decisions) && !unsettled(version);
  /**
   * Whoever comes back after long with a form open may find that Webs failed right then, and the page has kept nothing of it
   * (`fresh`). It is read again before anything is sent. Until it can be, that is a failure and not a no: "down", to try again.
   */
  async function back(web) {
    if (state.kind !== "ready") await start();
    if (state.kind === "ready" && !lost(web) && !web.versions) await again(web);
    return lost(web) ? "gone" : state.kind === "ready" && web.versions ? undefined : "down";
  }
  /** `last`: the label of the last version, as the person has been told. `still`: whether they have not cancelled it meanwhile. */
  async function decide(web, version, action, comment, expected, { last = web.versions?.[0]?.label, still = () => true } = {}) {
    if (web.gone) return "gone";
    if (!settled(web, version) || !DECISIONS.includes(action)) return "denied";
    const unread = await back(web);
    if (unread) return unread;
    if (!web.caps.can_decide || web !== current()) return "denied";
    if (chosen() !== version) return "newer";
    if (!comment.trim() || comment.length > COMMENT_MAX) return "invalid";
    // The page may have been open for hours. Whoever decides knows first of any version that was uploaded meanwhile.
    try { await join(web); answered(web, () => again(web)); } catch { if (!web.gone) return "down"; }
    draw();
    if (web.gone) return "gone";
    // While two answers do not agree, that it is no longer theirs is not known either.
    if (!web.caps.can_decide) return web.checking ? "down" : "denied";
    if (web.all[0]?.label !== last) return "newer";
    // Cancelled while it was looked at: nothing has been sent yet, and nothing is.
    if (!still()) return "cancelled";
    const began = clock, sent = { action, comment: comment.trim(), last: version.decisions.at(-1)?.id ?? 0 };
    const unknown = () => { version.sent = { ...sent, at: ++clock, open: true }; draw(); return "unknown"; };
    const { value, problem } = await write(api(web, version) + "/decisions", { state: action, expected_state: expected, comment: sent.comment });
    if (problem) {
      if (problem === "unknown") return unknown();
      if (problem === "changed" || problem === "denied") await detail(web, version);
      else if (problem === "gone") { refused(web); draw(); }
      // Somebody was first, and it was this person: their answer had been lost.
      if (problem === "changed" && became(version)) { delete version.sent; return version.state === action ? decided(web, version, action) : decide(web, version, action, comment, version.state, { last, still }); }
      return problem;
    }
    if (value.version?.label !== version.label || value.version.state !== action || value.decision?.to_state !== action) return unknown();
    delete version.sent;
    // It may have been read since, with this decision and with a later one: that is what there is, and not this answer.
    learn(version, { state: action }, [value.decision], began);
    const here = web === current() && chosen() === version;
    if (here && version.doubt) await detail(web, version);
    if (here) decided(web, version, action); else draw();
  }
  function decided(web, version, action) {
    if (version.state === action) done(action, web.name + " · " + version.label, web); else draw();
  }
  /** Looks what became of it: nothing, if it was saved; "notSaved", or "unknown" while it cannot be read. */
  async function check(web, version, action = version.sent?.action) {
    // Whoever came into it since, with no network, has none of its versions on screen.
    if (!web.versions) await again(web);
    await detail(web, version);
    if (web.gone) return "gone";
    if (version.sent) return version.sent.open ? "unknown" : "notSaved";
    if (web === current() && chosen() === version) decided(web, version, action);
  }
  /** Uploads a version: `fields`, what its form says of it. `still`, as when deciding. */
  async function upload(web, fields, body, { still = () => true } = {}) {
    const unread = await back(web);
    if (unread) return unread;
    if (!still()) return "cancelled";
    // The file whose answer was lost, by the name of its version: `false` once another one has been sent with that name.
    const files = web.files ??= new Map(), { label } = fields;
    if (files.has(label) && files.get(label) !== body) files.set(label, false);
    const { value, problem } = await write(api(web) + "/ingest?" + uploadQuery(fields), body, "gzip", web);
    if (problem === "unknown") { if (!files.has(label)) files.set(label, body); web.lost = losing(web.lost, { label: fields.label, fields }, ({ label }) => label === fields.label); draw(); }
    if (!problem) uploaded(web, value.version);
    return problem;
  }
  /** The same for an upload. It is theirs if it says of itself what they said; and "exists" if they sent two files with that name, because no read says which one is there. */
  async function checkUpload(web, fields) {
    const said = uploadQuery(fields), there = () => web.all?.some(({ label, source }) => label === fields.label && source?.type === said.get("source_type") && (source.ref ?? "") === (said.get("source_ref") ?? ""));
    if (!there()) {
      try { await join(web); answered(web, () => again(web)); } catch { draw(); return web.gone ? "gone" : "unknown"; }
      show(web);
      draw();
    }
    return !there() ? "notSaved" : web.files?.get(fields.label) === false ? "exists" : undefined;
  }
  async function create(body) {
    const { value, problem } = await write(api(), body, "POST", null);
    if (problem === "unknown") { state.lost = losing(state.lost, body, ({ slug }) => slug === body.slug); draw(); }
    if (!problem) created(value.web);
    return { value, problem };
  }
  async function checkNew({ slug, name }) {
    const there = () => state.webs.some((web) => web.slug === slug && web.name === name), began = clock;
    if (!there()) {
      if (state.kind !== "ready") await start();
      else try { learnList(await read(api()), began, slug); } catch (error) { if (unavailable(error)) Object.assign(state, { kind: "denied", webs: [], caps: {}, done: null }); draw(); return unavailable(error) ? "denied" : "unknown"; }
      draw();
      if (state.kind !== "ready") return state.kind === "denied" ? "denied" : "unknown";
    }
    return there() ? undefined : "notSaved";
  }
  /** Makes a key (POST) or revokes it (DELETE). No read says which one there is: until one of the two is answered, nobody knows. */
  async function key(web, method) {
    const answer = await write(api(web) + "/publish-token", method === "POST" ? {} : undefined, method, web);
    if (answer.problem === "unknown") web.keyLost = true;
    else if (!answer.problem) web.keyLost = false;
    draw();
    return answer;
  }
  return { state, start, fresh, readProjects, readAdmin, learnSettings, created, uploaded, current, chosen, detail, settled, lost, open, moved, href, draw, done, write, decide, check, upload, checkUpload, create, checkNew, key,
    dismiss() { state.done = null; draw(); }, settle() { settle(); draw(); }, subscribe(fn) { listeners.add(fn); } };
}
