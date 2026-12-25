// Webs: only the catalogue tells us which sites we can ask about. A version is identified by its web and label,
// never by its position in that catalogue. Older reads cannot reopen a panel or replace a more recent decision.
import { addressOf, placeOf, problemOf, SLUG, LABEL, STATES, DECISIONS, COMMENT_MAX } from "./webs-model.js";

export const api = (web, version) => "/api/webs" + (web ? "/" + web.slug : "") + (version ? "/versions/" + version.label : "");
const allowed = (caps) => Object.fromEntries(["can_add", "can_admin", "can_decide", "can_upload", "can_publish"].map((key) => [key, caps?.can_read === true && caps[key] === true]));
const unavailable = (error) => [401, 403, 404].includes(error.status);
const versionOf = (v) => LABEL.test(v?.label ?? "") && STATES.includes(v.state);

export function createWebs({ read, send, session, ingest, address }) {
  const state = { kind: "loading", place: placeOf(address.search()), webs: [], caps: {}, filter: "", done: null, projects: [] };
  const listeners = new Set(), draw = () => listeners.forEach((f) => f());
  const current = () => state.webs.find((w) => w.slug === state.place.web);
  const chosen = (web = current()) => web?.versions?.find((v) => v.label === state.place.version) ?? web?.versions?.[0];
  const href = (where) => addressOf(address.search(), where);
  let generation = 0, page = 0;

  async function versions(web) {
    try {
      const body = await read(api(web));
      if (body.capabilities?.can_read !== true) return null;
      if (!body.versions.every(versionOf)) throw new Error("invalid_versions");
      return { ...web, caps: allowed(body.capabilities), versions: body.versions };
    } catch (error) { return unavailable(error) ? null : { ...web, caps: {} }; }
  }

  async function start() {
    const ticket = ++generation;
    Object.assign(state, { kind: "loading", caps: {}, webs: [], admin: null, done: null });
    draw();
    try {
      const [list, mine] = await Promise.all([read(api()), session().catch(() => null)]);
      if (ticket !== generation) return;
      if (list.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      const caps = allowed(list.capabilities), pending = list.webs.filter((web) => SLUG.test(web.slug) && typeof web.name === "string");
      // The API has no summary. Limit concurrent requests, keep the server's order and isolate a failed read.
      const rows = [], indices = pending.keys();
      const worker = async () => { for (const i of indices) { if (ticket !== generation) break; rows[i] = await versions(pending[i]); } };
      const [admin] = await Promise.all([caps.can_admin ? read(api() + "/admin").catch(() => null) : null,
        ...Array.from({ length: Math.min(4, pending.length) }, worker)]);
      if (ticket !== generation) return;
      Object.assign(state, { kind: "ready", caps, webs: rows.filter(Boolean), projects: mine?.user?.projects ?? [], admin });
      moved();
    } catch (error) {
      if (ticket === generation) { state.kind = unavailable(error) ? "denied" : "down"; draw(); }
    }
  }

  async function detail(web, version, ticket = page) {
    const fresh = () => ticket === page && web === current() && web.versions.includes(version);
    try {
      const answer = await read(api(web, version));
      if (!fresh()) return;
      if (answer.capabilities?.can_read !== true) throw Object.assign(new Error(), { status: 403 });
      if (!versionOf(answer.version) || answer.version.label !== version.label || !Array.isArray(answer.decisions)) throw new Error("invalid_version");
      Object.assign(version, answer.version, { decisions: answer.decisions, failed: false });
      if (chosen() === version) web.caps = allowed(answer.capabilities);
    } catch (error) {
      if (!fresh()) return;
      if (unavailable(error)) state.webs = state.webs.filter((one) => one !== web);
      else version.failed = true;
    }
    draw();
  }

  function moved() {
    const ticket = ++page;
    state.place = placeOf(address.search());
    state.done = null;
    const web = current(), version = chosen();
    draw();
    if (version) {
      detail(web, version, ticket);
      const previous = web.versions[web.versions.indexOf(version) + 1];
      if (version.state === "propuesta" && previous && previous.state !== "propuesta") detail(web, previous, ticket);
    }
  }
  function open(where, replace = false) {
    const query = href(where);
    if (query !== address.search()) address[replace ? "replace" : "push"](query);
    moved();
  }
  function done(action, title = "") {
    state.done = { action, title, needs: action === "cambios" ? "websChanges" : null };
    draw();
  }
  // An absent or unreadable success is uncertain. A check reads again, never repeats a write.
  async function write(url, body, method) {
    let answer;
    try { answer = await (method === "gzip" ? ingest(url, body) : send(url, body, method)); }
    catch { return { problem: "unknown" }; }
    if (answer.status < 200 || answer.status >= 300) return { problem: problemOf(answer.status, answer.body?.error?.code).kind };
    return answer.body ? { value: answer.body } : { problem: "unknown" };
  }
  async function decide(web, version, action, comment, expected) {
    if (!web.caps.can_decide || !DECISIONS.includes(action) || web !== current() || chosen() !== version) return "denied";
    if (!comment.trim() || comment.length > COMMENT_MAX) return "invalid";
    const { value, problem } = await write(api(web, version) + "/decisions", { state: action, expected_state: expected, comment: comment.trim() });
    if (problem) {
      if (problem === "changed" || problem === "denied") await detail(web, version);
      return problem;
    }
    if (value.version?.label !== version.label || value.version.state !== action || !value.decision) return "unknown";
    if (web === current() && chosen() === version) ++page;
    Object.assign(version, value.version, { decisions: [...(version.decisions ?? []), value.decision] });
    if (web === current() && chosen() === version) done(action, web.name + " · " + version.label);
    else draw();
  }
  return { state, start, current, chosen, detail, open, moved, href, draw, done, write, decide,
    dismiss() { state.done = null; draw(); }, subscribe(fn) { listeners.add(fn); } };
}
