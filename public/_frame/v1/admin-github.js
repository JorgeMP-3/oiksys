// OikSys frame v1 · Administración, GitHub: what is connected, and each step that an owner takes to connect it
// (oiksys-handed-in.v1, «Connecting GitHub»). No DOM here: whoever draws it has what it changes in `github` of the state.
export const URL_GITHUB = "/api/admin/handed-in/connection", LOOK = "/api/admin/handed-in/look";
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
/** The name of an organisation, also if its whole address was pasted, or null. */
export function organisationOf(text) {
  const name = String(text ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\/(?:orgs\/|organizations\/)?/i, "").replace(/\/.*$/, "");
  return NAME.test(name) ? name : null;
}
/** How the last step went, as the address of return says it, and the address without it. */
export function saidIn(search) {
  const params = new URLSearchParams(search), said = params.get("github");
  if (said === null) return null;
  params.delete("github");
  return { said, search: params.size ? "?" + params : "?" };
}
export function githubOf(body) {
  if (body?.schema_version !== "oiksys-handed-in.v1" || !["app", "server", null].includes(body.by) || typeof body.can_connect !== "boolean") throw new Error("schema");
  const safe = (address) => (typeof address === "string" && /^(?:https?:\/\/[^/]|\/[^/])/.test(address) ? address : null);
  return { by: body.by, organisation: body.organisation ?? null, all: body.all ?? null, looked: Number.isSafeInteger(body.looked) ? body.looked : null, state: body.state, pending: body.pending?.organisation ?? null, left: body.left?.organisation ?? null,
    can: body.can_connect, manage: safe(body.manage), install: safe(body.install) };
}
/**
 * @param {object} o
 * @param {(change: object) => void} o.set  puts it in the state of the page, over what there was
 * @param {(action: string, manifest: string) => void} o.leave  the browser goes to GitHub with that form
 */
export function createGithub({ read, send, get, set, leave }) {
  const write = (part, body = {}, options) => send(`${URL_GITHUB}/${part}`, body, "POST", options).catch(() => ({ status: 0 }));
  const codeOf = (answer) => (answer.status === 403 ? "forbidden" : typeof answer.body?.error === "string" && answer.status === 409 ? answer.body.error : "down");
  async function load() {
    try { set({ kind: "ready", ...githubOf(await read(URL_GITHUB)) }); return true; } catch { set({ kind: "down" }); return false; }
  }
  /** The first reading of what was connected now, with the page saying it. */
  async function look() {
    set({ doing: "look" });
    await send(LOOK, {}, "POST", { timeout: 90_000 }).catch(() => null);
    await load();
    set({ doing: null });
  }
  async function finish() {
    if (get().doing) return;
    set({ doing: "finish", problem: null, done: false });
    const answer = await write("finish", {}, { timeout: 90_000 });
    if (answer.status === 200) { set({ kind: "ready", ...githubOf(answer.body), done: true, doing: null }); return look(); }
    await load();
    // The other way back, or this same page open twice, may have finished it before.
    const problem = codeOf(answer), settled = problem === "nothing_pending" && get().by === "app";
    set({ doing: null, problem: settled ? null : problem });
  }
  async function begin(text) {
    if (get().doing) return;
    const organisation = organisationOf(text);
    if (!organisation) return set({ problem: "wrong", done: false });
    set({ doing: "begin", problem: null, done: false });
    const answer = await write("begin", { organisation });
    if (answer.status === 200) return leave(answer.body.action, answer.body.manifest);
    set({ doing: null, problem: answer.status === 400 ? "wrong" : codeOf(answer) });
  }
  /** On coming to the page, with what the return from GitHub said, if it is one. */
  async function arrive(said) {
    if (said === "installed") { await load(); return finish(); }
    if (said) set({ problem: said, done: false });
    await load();
  }
  /** The browser came back to this same page as it was, with the button still going to GitHub. */
  function back() { if (get().doing === "begin") { set({ doing: null }); return load(); } }
  return { load, look, finish, begin, arrive, back };
}
