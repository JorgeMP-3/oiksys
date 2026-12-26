// OikSys frame v1 · what «Tu empresa» remembers: the company as it is saved, the one being tried, and what went wrong. No DOM
// here: whoever draws it subscribes (tests/company-state.test.mjs). The part that is open lives in the address, and what is
// not saved yet, in this tab, so going to another page and coming back loses nothing.
import { changedParts, problemOf, carryOver } from "./company-model.js";
import { problemOf as failureOf } from "./work-actions.js";

const API = "/api/company/v1", VIEWS = ["brand", "words", "roles", "applications"], DRAFT = "company";
/** Who looks at the preview before signing in: at the sign-in page, the only one with the logo. */
export const ENTRY = "";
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
export function createCompany({ read, send, address, drafts, saved = () => {}, wait = 350, now = Date.now, uuid = () => crypto.randomUUID?.() ?? String(Math.random()) }) {
  const listeners = new Set(), place = () => { const asked = new URLSearchParams(address.search()).get("ver"); return VIEWS.includes(asked) ? asked : VIEWS[0]; };
  let state = { kind: "loading", view: place(), server: null, draft: null, role: null, as: "admin", device: "phone", looking: false, saving: false, problem: null, both: [], shown: null, preview: null, previewDown: false, done: null }, timer, run = 0, born = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const parts = () => (state.draft ? changedParts(state.server.company, state.draft) : []);
  const wrong = () => (state.draft ? problemOf(state.draft, state.server.company) : null);

  /** What the server has now, with nothing being tried. */
  function take(body) {
    drafts.set(DRAFT, null);
    set({ kind: "ready", server: body, draft: copy(body.company), both: [] });
    look();
  }
  /**
   * The company is another one since `base`: what this person changed goes over it, and nothing else. What the two changed
   * is kept with who did it, for this person to read before saving. What an earlier one left to read, too.
   */
  function over(body, base, draft, who = body.last?.by ?? "") {
    const { company, both } = carryOver(base, draft, body.company), same = (a, b) => a.part === b.part && a.role === b.role && a.field === b.field;
    set({ kind: "ready", server: body, draft: company, both: [...state.both.filter((one) => (one.role === undefined || body.company.roles[one.role]) && !both.some((other) => same(one, other))), ...both.map((one) => ({ ...one, who }))] });
    remember();
    look();
  }
  async function start() {
    set({ kind: "loading" });
    try {
      const body = await read(API), kept = (() => { try { return JSON.parse(drafts.get(DRAFT)); } catch { return null; } })();
      // Of a change left half way, only what was changed: since then somebody may have saved, or an upgrade brought a role.
      if (kept?.base) { set({ both: kept.both ?? [] }); over(body, kept.base, kept.draft); } else take(body);
    } catch (error) { set({ kind: error?.status === 403 ? "denied" : "down" }); }
  }
  const remember = () => drafts.set(DRAFT, parts().length ? JSON.stringify({ base: state.server.company, draft: state.draft, both: state.both }) : null);

  /** What the two changed and is still not the same: until it is saved, or this person takes what the other one wrote. */
  const at = (company, { part, role, field }) => (part === "logo" ? company.logo?.id ?? null : role ? company.roles[role][field] : company[part]);
  const both = () => state.both.filter((one) => JSON.stringify(at(state.draft, one)) !== JSON.stringify(at(state.server.company, one)));
  /** The preview is of what is written now, once the person stops writing. An answer that another one overtook is dropped. */
  function look() {
    const mine = ++run;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const answer = await send(API + "/preview", { company: sent(state.draft) }).catch(() => null);
      if (mine !== run) return;
      born = now();
      set(answer?.status === 200 ? { preview: answer.body.id, previewDown: false } : { previewDown: true });
    }, state.preview ? wait : 0);
  }
  function change(next) {
    set({ draft: { ...state.draft, ...next }, problem: null, shown: null, done: null, ...("logo" in next ? { as: ENTRY } : {}) });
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
    // Somebody was first: what they saved is what counts now, with what this person changed over it, to be looked at again.
    if (why.kind === "changed") await first({ ...why, action });
    else set({ saving: false, problem: { ...why, action, version: body.version } });
  }
  async function first(why, body = null) {
    const { server, draft } = state;
    body ??= await read(API).catch(() => null);
    if (body) over(body, server.company, draft, why.who || (body.last?.by ?? ""));
    set({ saving: false, looking: false, problem: { ...why, parts: body ? changedParts(server.company, body.company) : [] } });
    if (body) saved();
  }
  function finish(body, action) {
    // Somebody else may have saved after it: then the last step back is not of this change.
    const undo = body.revision === state.server.revision + 1 ? body.versions[0]?.id ?? null : null, changed = action === "back" ? null : changedParts(state.server.company, body.company);
    set({ saving: false, problem: null, done: { action, undo, parts: changed } });
    take(body);
    saved();
  }
  /** The sign-in page shows nothing of the other parts: they are looked at from inside. */
  const inside = () => (state.as === ENTRY ? { as: "admin" } : {});
  return {
    start, change, changeRole, parts, wrong,
    state: () => state,
    go: (view) => { if (view === state.view) return; address.push(view === VIEWS[0] ? "" : `?ver=${view}`); set({ view, role: null, shown: null, looking: false, ...inside() }); },
    moved: () => set({ view: place(), role: null, ...inside() }),
    /** A role that is opened is also who looks at the preview. */
    openRole: (role) => set({ role, ...(role ? { as: role } : {}) }),
    lookAs: (as) => set({ as }), device: (device) => set({ device }), looking: (looking) => set({ looking }),
    discard: () => { set({ problem: null, shown: null }); take(state.server); },
    both,
    /** What the other one wrote stays, instead of what this person did. */
    keepTheirs: ({ part, role, field }) => { const theirs = copy(role ? state.server.company.roles[role][field] : state.server.company[part]); set({ draft: role ? { ...state.draft, roles: { ...state.draft.roles, [role]: { ...state.draft.roles[role], [field]: theirs } } } : { ...state.draft, [part]: theirs } }); remember(); look(); },
    /** The server no longer has the preview: after a while, or because it started again. One that has just been made is not asked again. */
    previewLost: () => (now() - born < 10_000 ? set({ previewDown: true }) : look()),
    /** Saves, or says what is not right where it is. */
    save() {
      const why = wrong();
      if (why) return set({ shown: why, looking: false, view: { noun: "words", roles: "roles" }[why.part] ?? "brand", role: why.role ?? null });
      return parts().length ? write("", { company: sent(state.draft) }, "PUT", "save") : undefined;
    },
    back: (version) => write("/back", { version }, "POST", "back"),
    /** Nobody knows whether it was saved: it is asked, never sent again. */
    async check() {
      const body = await read(API).catch(() => null);
      if (!body) return;
      const { action, version } = state.problem;
      if (body.revision === state.server.revision) return set({ problem: { kind: "lost" } });
      // The company has changed: by this change, or by somebody else's while the answer was on its way.
      const { company } = carryOver(state.server.company, state.draft, body.company), alike = (a, b) => a && b && a.width === b.width && a.height === b.height && a.on === b.on;
      const mine = action === "back" ? body.versions.some(({ id, parts: rest }) => id === version && !rest.length) : changedParts(body.company, alike(company.logo, body.company.logo) ? { ...company, logo: body.company.logo } : company).length === 0;
      return mine ? finish(body, action) : first({ kind: "changed", who: body.last?.by ?? "", action }, body);
    },
    dismiss: () => set({ done: null }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
  };
}
