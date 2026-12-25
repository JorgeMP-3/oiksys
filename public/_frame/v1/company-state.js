// OikSys frame v1 · what «Tu empresa» remembers: the company as it is saved, the one being tried, and what went wrong. No DOM
// here: whoever draws it subscribes (tests/company-state.test.mjs). The part that is open lives in the address, and what is
// not saved yet, in this tab, so going to another page and coming back loses nothing.
import { changedParts, problemOf } from "./company-model.js";
import { problemOf as failureOf } from "./work-actions.js";

const API = "/api/company/v1", VIEWS = ["brand", "words", "roles", "applications"], DRAFT = "company";
const copy = (value) => structuredClone(value);
/** What is sent of a company: of a logo that the server already has, only which one it is. */
const sent = (company) => ({ ...company, logo: company.logo && (company.logo.png ? { png: company.logo.png, on: company.logo.on } : { id: company.logo.id }) });

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ search: () => string, push: (query: string) => void }} o.address
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {() => void} [o.saved]  the company has changed for everybody: what is on screen of it has to change too
 * @param {number} [o.wait]  how long a preview waits for the person to stop writing
 */
export function createCompany({ read, send, address, drafts, saved = () => {}, wait = 350, uuid = () => crypto.randomUUID?.() ?? String(Math.random()) }) {
  const listeners = new Set(), place = () => { const asked = new URLSearchParams(address.search()).get("ver"); return VIEWS.includes(asked) ? asked : VIEWS[0]; };
  let state = { kind: "loading", view: place(), server: null, draft: null, role: null, as: "admin", device: "phone", looking: false, saving: false, problem: null, shown: null, preview: null, previewDown: false, done: null }, timer, run = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const parts = () => (state.draft ? changedParts(state.server.company, state.draft) : []);
  const wrong = () => (state.draft ? problemOf(state.draft) : null);

  /** What the server has now. What was being tried stays when it asks for it. */
  function take(body, { draft = copy(body.company) } = {}) {
    drafts.set(DRAFT, null);
    set({ kind: "ready", server: body, draft });
    look();
  }
  async function start() {
    set({ kind: "loading" });
    try {
      const body = await read(API), kept = (() => { try { return JSON.parse(drafts.get(DRAFT)); } catch { return null; } })();
      take(body, kept?.revision === body.revision ? { draft: kept.draft } : {});
      remember();
    } catch (error) { set({ kind: error?.status === 403 ? "denied" : "down" }); }
  }
  const remember = () => drafts.set(DRAFT, parts().length ? JSON.stringify({ revision: state.server.revision, draft: state.draft }) : null);

  /** The preview is of what is written now, once the person stops writing. An answer that another one overtook is dropped. */
  function look() {
    const mine = ++run;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const answer = await send(API + "/preview", { company: sent(state.draft) }).catch(() => null);
      if (mine === run) set(answer?.status === 200 ? { preview: answer.body.id, previewDown: false } : { previewDown: true });
    }, state.preview ? wait : 0);
  }
  function change(next) {
    set({ draft: { ...state.draft, ...next }, problem: null, shown: null, done: null });
    remember();
    look();
  }
  const changeRole = (id, next) => change({ roles: { ...state.draft.roles, [id]: { ...state.draft.roles[id], ...next } } });

  async function write(path, body, method, action) {
    if (state.saving) return;
    set({ saving: true, problem: null, done: null });
    // A browser may send again on its own what got no answer: with the same request_id, it is the same change.
    const answer = await send(API + path, { revision: state.server.revision, request_id: uuid(), ...body }, method).catch(() => null);
    if (answer?.status === 200) return finish(answer.body, action);
    const why = !answer ? { kind: "unknown" } : answer.status === 422 ? { kind: "invalid" } : failureOf(answer.status, answer.body);
    // Somebody was first: what they saved is what counts now, and what this person wrote stays to be looked at again.
    if (why.kind === "changed") { const now = await read(API).catch(() => null); if (now) set({ server: now }); }
    set({ saving: false, problem: { ...why, action } });
  }
  function finish(body, action) {
    const undo = body.versions[0]?.id ?? null, changed = action === "back" ? null : changedParts(state.server.company, body.company);
    set({ saving: false, done: { action, undo, parts: changed } });
    take(body);
    saved();
  }
  return {
    start, change, changeRole, parts, wrong,
    state: () => state,
    go: (view) => { if (view === state.view) return; address.push(view === VIEWS[0] ? "" : `?ver=${view}`); set({ view, role: null, shown: null, looking: false }); },
    moved: () => set({ view: place(), role: null }),
    /** A role that is opened is also who looks at the preview. */
    openRole: (role) => set({ role, ...(role ? { as: role } : {}) }),
    lookAs: (as) => set({ as }), device: (device) => set({ device }), looking: (looking) => set({ looking }),
    discard: () => { set({ problem: null, shown: null }); take(state.server); },
    /** Saves, or says what is not right where it is. */
    save() {
      const why = wrong();
      if (why) return set({ shown: why, looking: false, view: { noun: "words", roles: "roles" }[why.part] ?? "brand", role: why.role ?? null });
      return parts().length ? write("", { company: sent(state.draft) }, "PUT", "save") : undefined;
    },
    back: (version) => write("/back", { version }, "POST", "back"),
    /** Nobody knows whether it was saved: it is asked, never sent again. */
    async check() {
      const now = await read(API).catch(() => null);
      if (!now) return;
      if (now.revision !== state.server.revision) return finish(now, state.problem.action);
      set({ problem: { kind: "lost" } });
    },
    dismiss: () => set({ done: null }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
  };
}
