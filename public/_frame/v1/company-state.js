// OikSys frame v1 · what the page of the company remembers (Administración, «Empresa»): the company as it is saved, the one
// being tried, and what went wrong. No DOM here: whoever draws it subscribes (tests/company-state.test.mjs). What is not
// saved yet stays in this tab, so going to another page and coming back loses nothing.
import { changedParts, joined, problemOf, tidy } from "./company-model.js";
import { changeProblem } from "./work-actions.js";

const API = "/api/company/v1", DRAFT = "company", DONE = "company:done";
/** What is sent of a logo that the server already has is only which one it is. */
const sent = (company) => ({ ...company, logo: company.logo && (company.logo.png ? { png: company.logo.png, on: company.logo.on } : { id: company.logo.id }) });

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string, options: { timeout: number }) => Promise<{ status: number, body: any }>} o.send
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.kept
 * @param {() => void} o.saved  the company has changed for everybody: the page is loaded again, with its new menu and words
 * @param {(run: () => void) => void} [o.soon]
 */
export function createCompany({ read, send, kept, saved, uuid = () => crypto.randomUUID(), soon = (run) => setTimeout(run, 3000) }) {
  const listeners = new Set(), stored = (key) => { try { return JSON.parse(kept.get(key)); } catch { return null; } };
  let state = { kind: "loading", server: null, draft: null, role: null, saving: false, problem: null, shown: null, done: null }, begun = false;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const parts = () => (state.draft ? changedParts(state.server.company, state.draft) : []);
  const remember = () => kept.set(DRAFT, parts().length ? JSON.stringify({ base: state.server.company, revision: state.server.revision, draft: state.draft }) : null);

  /** What the server has now, with what was being tried on top of it. */
  function take(server, { base, draft } = {}) {
    if (!draft) return set({ kind: "ready", server, draft: server.company, problem: null, shown: null }), remember();
    const { company, both } = joined(base, draft, server.company);
    set({ kind: "ready", server, draft: company, shown: null, problem: { kind: "changed", who: server.last?.by ?? "", theirs: changedParts(base, server.company), both } });
    remember();
  }
  async function start() {
    begun = true;
    set({ kind: "loading" });
    try {
      const body = await read(API), before = stored(DRAFT), done = stored(DONE);
      kept.set(DONE, null);
      if (before && before.revision === body.revision) { set({ kind: "ready", server: body, draft: before.draft }); remember(); } else take(body, before ?? {});
      set({ role: state.role ?? body.roles[0]?.id ?? null, done: done?.revision === body.revision ? done : null });
      if (body.sign_in === "later") soon(signIn);
    } catch (error) { set({ kind: error?.status === 403 ? "denied" : "down" }); }
  }
  /** The accounts are told after a save, without making anybody wait: a moment later it is known whether they have the name. */
  async function signIn() {
    const now = await read(API).catch(() => null);
    if (now?.revision === state.server.revision) set({ server: { ...state.server, sign_in: now.sign_in } });
  }
  const change = (next) => { set({ draft: { ...state.draft, ...next }, problem: null, shown: null, done: null }); remember(); };

  async function write(path, body, method, action) {
    if (state.saving) return;
    set({ saving: true, problem: null, shown: null, done: null });
    const before = state.server, answer = await send(API + path, { revision: before.revision, request_id: uuid(), ...body }, method, { timeout: 60_000 }).catch(() => null);
    if (answer?.status === 200) return finish(answer.body, action, before.revision);
    const code = answer?.body?.error?.code;
    if (code === "version_conflict") {
      const now = await read(API).catch(() => null);
      set({ saving: false });
      if (now) return take(now, { base: before.company, draft: state.draft });
    }
    const { part, problem } = answer?.body?.error ?? {};
    set({ saving: false, ...(code === "company_invalid" ? { shown: { part, problem } } : { problem: { ...(code === "logo_invalid" ? { kind: "logo" } : code === "pages_unavailable" ? { kind: "pages" } : changeProblem(answer)), action } }) });
  }
  function finish(body, action, before) {
    kept.set(DRAFT, null);
    kept.set(DONE, JSON.stringify({ revision: body.revision, action, undo: action === "save" ? before : null }));
    // The page that is left says nothing more: the one that comes has what was saved.
    set({ server: body, draft: body.company });
    saved();
  }
  return {
    /** Reads it the first time that somebody opens the page, and again when it is asked. */
    start, open: () => { if (!begun) start(); }, change, parts,
    changeMenu: (role, menu) => change({ menus: { ...state.draft.menus, [role]: menu } }),
    state: () => state, seeRole: (role) => set({ role }), dismiss: () => set({ done: null }),
    discard: () => { set({ done: null }); take(state.server); },
    /** Saves, or says what is not right where it is. */
    save() {
      const wrong = problemOf(state.draft);
      if (wrong) return set({ shown: wrong });
      return parts().length ? write("", { company: sent(state.draft) }, "PUT", "save") : undefined;
    },
    back: (version) => write("/back", { version }, "POST", "back"),
    /** Nobody knows whether it was saved: it is asked, never sent again. */
    async check() {
      const { server: before, draft, problem } = state, now = await read(API).catch(() => null);
      if (!now) return;
      if (now.revision === before.revision) return set({ problem: { kind: "notSaved" } });
      if (problem.action === "back") return kept.set(DRAFT, null), saved();
      // A logo gets its name when it is saved: a new one is there when the one of before is not.
      const { logo } = now.company, ours = draft.logo?.png ? logo && logo.id !== before.company.logo?.id : changedParts({ ...now.company, logo: draft.logo }, now.company).length === 0;
      if (ours && !changedParts({ ...now.company, logo: null }, { ...draft, name: tidy(draft.name), logo: null }).length) return finish(now, "save", before.revision);
      take(now, { base: before.company, draft });
    },
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
  };
}
